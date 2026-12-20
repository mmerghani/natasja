// Stock holds, release, fulfilment and restock. Every stock change is guarded in SQL
// and paired with its state change so retries and races cannot double-count.

import { orderRef } from "./http.js";
import { extractSessionInfo } from "./stripe.js";

export { orderRef };

export async function recordStripeEvent(db, eventId, type, now = new Date().toISOString()) {
  if (!eventId) return;
  await db
    .prepare("INSERT OR IGNORE INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?)")
    .bind(eventId, type || "unknown", now)
    .run();
}

/**
 * Release a pending hold: add stock back and move the order to expired/failed.
 * Guarded by payment_status = 'pending' AND restocked_at IS NULL, so it runs at most once.
 */
export async function releaseOrder(db, order, newStatus, opts = {}) {
  const now = opts.now || new Date().toISOString();
  const orderId = order.id;
  const eventType = opts.eventType || (newStatus === "expired" ? "expired" : newStatus === "failed" ? "failed" : "released");
  const detail = opts.detail || null;

  const stmts = [
    db
      .prepare(
        `UPDATE product_variants
         SET stock = stock + (
           SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi
           WHERE oi.order_id = ? AND oi.variant_id = product_variants.id
         )
         WHERE EXISTS (
           SELECT 1 FROM orders WHERE id = ? AND payment_status = 'pending' AND restocked_at IS NULL
         )
         AND id IN (SELECT variant_id FROM order_items WHERE order_id = ? AND variant_id IS NOT NULL)`
      )
      .bind(orderId, orderId, orderId),
  ];
  const updateIdx = stmts.length;
  stmts.push(
    db
      .prepare(
        `UPDATE orders
         SET payment_status = ?, restocked_at = ?, hold_expires_at = NULL
         WHERE id = ? AND payment_status = 'pending' AND restocked_at IS NULL`
      )
      .bind(newStatus, now, orderId)
  );
  stmts.push(
    db
      .prepare(
        `INSERT INTO order_events (order_id, type, detail, created_at)
         SELECT ?, ?, ?, ?
         WHERE EXISTS (
           SELECT 1 FROM orders WHERE id = ? AND payment_status = ? AND restocked_at = ?
         )`
      )
      .bind(orderId, eventType, detail, now, orderId, newStatus, now)
  );
  if (opts.eventId) {
    stmts.push(
      db
        .prepare("INSERT OR IGNORE INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?)")
        .bind(opts.eventId, opts.stripeType || "checkout.session.expired", now)
    );
  }

  const res = await db.batch(stmts);
  const changed = Number(res[updateIdx]?.meta?.changes || 0) > 0;
  return { changed, released: changed };
}

/**
 * Fulfil a paid Stripe Checkout Session.
 * - pending -> paid (one guarded batch with the paid event and stripe_events row)
 * - paid/refunded -> no-op, only record stripe_events
 * - expired/failed -> late payment: paid + re-take stock atomically; flag needs_attention if stock is short
 */
export async function fulfilOrder(db, order, session, opts = {}) {
  const now = opts.now || new Date().toISOString();
  const info = extractSessionInfo(session, order);
  const orderId = order.id;
  const eventId = opts.eventId || null;
  const stripeType = opts.stripeType || "checkout.session.completed";

  if (order.payment_status === "paid" || order.payment_status === "refunded") {
    await recordStripeEvent(db, eventId, stripeType, now);
    return { changed: false, needsAttention: false, state: "already_paid", info };
  }

  if (order.payment_status === "expired" || order.payment_status === "failed") {
    const stmts = [];
    stmts.push(
      db
        .prepare(
          `UPDATE orders SET
             payment_status = 'paid',
             paid_at = ?,
             stripe_payment_intent = ?,
             email = ?,
             name = ?,
             shipping_json = ?,
             tax_ore = ?,
             amount_paid_ore = ?,
             total_ore = ?,
             currency = ?,
             hold_expires_at = NULL,
             needs_attention = CASE WHEN EXISTS (
               SELECT 1 FROM order_items oi
               LEFT JOIN product_variants pv ON pv.id = oi.variant_id
               WHERE oi.order_id = orders.id
                 AND (
                   pv.id IS NULL OR pv.stock < (
                     SELECT COALESCE(SUM(oi2.qty), 0) FROM order_items oi2
                     WHERE oi2.order_id = orders.id AND oi2.variant_id IS oi.variant_id
                   )
                 )
             ) THEN 1 ELSE 0 END,
             restocked_at = CASE WHEN EXISTS (
               SELECT 1 FROM order_items oi
               LEFT JOIN product_variants pv ON pv.id = oi.variant_id
               WHERE oi.order_id = orders.id
                 AND (
                   pv.id IS NULL OR pv.stock < (
                     SELECT COALESCE(SUM(oi2.qty), 0) FROM order_items oi2
                     WHERE oi2.order_id = orders.id AND oi2.variant_id IS oi.variant_id
                   )
                 )
             ) THEN restocked_at ELSE NULL END
           WHERE id = ? AND payment_status IN ('expired', 'failed')
           RETURNING needs_attention`
        )
        .bind(
          now,
          info.paymentIntent,
          info.email,
          info.name,
          info.shippingJson,
          info.taxOre,
          info.amountPaidOre,
          info.totalOre,
          info.currency,
          orderId
        )
    );
    stmts.push(
      db
        .prepare(
          `UPDATE product_variants
           SET stock = stock - (
             SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi
             WHERE oi.order_id = ? AND oi.variant_id = product_variants.id
           )
           WHERE EXISTS (
             SELECT 1 FROM orders WHERE id = ? AND payment_status = 'paid' AND paid_at = ? AND needs_attention = 0
           )
           AND id IN (SELECT variant_id FROM order_items WHERE order_id = ? AND variant_id IS NOT NULL)
           AND stock >= (
             SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi
             WHERE oi.order_id = ? AND oi.variant_id = product_variants.id
           )`
        )
        .bind(orderId, orderId, now, orderId, orderId)
    );
    stmts.push(
      db
        .prepare(
          `INSERT INTO order_events (order_id, type, detail, created_at)
           SELECT ?, CASE WHEN needs_attention = 1 THEN 'late_payment_stock_conflict' ELSE 'paid' END,
             CASE WHEN needs_attention = 1
               THEN 'Payment arrived after the hold ended and stock is not available.'
               ELSE 'Late payment; stock re-taken.' END, ?
           FROM orders WHERE id = ? AND payment_status = 'paid' AND paid_at = ?`
        )
        .bind(orderId, now, orderId, now)
    );
    if (eventId) {
      stmts.push(
        db
          .prepare("INSERT OR IGNORE INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?)")
          .bind(eventId, stripeType, now)
      );
    }
    const res = await db.batch(stmts);
    const row = res[0]?.results?.[0];
    const changed = Number(res[0]?.meta?.changes || 0) > 0;
    const needsAttention = changed && Number(row?.needs_attention || 0) === 1;
    return { changed, needsAttention, state: changed ? "late_paid" : "already_paid", info };
  }

  // Normal path: pending -> paid.
  const stmts = [];
  stmts.push(
    db
      .prepare(
        `UPDATE orders SET
           payment_status = 'paid',
           paid_at = ?,
           stripe_payment_intent = ?,
           email = ?,
           name = ?,
           shipping_json = ?,
           tax_ore = ?,
           amount_paid_ore = ?,
           total_ore = ?,
           currency = ?,
           needs_attention = 0,
           hold_expires_at = NULL
         WHERE id = ? AND payment_status = 'pending'
         RETURNING id`
      )
      .bind(
        now,
        info.paymentIntent,
        info.email,
        info.name,
        info.shippingJson,
        info.taxOre,
        info.amountPaidOre,
        info.totalOre,
        info.currency,
        orderId
      )
  );
  stmts.push(
    db
      .prepare(
        `INSERT INTO order_events (order_id, type, detail, created_at)
         SELECT ?, 'paid', NULL, ?
         WHERE EXISTS (
           SELECT 1 FROM orders WHERE id = ? AND payment_status = 'paid' AND paid_at = ?
         )`
      )
      .bind(orderId, now, orderId, now)
  );
  if (eventId) {
    stmts.push(
      db
        .prepare("INSERT OR IGNORE INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?)")
        .bind(eventId, stripeType, now)
    );
  }
  const res = await db.batch(stmts);
  const changed = Number(res[0]?.meta?.changes || 0) > 0;
  return { changed, needsAttention: false, state: changed ? "paid" : "already_paid", info };
}

/** Return stock for a fully refunded order, once. */
export async function restockRefundedOrder(db, orderId, opts = {}) {
  const now = opts.now || new Date().toISOString();
  const stmts = [
    db
      .prepare(
        `UPDATE product_variants
         SET stock = stock + (
           SELECT COALESCE(SUM(oi.qty), 0) FROM order_items oi
           WHERE oi.order_id = ? AND oi.variant_id = product_variants.id
         )
         WHERE EXISTS (
           SELECT 1 FROM orders WHERE id = ? AND payment_status = 'refunded' AND restocked_at IS NULL
         )
         AND id IN (SELECT variant_id FROM order_items WHERE order_id = ? AND variant_id IS NOT NULL)`
      )
      .bind(orderId, orderId, orderId),
    db
      .prepare("UPDATE orders SET restocked_at = ? WHERE id = ? AND payment_status = 'refunded' AND restocked_at IS NULL")
      .bind(now, orderId),
    db
      .prepare(
        `INSERT INTO order_events (order_id, type, detail, created_at)
         SELECT ?, 'restocked', 'Stock returned after refund', ?
         WHERE EXISTS (
           SELECT 1 FROM orders WHERE id = ? AND payment_status = 'refunded' AND restocked_at = ?
         )`
      )
      .bind(orderId, now, orderId, now),
  ];
  const res = await db.batch(stmts);
  return { changed: Number(res[1]?.meta?.changes || 0) > 0 };
}

/** Release up to `limit` pending orders whose hold time has passed. */
export async function sweepExpiredHolds(db, limit = 20) {
  const now = new Date().toISOString();
  try {
    const { results } = await db
      .prepare(
        `SELECT id, payment_status FROM orders
         WHERE payment_status = 'pending' AND hold_expires_at IS NOT NULL AND hold_expires_at < ?
         ORDER BY hold_expires_at ASC LIMIT ?`
      )
      .bind(now, limit)
      .all();
    let released = 0;
    for (const order of results || []) {
      const r = await releaseOrder(db, order, "expired", {
        now,
        eventType: "expired",
        detail: "Hold expired",
      });
      if (r.changed) released++;
    }
    return released;
  } catch (err) {
    console.error("sweepExpiredHolds failed", err);
    return 0;
  }
}

/** Take stock for a new order inside one batch. Returns order id or a conflict result. */
export async function createHold(db, holdRef, items, totals, holdExpiresAt) {
  const now = new Date().toISOString();
  const stmts = [
    db
      .prepare(
        `INSERT INTO orders
           (stripe_session_id, currency, subtotal_ore, shipping_ore, total_ore, payment_status, fulfillment_status, hold_expires_at, created_at)
         VALUES (?, 'DKK', ?, ?, ?, 'pending', 'unfulfilled', ?, ?)`
      )
      .bind(holdRef, totals.subtotalOre, totals.shippingOre, totals.totalOre, holdExpiresAt, now),
  ];
  for (const item of items) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO order_items
             (order_id, product_id, variant_id, name, variant_label, sku, unit_price_ore, qty, line_total_ore)
           SELECT id, ?, ?, ?, ?, ?, ?, ?, ? FROM orders WHERE stripe_session_id = ?`
        )
        .bind(
          item.productId,
          item.variantId,
          item.name,
          item.variantLabel,
          item.sku,
          item.unitPriceOre,
          item.qty,
          item.lineTotalOre,
          holdRef
        )
    );
  }
  const decStart = stmts.length;
  for (const item of items) {
    stmts.push(
      db
        .prepare("UPDATE product_variants SET stock = stock - ? WHERE id = ? AND stock >= ? RETURNING stock")
        .bind(item.qty, item.variantId, item.qty)
    );
  }
  const res = await db.batch(stmts);

  const orderRow = await db.prepare("SELECT id FROM orders WHERE stripe_session_id = ?").bind(holdRef).first();
  const orderId = orderRow?.id;
  const changed = [];
  const failed = [];
  items.forEach((item, i) => {
    const r = res[decStart + i];
    const ok = (Number(r?.meta?.changes || 0) > 0) || (Array.isArray(r?.results) && r.results.length > 0);
    if (ok) changed.push(item);
    else failed.push(item);
  });

  if (failed.length || !orderId) {
    // Compensating batch: restock only the lines that were taken, mark the order failed.
    const compensate = [];
    for (const item of changed) {
      compensate.push(
        db.prepare("UPDATE product_variants SET stock = stock + ? WHERE id = ?").bind(item.qty, item.variantId)
      );
    }
    compensate.push(
      db
        .prepare(
          `UPDATE orders SET payment_status = 'failed', restocked_at = ?, hold_expires_at = NULL
           WHERE id = ? AND payment_status = 'pending' AND restocked_at IS NULL`
        )
        .bind(now, orderId)
    );
    compensate.push(
      db
        .prepare(
          `INSERT INTO order_events (order_id, type, detail, created_at)
           SELECT ?, 'released', 'Stock ran out while the checkout was created', ?
           WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND payment_status = 'failed' AND restocked_at = ?)`
        )
        .bind(orderId, now, orderId, now)
    );
    await db.batch(compensate);
    return { ok: false, orderId, failed };
  }

  await db
    .prepare(
      `INSERT INTO order_events (order_id, type, detail, created_at)
       SELECT ?, 'held', 'Stock held for checkout', ?
       WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND payment_status = 'pending')`
    )
    .bind(orderId, now, orderId)
    .run();

  return { ok: true, orderId };
}
