// POST /api/stripe/webhook — Stripe signature check, idempotency, order state changes.

import { fail, json, methodNotAllowed, orderRef, moneyText } from "../../_lib/http.js";
import { fulfilOrder, releaseOrder, recordStripeEvent } from "../../_lib/stock.js";
import { verifyStripeSignature, stripeConfigured } from "../../_lib/stripe.js";
import { sendOrderAlert } from "../../_lib/email.js";

async function findOrderForSession(db, session) {
  const oid = Number(session?.metadata?.order_id);
  if (Number.isInteger(oid) && oid > 0) {
    const row = await db.prepare("SELECT * FROM orders WHERE id = ?").bind(oid).first();
    if (row) return row;
  }
  if (session?.id) {
    const row = await db.prepare("SELECT * FROM orders WHERE stripe_session_id = ?").bind(session.id).first();
    if (row) return row;
  }
  return null;
}

async function alertOwner(env, db, orderId, origin) {
  try {
    await sendOrderAlert(env, db, orderId, origin);
  } catch (err) {
    console.error("sendOrderAlert failed", err);
  }
}

async function handleRefund(db, event) {
  const charge = event.data?.object || {};
  const eventId = event.id;
  const type = event.type || "charge.refunded";
  const now = new Date().toISOString();
  const paymentIntent = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
  if (!paymentIntent) {
    await recordStripeEvent(db, eventId, type, now);
    return;
  }
  const order = await db.prepare("SELECT * FROM orders WHERE stripe_payment_intent = ?").bind(paymentIntent).first();
  if (!order || !["paid", "refunded"].includes(order.payment_status)) {
    await recordStripeEvent(db, eventId, type, now);
    return;
  }

  const refunded = Number(charge.amount_refunded || 0);
  const paid = Number(charge.amount || order.amount_paid_ore || 0);
  const fully = charge.refunded === true || (paid > 0 && refunded >= paid);
  const newStatus = fully ? "refunded" : order.payment_status === "refunded" ? "refunded" : "paid";

  const batch = [
    db
      .prepare(
        `UPDATE orders SET
           payment_status = ?,
           amount_refunded_ore = ?,
           amount_paid_ore = COALESCE(?, amount_paid_ore)
         WHERE id = ? AND payment_status IN ('paid', 'refunded')`
      )
      .bind(newStatus, refunded, paid || null, order.id),
    db
      .prepare("INSERT OR IGNORE INTO stripe_events (event_id, type, received_at) VALUES (?, ?, ?)")
      .bind(eventId, type, now),
  ];
  const res = await db.batch(batch);
  const changed = Number(res[0]?.meta?.changes || 0) > 0;
  if (changed) {
    const label = order.currency === "DKK" ? "kr" : order.currency || "kr";
    const detail = fully
      ? `Full refund ${moneyText(refunded, label)}`
      : `Partial refund ${moneyText(refunded, label)}`;
    try {
      await db
        .prepare("INSERT INTO order_events (order_id, type, detail, created_at) VALUES (?, 'refunded', ?, ?)")
        .bind(order.id, detail, now)
        .run();
    } catch (err) {
      console.error("refund event insert failed", err);
    }
  }
}

export async function onRequestPost({ request, env }) {
  const db = env.DB;
  const rawBody = await request.text();
  const signature = request.headers.get("Stripe-Signature");
  if (!signature) return fail(400, "missing_signature", "Missing Stripe signature.");
  if (!env.STRIPE_WEBHOOK_SECRET) {
    return fail(500, "webhook_not_configured", "Webhook secret is not set.");
  }

  let event;
  try {
    event = await verifyStripeSignature(env, rawBody, signature);
  } catch (err) {
    console.error("Stripe webhook signature check failed", err?.message || err);
    return fail(400, "invalid_signature", "Invalid Stripe signature.");
  }
  if (!event || !event.id || !event.type) return fail(400, "invalid_event", "Invalid Stripe event.");

  const now = new Date().toISOString();
  const existing = await db.prepare("SELECT event_id FROM stripe_events WHERE event_id = ?").bind(event.id).first();
  if (existing) return json({ received: true, duplicate: true });

  const origin = env.SITE_URL || new URL(request.url).origin;

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data?.object || {};
        const order = await findOrderForSession(db, session);
        if (!order) {
          await recordStripeEvent(db, event.id, event.type, now);
          return json({ received: true });
        }
        if (event.type === "checkout.session.completed" && session.payment_status !== "paid" && session.payment_status !== "no_payment_required") {
          // Delayed payment method: wait for async_payment_succeeded / async_payment_failed.
          await recordStripeEvent(db, event.id, event.type, now);
          return json({ received: true });
        }
        const result = await fulfilOrder(db, order, session, { eventId: event.id, stripeType: event.type });
        if (result.changed) await alertOwner(env, db, order.id, origin);
        return json({ received: true });
      }

      case "checkout.session.async_payment_failed":
      case "checkout.session.expired": {
        const session = event.data?.object || {};
        const order = await findOrderForSession(db, session);
        if (!order) {
          await recordStripeEvent(db, event.id, event.type, now);
          return json({ received: true });
        }
        const failed = event.type === "checkout.session.async_payment_failed";
        await releaseOrder(db, order, failed ? "failed" : "expired", {
          eventId: event.id,
          stripeType: event.type,
          eventType: failed ? "failed" : "expired",
          detail: failed ? "Payment failed" : "Checkout session expired",
        });
        return json({ received: true });
      }

      case "charge.refunded": {
        await handleRefund(db, event);
        return json({ received: true });
      }

      default: {
        await recordStripeEvent(db, event.id, event.type, now);
        return json({ received: true });
      }
    }
  } catch (err) {
    console.error("Stripe webhook handler failed", event.type, event.id, err);
    // No stripe_events row was committed if the batch failed; Stripe will retry.
    return fail(500, "webhook_failed", "Webhook processing failed.");
  }
}

export function onRequest() {
  return methodNotAllowed("POST");
}
