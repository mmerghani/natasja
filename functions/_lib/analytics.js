// Sales and visitor analytics for the admin dashboard.

import { addDays, dayKey, dayStartUtc, orderRef } from "./http.js";

function emptyKpi() {
  return { revenueOre: 0, paidOrders: 0, aovOre: 0, visits: 0 };
}

function finishKpi(k) {
  return {
    revenueOre: Math.round(k.revenueOre),
    paidOrders: k.paidOrders,
    aovOre: k.paidOrders > 0 ? Math.round(k.revenueOre / k.paidOrders) : 0,
    visits: k.visits,
  };
}

export async function getAnalytics(db, settings, rawRange = 30) {
  const requested = Number(rawRange);
  const range = [7, 30, 90].includes(requested) ? requested : 30;
  const today = dayKey();
  const span = Math.max(range, 30);
  const start = addDays(today, -(span - 1));
  const rangeStart = addDays(today, -(range - 1));
  const tomorrow = addDays(today, 1);
  const startUtc = dayStartUtc(start).toISOString();
  const rangeStartUtc = dayStartUtc(rangeStart).toISOString();
  const endUtc = dayStartUtc(tomorrow).toISOString();
  const threshold = Number(settings.low_stock_threshold ?? 3);

  const dayMap = new Map();
  for (let i = 0; i < span; i++) {
    const day = addDays(start, i);
    dayMap.set(day, { day, revenueOre: 0, paidOrders: 0, visits: 0, productViews: 0 });
  }

  // Paid / refunded orders, booked on the Europe/Copenhagen day of paid_at.
  const { results: paidRows } = await db
    .prepare(
      `SELECT id, paid_at, amount_paid_ore, amount_refunded_ore
       FROM orders
       WHERE payment_status IN ('paid', 'refunded') AND paid_at IS NOT NULL AND paid_at >= ? AND paid_at < ?`
    )
    .bind(startUtc, endUtc)
    .all();
  for (const row of paidRows || []) {
    const day = dayKey(new Date(row.paid_at));
    const entry = dayMap.get(day);
    if (!entry) continue;
    entry.revenueOre += Number(row.amount_paid_ore || 0) - Number(row.amount_refunded_ore || 0);
    entry.paidOrders += 1;
  }

  // Visitor counters.
  const { results: statRows } = await db
    .prepare("SELECT day, kind, key, count FROM stats_daily WHERE day >= ? AND day <= ?")
    .bind(start, today)
    .all();
  const pageViews = new Map();
  const productViews = new Map();
  for (const row of statRows || []) {
    const entry = dayMap.get(row.day);
    const count = Number(row.count || 0);
    if (entry) {
      if (row.kind === "page") entry.visits += count;
      else entry.productViews += count;
    }
    if (row.day >= rangeStart) {
      const target = row.kind === "page" ? pageViews : productViews;
      target.set(row.key, (target.get(row.key) || 0) + count);
    }
  }

  const dayList = Array.from(dayMap.values());
  const series = dayList.slice(-range);

  function periodKpi(days) {
    const k = emptyKpi();
    for (const entry of dayList.slice(-days)) {
      k.revenueOre += entry.revenueOre;
      k.paidOrders += entry.paidOrders;
      k.visits += entry.visits;
    }
    return finishKpi(k);
  }

  // Top products in the selected range.
  const { results: itemRows } = await db
    .prepare(
      `SELECT oi.product_id, oi.name, oi.qty, oi.line_total_ore, p.slug,
              o.subtotal_ore, o.amount_refunded_ore
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       LEFT JOIN products p ON p.id = oi.product_id
       WHERE o.payment_status IN ('paid', 'refunded') AND o.paid_at IS NOT NULL
         AND o.paid_at >= ? AND o.paid_at < ?`
    )
    .bind(rangeStartUtc, endUtc)
    .all();
  const productMap = new Map();
  for (const row of itemRows || []) {
    const key = row.product_id !== null && row.product_id !== undefined ? `id:${row.product_id}` : `name:${row.name}`;
    if (!productMap.has(key)) {
      productMap.set(key, {
        productId: row.product_id ?? null,
        name: row.name,
        slug: row.slug || null,
        units: 0,
        revenueOre: 0,
        views: 0,
      });
    }
    const entry = productMap.get(key);
    // Spread order-level refunds over the item lines in proportion to their value,
    // so a fully refunded order counts as zero and a partial refund lowers revenue.
    const subtotal = Number(row.subtotal_ore || 0);
    const refunded = Math.max(0, Number(row.amount_refunded_ore || 0));
    const keptShare = subtotal > 0 ? Math.max(0, 1 - refunded / subtotal) : refunded > 0 ? 0 : 1;
    entry.units += Math.round(Number(row.qty || 0) * keptShare);
    entry.revenueOre += Math.round(Number(row.line_total_ore || 0) * keptShare);
  }
  for (const entry of productMap.values()) {
    if (entry.slug) entry.views = productViews.get(entry.slug) || 0;
  }
  const topProducts = Array.from(productMap.values())
    .filter((e) => e.revenueOre > 0 || e.units > 0)
    .sort((a, b) => b.revenueOre - a.revenueOre || b.units - a.units || a.name.localeCompare(b.name))
    .slice(0, 12);

  const topPages = Array.from(pageViews, ([key, views]) => ({ key, views }))
    .sort((a, b) => b.views - a.views || a.key.localeCompare(b.key))
    .slice(0, 15);

  const rangeRevenue = series.reduce((s, d) => s + d.revenueOre, 0);
  const rangeOrders = series.reduce((s, d) => s + d.paidOrders, 0);
  const rangeVisits = series.reduce((s, d) => s + d.visits, 0);
  const conversionRate = rangeVisits > 0 ? Math.round((rangeOrders / rangeVisits) * 10000) / 10000 : 0;

  const { results: attentionRows } = await db
    .prepare(
      `SELECT id, email, name, total_ore, created_at
       FROM orders WHERE needs_attention = 1 AND payment_status = 'paid'
       ORDER BY created_at DESC LIMIT 10`
    )
    .all();
  const needsAttention = (attentionRows || []).map((o) => ({
    id: o.id,
    ref: orderRef(o.id),
    email: o.email,
    name: o.name,
    totalOre: Number(o.total_ore),
    createdAt: o.created_at,
  }));

  const { results: lowRows } = await db
    .prepare(
      `SELECT p.id AS product_id, p.name AS product_name, pv.id AS variant_id, pv.label, pv.sku, pv.stock
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.active = 1 AND p.active = 1 AND pv.stock <= ?
       ORDER BY pv.stock ASC, p.name COLLATE NOCASE ASC, pv.sort_order ASC
       LIMIT 20`
    )
    .bind(threshold)
    .all();
  const lowStock = (lowRows || []).map((v) => ({
    productId: v.product_id,
    productName: v.product_name,
    variantId: v.variant_id,
    label: v.label,
    sku: v.sku,
    stock: Number(v.stock),
    active: true,
  }));

  const { results: recentRows } = await db
    .prepare(
      `SELECT o.id, o.email, o.name, o.total_ore, o.payment_status, o.fulfillment_status,
              o.needs_attention, o.created_at,
              (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
       FROM orders o ORDER BY o.created_at DESC, o.id DESC LIMIT 5`
    )
    .all();
  const recentOrders = (recentRows || []).map((o) => ({
    id: o.id,
    ref: orderRef(o.id),
    email: o.email,
    name: o.name,
    totalOre: Number(o.total_ore),
    paymentStatus: o.payment_status,
    fulfillmentStatus: o.fulfillment_status,
    needsAttention: Boolean(o.needs_attention),
    itemCount: Number(o.item_count || 0),
    createdAt: o.created_at,
  }));

  return {
    range,
    kpis: {
      today: periodKpi(1),
      d7: periodKpi(7),
      d30: periodKpi(30),
    },
    series,
    topProducts,
    topPages,
    conversionRate,
    needsAttention,
    lowStock,
    recentOrders,
    totals: {
      revenueOre: Math.round(rangeRevenue),
      paidOrders: rangeOrders,
      visits: rangeVisits,
    },
  };
}
