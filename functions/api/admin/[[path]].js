// Admin API router: /api/admin/* (auth, products, images, orders, analytics, settings, exports).

import {
  json,
  fail,
  readJson,
  isInt,
  cleanString,
  imageUrl,
  orderRef,
  orderIdFromRef,
  dayStartUtc,
  addDays,
  isEmail,
  dkkNumber,
  csvResponse,
} from "../../_lib/http.js";
import { loadSettings, writeSettings } from "../../_lib/settings.js";
import {
  requestLoginCode,
  verifyLoginCode,
  getAdminSession,
  clearSessionCookie,
  isSecureRequest,
  sameOrigin,
} from "../../_lib/auth.js";
import { stripeMode } from "../../_lib/stripe.js";
import { releaseOrder, restockRefundedOrder } from "../../_lib/stock.js";
import { getAnalytics } from "../../_lib/analytics.js";

const MAX_PRICE_ORE = 10000000; // 100 000 kr

/* ============================================================
   Small helpers
   ============================================================ */

function getSegments(params) {
  if (Array.isArray(params?.path)) return params.path.filter(Boolean).map(String);
  if (typeof params?.path === "string") return params.path.split("/").filter(Boolean);
  return [];
}

function parseRange(url) {
  try {
    const raw = JSON.parse(url.searchParams.get("range") || "[0,24]");
    if (Array.isArray(raw) && raw.length === 2) {
      const start = Math.max(0, Number(raw[0]) || 0);
      let end = Math.max(start, Number(raw[1]) || 0);
      if (end - start > 999) end = start + 999;
      return { start, end };
    }
  } catch {}
  return { start: 0, end: 24 };
}

function parseSort(url, allowed, fallbackField, fallbackOrder = "ASC") {
  try {
    const raw = JSON.parse(url.searchParams.get("sort") || "null");
    if (Array.isArray(raw) && allowed[raw[0]]) {
      const dir = String(raw[1] || "ASC").toUpperCase() === "DESC" ? "DESC" : "ASC";
      return { field: raw[0], order: dir, sql: allowed[raw[0]] };
    }
  } catch {}
  return { field: fallbackField, order: fallbackOrder, sql: allowed[fallbackField] };
}

function parseFilter(url) {
  try {
    const raw = JSON.parse(url.searchParams.get("filter") || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function validDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function settingsResponse(env, s) {
  return {
    shippingFlatOre: Number(s.shipping_flat_ore),
    freeShippingThresholdOre: Number(s.free_shipping_threshold_ore),
    lowStockThreshold: Number(s.low_stock_threshold),
    maxQtyPerItem: Number(s.max_qty_per_item),
    notifyEmail: s.notify_email,
    shopOpen: Boolean(s.shop_open),
    currency: s.currency,
    currencyLabel: s.currency_label,
    mode: stripeMode(env),
    resendConfigured: Boolean(env.RESEND_API_KEY),
    turnstileConfigured: Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY),
  };
}

/* ============================================================
   Auth handlers
   ============================================================ */

async function handleRequestCode(request, env) {
  if (!sameOrigin(request)) return fail(403, "bad_origin", "This request is not allowed.");
  const parsed = await readJson(request);
  if (!parsed.ok) return fail(400, "invalid_json", "Invalid request.");
  const res = await requestLoginCode(env, env.DB, parsed.data?.email);
  if (!res.ok) return fail(res.status, res.code, res.message, res.details);
  return json(res.data, res.status);
}

async function handleVerifyCode(request, env) {
  if (!sameOrigin(request)) return fail(403, "bad_origin", "This request is not allowed.");
  const parsed = await readJson(request);
  if (!parsed.ok) return fail(400, "invalid_json", "Invalid request.");
  const res = await verifyLoginCode(env, env.DB, parsed.data?.email, parsed.data?.code);
  if (!res.ok) return fail(res.status, res.code, res.message, res.details);
  return json({ email: res.email }, 200, { "Set-Cookie": res.cookie });
}

function handleLogout(request) {
  return new Response(null, {
    status: 204,
    headers: {
      "Set-Cookie": clearSessionCookie(isSecureRequest(request)),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function handleMe(env, session) {
  const s = await loadSettings(env.DB);
  return json({
    email: session.email,
    mode: stripeMode(env),
    shopOpen: Boolean(s.shop_open),
    currency: s.currency,
    currencyLabel: s.currency_label,
    notifyEmail: s.notify_email,
    resendConfigured: Boolean(env.RESEND_API_KEY),
    turnstileConfigured: Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY),
  });
}

/* ============================================================
   Products
   ============================================================ */

const PRODUCT_SORTS = {
  sortOrder: "p.sort_order",
  name: "p.name COLLATE NOCASE",
  priceOre: "p.price_ore",
  totalStock: "total_stock",
  createdAt: "p.created_at",
  category: "p.category COLLATE NOCASE",
  active: "p.active",
};

function decorateProduct(p, variants, orderCount, extraTotalStock) {
  const totalStock = extraTotalStock !== undefined ? Number(extraTotalStock || 0) : variants.reduce((s, v) => s + Number(v.stock || 0), 0);
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    description: p.description || "",
    category: p.category || "",
    badge: p.badge || null,
    priceOre: Number(p.price_ore),
    compareAtPriceOre: p.compare_at_price_ore === null || p.compare_at_price_ore === undefined ? null : Number(p.compare_at_price_ore),
    imageKey: p.image_key || null,
    imageUrl: imageUrl(p.image_key),
    active: Boolean(p.active),
    sortOrder: Number(p.sort_order || 0),
    createdAt: p.created_at,
    updatedAt: p.updated_at,
    orderCount: Number(orderCount || 0),
    totalStock,
    variants: variants.map((v) => ({
      id: v.id,
      label: v.label ?? null,
      sku: v.sku || null,
      stock: Number(v.stock || 0),
      sortOrder: Number(v.sort_order || 0),
      active: Boolean(v.active),
    })),
  };
}

async function hydrateProducts(db, rows) {
  const ids = (rows || []).map((r) => r.id);
  if (!ids.length) return [];
  const ph = ids.map(() => "?").join(",");
  const { results: variantRows } = await db
    .prepare(`SELECT * FROM product_variants WHERE product_id IN (${ph}) AND active = 1 ORDER BY sort_order ASC, id ASC`)
    .bind(...ids)
    .all();
  const { results: orderRows } = await db
    .prepare(`SELECT product_id, COUNT(*) AS c FROM order_items WHERE product_id IN (${ph}) GROUP BY product_id`)
    .bind(...ids)
    .all();
  const variantsBy = new Map();
  for (const v of variantRows || []) {
    if (!variantsBy.has(v.product_id)) variantsBy.set(v.product_id, []);
    variantsBy.get(v.product_id).push(v);
  }
  const ordersBy = new Map((orderRows || []).map((r) => [r.product_id, Number(r.c || 0)]));
  return rows.map((p) => decorateProduct(p, variantsBy.get(p.id) || [], ordersBy.get(p.id) || 0, p.total_stock));
}

async function loadProductFull(db, id) {
  const p = await db.prepare("SELECT * FROM products WHERE id = ?").bind(id).first();
  if (!p) return null;
  const { results: variants } = await db
    .prepare("SELECT * FROM product_variants WHERE product_id = ? AND active = 1 ORDER BY sort_order ASC, id ASC")
    .bind(id)
    .all();
  const count = await db.prepare("SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?").bind(id).first();
  return decorateProduct(p, variants || [], Number(count?.c || 0));
}

async function queryProducts(db, settings, filter, sort, range = null) {
  const where = [];
  const params = [];
  const q = cleanString(filter.q, 100);
  if (q) {
    const like = `%${q}%`;
    where.push(
      "(p.name LIKE ? OR p.slug LIKE ? OR EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.active = 1 AND v.sku LIKE ?))"
    );
    params.push(like, like, like);
  }
  const category = cleanString(filter.category, 60);
  if (category) {
    where.push("p.category = ?");
    params.push(category);
  }
  if (filter.active === "true" || filter.active === true) where.push("p.active = 1");
  else if (filter.active === "false" || filter.active === false) where.push("p.active = 0");
  if (filter.stock === "out") {
    where.push("NOT EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.active = 1 AND v.stock > 0)");
  } else if (filter.stock === "low") {
    const threshold = Number(settings.low_stock_threshold ?? 3);
    where.push("EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.active = 1 AND v.stock > 0 AND v.stock <= ?)");
    params.push(threshold);
  }
  const whereSql = where.length ? "WHERE " + where.join(" AND ") : "";
  const totalRow = await db.prepare(`SELECT COUNT(*) AS c FROM products p ${whereSql}`).bind(...params).first();
  const total = Number(totalRow?.c || 0);

  let sql = `SELECT p.*, COALESCE((SELECT SUM(v.stock) FROM product_variants v WHERE v.product_id = p.id AND v.active = 1), 0) AS total_stock
             FROM products p ${whereSql}
             ORDER BY ${sort.sql} ${sort.order}, p.id ASC`;
  const listParams = [...params];
  if (range) {
    sql += " LIMIT ? OFFSET ?";
    listParams.push(range.end - range.start + 1, range.start);
  }
  const { results } = await db.prepare(sql).bind(...listParams).all();
  const data = await hydrateProducts(db, results || []);
  return { data, total };
}

function validateProductPayload(body) {
  if (!body || typeof body !== "object") return { error: "Invalid product data." };
  const name = cleanString(body.name, 160);
  if (!name) return { error: "Enter a product name." };
  const slug = cleanString(body.slug, 100).toLowerCase();
  if (!slug) return { error: "Enter a URL slug." };
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return { error: "Slug must use lowercase letters, numbers and single hyphens." };
  }
  const description = cleanString(body.description, 4000);
  const category = cleanString(body.category, 60) || null;
  const badge = cleanString(body.badge, 50) || null;
  if (!isInt(body.priceOre, 0, MAX_PRICE_ORE)) return { error: "Enter a valid price in DKK (0 to 100 000 kr)." };
  let compare = body.compareAtPriceOre;
  if (compare === "" || compare === undefined) compare = null;
  if (compare !== null && !isInt(compare, 0, MAX_PRICE_ORE)) {
    return { error: "Enter a valid compare-at price, or leave it empty." };
  }
  let imageKey = cleanString(body.imageKey, 500);
  if (!imageKey) imageKey = null;
  else if (!/^(\/images\/[A-Za-z0-9._/\p{L}-]+|products\/[a-z0-9-]+\.(jpg|jpeg|png|webp))$/u.test(imageKey) || imageKey.includes("..")) {
    return { error: "The image reference is not valid. Upload the photo again." };
  }
  const active = body.active === undefined ? true : Boolean(body.active);
  let sortOrder = body.sortOrder === undefined || body.sortOrder === "" ? 0 : Number(body.sortOrder);
  if (!isInt(sortOrder, -100000, 100000)) return { error: "Sort order must be a whole number." };

  const rawVariants = Array.isArray(body.variants) ? body.variants : [];
  const activeVariants = rawVariants.filter((v) => v && v.active !== false);
  if (!activeVariants.length) return { error: "Add at least one size, option or stock row." };
  if (activeVariants.length > 40) return { error: "A product can have at most 40 sizes or options." };

  const seen = new Set();
  const variants = [];
  for (let i = 0; i < activeVariants.length; i++) {
    const raw = activeVariants[i];
    const hasLabel = raw.label !== null && raw.label !== undefined && String(raw.label).trim() !== "";
    const label = hasLabel ? cleanString(raw.label, 40) : null;
    const sku = cleanString(raw.sku, 80) || null;
    const stock = Number(raw.stock);
    if (!isInt(stock, 0, 100000)) return { error: `Stock for ${label || "the product"} must be a whole number from 0 to 100000.` };
    let vSort = raw.sortOrder === undefined || raw.sortOrder === null || raw.sortOrder === "" ? i : Number(raw.sortOrder);
    if (!isInt(vSort, -100000, 100000)) vSort = i;
    // baseStock is the stock shown when the admin opened the form. When present,
    // stock edits apply as a delta so concurrent sales are never overwritten.
    let baseStock = null;
    if (raw.baseStock !== undefined && raw.baseStock !== null && raw.baseStock !== "") {
      baseStock = Number(raw.baseStock);
      if (!isInt(baseStock, 0, 100000)) return { error: `Stock for ${label || "the product"} is not valid. Reload the product and try again.` };
    }
    if (label !== null) {
      const lower = label.toLowerCase();
      if (seen.has(lower)) return { error: `The option name "${label}" is used more than once.` };
      seen.add(lower);
    }
    variants.push({ label, sku, stock, sortOrder: vSort, baseStock });
  }
  const labelled = variants.filter((v) => v.label !== null).length;
  if (labelled > 0 && labelled < variants.length) {
    return { error: "Add a size or option name to every row, or turn options off." };
  }
  if (labelled === 0 && variants.length > 1) {
    return { error: "Turn on sizes or options to use more than one stock row." };
  }
  return {
    data: { name, slug, description, category, badge, priceOre: body.priceOre, compareAtPriceOre: compare, imageKey, active, sortOrder, variants },
  };
}

async function createProduct(db, payload) {
  const d = payload.data;
  const existing = await db.prepare("SELECT id FROM products WHERE slug = ?").bind(d.slug).first();
  if (existing) return { error: "That slug is already in use. Choose another one.", status: 409, code: "slug_taken" };
  const now = new Date().toISOString();
  const stmts = [
    db
      .prepare(
        `INSERT INTO products
           (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(d.slug, d.name, d.description, d.category, d.badge, d.priceOre, d.compareAtPriceOre, d.imageKey, d.active ? 1 : 0, d.sortOrder, now, now),
  ];
  for (const v of d.variants) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO product_variants (product_id, label, sku, stock, sort_order, active)
           SELECT id, ?, ?, ?, ?, 1 FROM products WHERE slug = ?`
        )
        .bind(v.label, v.sku, v.stock, v.sortOrder, d.slug)
    );
  }
  await db.batch(stmts);
  const row = await db.prepare("SELECT id FROM products WHERE slug = ?").bind(d.slug).first();
  return { data: await loadProductFull(db, row.id) };
}

async function updateProduct(db, id, payload) {
  const d = payload.data;
  const existing = await db.prepare("SELECT * FROM products WHERE id = ?").bind(id).first();
  if (!existing) return { error: "Product not found.", status: 404, code: "not_found" };
  const clash = await db.prepare("SELECT id FROM products WHERE slug = ? AND id <> ?").bind(d.slug, id).first();
  if (clash) return { error: "That slug is already in use. Choose another one.", status: 409, code: "slug_taken" };
    const { results: existingVariants } = await db.prepare("SELECT * FROM product_variants WHERE product_id = ? ORDER BY id").bind(id).all();
  const nullVariant = (existingVariants || []).find((v) => v.label === null);
  const existingByLabel = new Map();
  for (const row of existingVariants || []) {
    if (row.label !== null) existingByLabel.set(row.label, row);
  }
  const now = new Date().toISOString();

  const stmts = [
    db
      .prepare(
        `UPDATE products SET
           slug = ?, name = ?, description = ?, category = ?, badge = ?, price_ore = ?, compare_at_price_ore = ?,
           image_key = ?, active = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(d.slug, d.name, d.description, d.category, d.badge, d.priceOre, d.compareAtPriceOre, d.imageKey, d.active ? 1 : 0, d.sortOrder, now, id),
    db.prepare("UPDATE product_variants SET active = 0 WHERE product_id = ?").bind(id),
  ];
  for (const v of d.variants) {
    const match = v.label !== null ? existingByLabel.get(v.label) : nullVariant;
    // Only active rows with a known base stock use a delta. New or reactivated
    // rows take the submitted stock as an absolute value.
    const delta = match && Number(match.active) === 1 && v.baseStock !== null ? v.stock - v.baseStock : null;
    if (match) {
      stmts.push(
        db
          .prepare(
            `UPDATE product_variants SET
               label = ?, sku = ?,
               stock = CASE WHEN ? IS NULL THEN ? ELSE MAX(0, stock + ?) END,
               sort_order = ?, active = 1
             WHERE id = ? AND product_id = ?`
          )
          .bind(v.label, v.sku, delta, v.stock, delta, v.sortOrder, match.id, id)
      );
    } else if (v.label !== null) {
      stmts.push(
        db
          .prepare("INSERT INTO product_variants (product_id, label, sku, stock, sort_order, active) VALUES (?, ?, ?, ?, ?, 1)")
          .bind(id, v.label, v.sku, v.stock, v.sortOrder)
      );
    } else {
      stmts.push(
        db.prepare("INSERT INTO product_variants (product_id, label, sku, stock, sort_order, active) VALUES (?, NULL, ?, ?, ?, 1)")
          .bind(id, v.sku, v.stock, v.sortOrder)
      );
    }
  }
  await db.batch(stmts);
  return { data: await loadProductFull(db, id) };
}

function productsCsv(db, settings, filter, sort) {
  return queryProducts(db, settings, filter, sort, null).then(({ data }) => {
    const header = ["ID", "Slug", "Name", "Category", "Badge", "Price DKK", "Compare-at DKK", "Active", "Sort order", "Total stock", "Variants (label:stock)", "SKU(s)", "Image URL"];
    const rows = data.map((p) => [
      p.id,
      p.slug,
      p.name,
      p.category,
      p.badge || "",
      dkkNumber(p.priceOre),
      p.compareAtPriceOre === null ? "" : dkkNumber(p.compareAtPriceOre),
      p.active ? "yes" : "no",
      p.sortOrder,
      p.totalStock,
      p.variants.map((v) => `${v.label || "single"}:${v.stock}`).join(", "),
      p.variants.map((v) => v.sku).filter(Boolean).join(", "),
      p.imageUrl,
    ]);
    return csvResponse("natasja-products.csv", header, rows);
  });
}

/* ============================================================
   Orders
   ============================================================ */

const ORDER_SORTS = {
  createdAt: "o.created_at",
  totalOre: "o.total_ore",
  paymentStatus: "o.payment_status",
  fulfillmentStatus: "o.fulfillment_status",
  email: "o.email COLLATE NOCASE",
  name: "o.name COLLATE NOCASE",
};

function buildOrderWhere(filter) {
  const where = [];
  const params = [];
  const q = cleanString(filter.q, 100);
  if (q) {
    const like = `%${q}%`;
    const id = orderIdFromRef(q);
    if (id) {
      where.push("(o.id = ? OR o.email LIKE ? OR o.name LIKE ?)");
      params.push(id, like, like);
    } else {
      where.push("(o.email LIKE ? OR o.name LIKE ?)");
      params.push(like, like);
    }
  }
  if (["pending", "paid", "refunded", "expired", "failed"].includes(filter.paymentStatus)) {
    where.push("o.payment_status = ?");
    params.push(filter.paymentStatus);
  }
  if (["unfulfilled", "shipped"].includes(filter.fulfillmentStatus)) {
    where.push("o.fulfillment_status = ?");
    params.push(filter.fulfillmentStatus);
  }
  if (filter.needsAttention === "true" || filter.needsAttention === true) where.push("o.needs_attention = 1");
  else if (filter.needsAttention === "false" || filter.needsAttention === false) where.push("o.needs_attention = 0");
  if (validDay(filter.from)) {
    where.push("o.created_at >= ?");
    params.push(dayStartUtc(filter.from).toISOString());
  }
  if (validDay(filter.to)) {
    where.push("o.created_at < ?");
    params.push(dayStartUtc(addDays(filter.to, 1)).toISOString());
  }
  return { whereSql: where.length ? "WHERE " + where.join(" AND ") : "", params };
}

function orderSummary(o) {
  return {
    id: o.id,
    ref: orderRef(o.id),
    email: o.email || null,
    name: o.name || null,
    totalOre: Number(o.total_ore),
    currency: o.currency || "DKK",
    paymentStatus: o.payment_status,
    fulfillmentStatus: o.fulfillment_status,
    needsAttention: Boolean(o.needs_attention),
    createdAt: o.created_at,
    paidAt: o.paid_at || null,
    itemCount: Number(o.item_count || 0),
  };
}

async function queryOrders(db, { filter, sort, range }) {
  const { whereSql, params } = buildOrderWhere(filter);
  const totalRow = await db.prepare(`SELECT COUNT(*) AS c FROM orders o ${whereSql}`).bind(...params).first();
  const total = Number(totalRow?.c || 0);
  let sql = `SELECT o.*, (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
             FROM orders o ${whereSql}
             ORDER BY ${sort.sql} ${sort.order}, o.id DESC`;
  const listParams = [...params];
  if (range) {
    sql += " LIMIT ? OFFSET ?";
    listParams.push(range.end - range.start + 1, range.start);
  }
  const { results } = await db.prepare(sql).bind(...listParams).all();
  return { data: (results || []).map(orderSummary), total };
}

async function getOrderDetail(db, id) {
  const o = await db.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  if (!o) return null;
  const { results: items } = await db.prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY id").bind(id).all();
  const { results: events } = await db.prepare("SELECT * FROM order_events WHERE order_id = ? ORDER BY id ASC").bind(id).all();
  let shipping = null;
  if (o.shipping_json) {
    try {
      const parsed = JSON.parse(o.shipping_json);
      if (parsed && typeof parsed === "object") shipping = parsed;
    } catch {}
  }
  const base = orderSummary({ ...o, item_count: (items || []).length });
  return {
    ...base,
    subtotalOre: Number(o.subtotal_ore),
    shippingOre: Number(o.shipping_ore),
    taxOre: o.tax_ore === null || o.tax_ore === undefined ? null : Number(o.tax_ore),
    amountPaidOre: o.amount_paid_ore === null || o.amount_paid_ore === undefined ? null : Number(o.amount_paid_ore),
    amountRefundedOre: Number(o.amount_refunded_ore || 0),
    restockedAt: o.restocked_at || null,
    holdExpiresAt: o.hold_expires_at || null,
    note: o.note || "",
    shippedAt: o.shipped_at || null,
    stripeSessionId: o.stripe_session_id || null,
    stripePaymentIntent: o.stripe_payment_intent || null,
    shipping,
    items: (items || []).map((i) => ({
      id: i.id,
      productId: i.product_id,
      variantId: i.variant_id,
      name: i.name,
      variantLabel: i.variant_label ?? null,
      sku: i.sku || null,
      unitPriceOre: Number(i.unit_price_ore),
      qty: Number(i.qty),
      lineTotalOre: Number(i.line_total_ore),
    })),
    events: (events || []).map((e) => ({
      id: e.id,
      type: e.type,
      detail: e.detail || null,
      createdAt: e.created_at,
    })),
  };
}

function formatShipping(shipping) {
  if (!shipping) return "";
  return [
    shipping.name,
    shipping.line1,
    shipping.line2,
    [shipping.postal_code, shipping.city].filter(Boolean).join(" "),
    shipping.state,
    shipping.country,
  ]
    .filter((x) => x && String(x).trim())
    .join(", ");
}

async function ordersCsv(db, filter, sort) {
  const { whereSql, params } = buildOrderWhere(filter);
  const orderSql = `SELECT o.* FROM orders o ${whereSql} ORDER BY ${sort.sql} ${sort.order}, o.id DESC LIMIT 50000`;
  const { results: orders } = await db.prepare(orderSql).bind(...params).all();
  const itemsSql = `SELECT oi.order_id, oi.name, oi.variant_label, oi.qty
                    FROM order_items oi JOIN orders o ON o.id = oi.order_id ${whereSql} ORDER BY oi.id`;
  const { results: items } = await db.prepare(itemsSql).bind(...params).all();
  const itemsBy = new Map();
  for (const i of items || []) {
    if (!itemsBy.has(i.order_id)) itemsBy.set(i.order_id, []);
    itemsBy.get(i.order_id).push(i);
  }
  const header = [
    "Order", "Created (UTC)", "Paid (UTC)", "Payment status", "Fulfilment", "Email", "Name", "Items",
    "Subtotal DKK", "Shipping DKK", "VAT included DKK", "Total DKK", "Paid DKK", "Refunded DKK",
    "Currency", "Ship to", "Note",
  ];
  const rows = (orders || []).map((o) => {
    const lines = (itemsBy.get(o.id) || [])
      .map((i) => `${i.name}${i.variant_label ? ` (${i.variant_label})` : ""} x${i.qty}`)
      .join("; ");
    let shipping = null;
    try {
      shipping = o.shipping_json ? JSON.parse(o.shipping_json) : null;
    } catch {}
    return [
      orderRef(o.id),
      o.created_at,
      o.paid_at || "",
      o.payment_status,
      o.fulfillment_status,
      o.email || "",
      o.name || "",
      lines,
      dkkNumber(o.subtotal_ore),
      dkkNumber(o.shipping_ore),
      o.tax_ore === null || o.tax_ore === undefined ? "" : dkkNumber(o.tax_ore),
      dkkNumber(o.total_ore),
      o.amount_paid_ore === null || o.amount_paid_ore === undefined ? "" : dkkNumber(o.amount_paid_ore),
      dkkNumber(o.amount_refunded_ore),
      o.currency || "DKK",
      formatShipping(shipping),
      o.note || "",
    ];
  });
  return csvResponse("natasja-orders.csv", header, rows);
}

async function handleOrderAction(db, id, action) {
  const order = await db.prepare("SELECT * FROM orders WHERE id = ?").bind(id).first();
  if (!order) return { error: "Order not found.", status: 404, code: "not_found" };
  const now = new Date().toISOString();

  if (action === "cancel_hold") {
    if (order.payment_status !== "pending") {
      return { error: "Only pending orders can be cancelled.", status: 409, code: "invalid_state" };
    }
    const res = await releaseOrder(db, order, "failed", {
      now,
      eventType: "released",
      detail: "Hold cancelled by admin",
    });
    if (!res.changed) return { error: "This hold has already ended.", status: 409, code: "invalid_state" };
  } else if (action === "mark_shipped") {
    if (order.payment_status !== "paid") {
      return { error: "Only paid orders can be marked as shipped.", status: 409, code: "invalid_state" };
    }
    if (order.fulfillment_status === "shipped") {
      return { error: "This order is already marked as shipped.", status: 409, code: "invalid_state" };
    }
    const res = await db.batch([
      db
        .prepare("UPDATE orders SET fulfillment_status = 'shipped', shipped_at = ? WHERE id = ? AND payment_status = 'paid' AND fulfillment_status = 'unfulfilled'")
        .bind(now, id),
      db
        .prepare(
          `INSERT INTO order_events (order_id, type, detail, created_at)
           SELECT ?, 'shipped', 'Marked as shipped by admin', ?
           WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND fulfillment_status = 'shipped' AND shipped_at = ?)`
        )
        .bind(id, now, id, now),
    ]);
    if (Number(res[0]?.meta?.changes || 0) === 0) {
      return { error: "This order could not be marked as shipped.", status: 409, code: "invalid_state" };
    }
  } else if (action === "restock") {
    if (order.payment_status !== "refunded") {
      return { error: "Return to stock is available after a full refund.", status: 409, code: "invalid_state" };
    }
    if (order.restocked_at) {
      return { error: "Stock for this order was already returned.", status: 409, code: "invalid_state" };
    }
    const res = await restockRefundedOrder(db, id, { now });
    if (!res.changed) return { error: "Stock for this order was already returned.", status: 409, code: "invalid_state" };
  } else {
    return { error: "Unknown order action.", status: 400, code: "invalid_action" };
  }

  return { data: await getOrderDetail(db, id) };
}

/* ============================================================
   Images
   ============================================================ */

function detectImage(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", type: "image/jpeg" };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { ext: "png", type: "image/png" };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { ext: "webp", type: "image/webp" };
  }
  return null;
}

async function handleImageUpload(request, env) {
  if (!env.MEDIA) return fail(503, "storage_not_configured", "Image storage is not set up.");
  let form;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "invalid_upload", "Send the photo as a file upload.");
  }
  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function") {
    return fail(400, "missing_file", "Choose a photo to upload.");
  }
  if (Number(file.size || 0) > 5 * 1024 * 1024) {
    return fail(413, "file_too_large", "The photo must be 5 MB or smaller.");
  }
  if (Number(file.size || 0) === 0) return fail(400, "empty_file", "That file is empty.");
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const kind = detectImage(bytes);
  if (!kind) return fail(400, "invalid_type", "Use a JPEG, PNG or WebP photo.");
  const random = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const key = `products/${random}.${kind.ext}`;
  try {
    await env.MEDIA.put(key, bytes, {
      httpMetadata: { contentType: kind.type, cacheControl: "public, max-age=31536000, immutable" },
    });
  } catch (err) {
    console.error("R2 put failed", err);
    return fail(500, "upload_failed", "Could not store the photo. Please try again.");
  }
  return json({ key, url: imageUrl(key) }, 201);
}

/* ============================================================
   Settings
   ============================================================ */

async function handleSettingsPut(request, env) {
  const parsed = await readJson(request);
  if (!parsed.ok || !parsed.data || typeof parsed.data !== "object") {
    return fail(400, "invalid_json", "Invalid settings data.");
  }
  const body = parsed.data;
  const current = await loadSettings(env.DB);
  const next = { ...current };
  const errors = [];

  if (body.shippingFlatOre !== undefined) {
    if (!isInt(body.shippingFlatOre, 0, MAX_PRICE_ORE)) errors.push("Shipping fee must be a whole number from 0 to 100 000 kr.");
    else next.shipping_flat_ore = body.shippingFlatOre;
  }
  if (body.freeShippingThresholdOre !== undefined) {
    if (!isInt(body.freeShippingThresholdOre, 0, MAX_PRICE_ORE)) errors.push("Free-shipping threshold must be a whole number from 0 to 100 000 kr.");
    else next.free_shipping_threshold_ore = body.freeShippingThresholdOre;
  }
  if (body.lowStockThreshold !== undefined) {
    if (!isInt(body.lowStockThreshold, 0, 100000)) errors.push("Low-stock threshold must be a whole number from 0 to 100000.");
    else next.low_stock_threshold = body.lowStockThreshold;
  }
  if (body.maxQtyPerItem !== undefined) {
    if (!isInt(body.maxQtyPerItem, 1, 100)) errors.push("Max quantity per item must be a whole number from 1 to 100.");
    else next.max_qty_per_item = body.maxQtyPerItem;
  }
  if (body.notifyEmail !== undefined) {
    const email = cleanString(body.notifyEmail, 254).toLowerCase();
    if (!isEmail(email)) errors.push("Enter a valid alert email address.");
    else next.notify_email = email;
  }
  if (body.shopOpen !== undefined) {
    if (typeof body.shopOpen !== "boolean") errors.push("Shop open must be true or false.");
    else next.shop_open = body.shopOpen;
  }
  if (Number(next.free_shipping_threshold_ore) < Number(next.shipping_flat_ore)) {
    errors.push("The free-shipping threshold must be at least the shipping fee.");
  }
  if (errors.length) return fail(400, "validation_error", errors[0], { errors });

  await writeSettings(env.DB, {
    shipping_flat_ore: Number(next.shipping_flat_ore),
    free_shipping_threshold_ore: Number(next.free_shipping_threshold_ore),
    low_stock_threshold: Number(next.low_stock_threshold),
    max_qty_per_item: Number(next.max_qty_per_item),
    notify_email: next.notify_email,
    shop_open: Boolean(next.shop_open),
  });
  return json(settingsResponse(env, next));
}

/* ============================================================
   Router
   ============================================================ */

export async function onRequest(context) {
  const { request, env, params } = context;
  const method = request.method.toUpperCase();
  const segs = getSegments(params);
  const path = segs.join("/");

  // ---- Public auth endpoints ----
  if (path === "auth/request-code") {
    if (method !== "POST") return fail(405, "method_not_allowed", "Method not allowed.", undefined);
    return handleRequestCode(request, env);
  }
  if (path === "auth/verify") {
    if (method !== "POST") return fail(405, "method_not_allowed", "Method not allowed.");
    return handleVerifyCode(request, env);
  }
  if (path === "auth/logout") {
    if (method !== "POST") return fail(405, "method_not_allowed", "Method not allowed.");
    return handleLogout(request);
  }

  // ---- Everything else needs an admin session ----
  const session = await getAdminSession(request, env);
  if (!session) return fail(401, "unauthorized", "Please sign in to continue.");
  if (!["GET", "HEAD"].includes(method) && !sameOrigin(request)) {
    return fail(403, "bad_origin", "This request is not allowed.");
  }

  try {
    const db = env.DB;
    const url = new URL(request.url);

    if (path === "me" && method === "GET") return handleMe(env, session);

    /* ---------- Products ---------- */
    if (path === "products" && method === "GET") {
      const settings = await loadSettings(db);
      const sort = parseSort(url, PRODUCT_SORTS, "sortOrder", "ASC");
      const { data, total } = await queryProducts(db, settings, parseFilter(url), sort, parseRange(url));
      const range = parseRange(url);
      return json(data, 200, {
        "X-Total-Count": String(total),
        "Content-Range": `products ${range.start}-${range.start + Math.max(0, data.length - 1)}/${total}`,
      });
    }
    if (path === "products" && method === "POST") {
      const parsed = await readJson(request);
      if (!parsed.ok) return fail(400, "invalid_json", "Invalid product data.");
      const payload = validateProductPayload(parsed.data);
      if (payload.error) return fail(400, "validation_error", payload.error);
      const res = await createProduct(db, payload);
      if (res.error) return fail(res.status || 400, res.code || "validation_error", res.error);
      return json(res.data, 201);
    }
    if (segs[0] === "products" && segs.length === 2) {
      const id = Number(segs[1]);
      if (!isInt(id, 1)) return fail(404, "not_found", "Product not found.");
      if (method === "GET") {
        const p = await loadProductFull(db, id);
        return p ? json(p) : fail(404, "not_found", "Product not found.");
      }
      if (method === "PUT") {
        const parsed = await readJson(request);
        if (!parsed.ok) return fail(400, "invalid_json", "Invalid product data.");
        const payload = validateProductPayload(parsed.data);
        if (payload.error) return fail(400, "validation_error", payload.error);
        const res = await updateProduct(db, id, payload);
        if (res.error) return fail(res.status || 400, res.code || "validation_error", res.error);
        return json(res.data);
      }
      if (method === "DELETE") {
        const product = await db.prepare("SELECT id FROM products WHERE id = ?").bind(id).first();
        if (!product) return fail(404, "not_found", "Product not found.");
        const count = await db.prepare("SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?").bind(id).first();
        if (Number(count?.c || 0) > 0) {
          await db.prepare("UPDATE products SET active = 0, updated_at = ? WHERE id = ?").bind(new Date().toISOString(), id).run();
          return json({ id, archived: true });
        }
        await db.batch([
          db.prepare("DELETE FROM product_variants WHERE product_id = ?").bind(id),
          db.prepare("DELETE FROM products WHERE id = ?").bind(id),
        ]);
        return json({ id, archived: false });
      }
    }

    /* ---------- Images ---------- */
    if (path === "images" && method === "POST") return handleImageUpload(request, env);

    /* ---------- Orders ---------- */
    if (path === "orders" && method === "GET") {
      const sort = parseSort(url, ORDER_SORTS, "createdAt", "DESC");
      const range = parseRange(url);
      const { data, total } = await queryOrders(db, { filter: parseFilter(url), sort, range });
      return json(data, 200, {
        "X-Total-Count": String(total),
        "Content-Range": `orders ${range.start}-${range.start + Math.max(0, data.length - 1)}/${total}`,
      });
    }
    if (segs[0] === "orders" && segs.length === 2) {
      const id = Number(segs[1]);
      if (!isInt(id, 1)) return fail(404, "not_found", "Order not found.");
      if (method === "GET") {
        const detail = await getOrderDetail(db, id);
        return detail ? json(detail) : fail(404, "not_found", "Order not found.");
      }
      if (method === "PUT") {
        const existing = await db.prepare("SELECT id FROM orders WHERE id = ?").bind(id).first();
        if (!existing) return fail(404, "not_found", "Order not found.");
        const parsed = await readJson(request);
        if (!parsed.ok) return fail(400, "invalid_json", "Invalid note data.");
        const note = cleanString(parsed.data?.note, 2000);
        await db.prepare("UPDATE orders SET note = ? WHERE id = ?").bind(note || null, id).run();
        return json(await getOrderDetail(db, id));
      }
    }
    if (segs[0] === "orders" && segs.length === 3 && segs[2] === "actions" && method === "POST") {
      const id = Number(segs[1]);
      if (!isInt(id, 1)) return fail(404, "not_found", "Order not found.");
      const parsed = await readJson(request);
      if (!parsed.ok) return fail(400, "invalid_json", "Invalid action data.");
      const res = await handleOrderAction(db, id, String(parsed.data?.action || ""));
      if (res.error) return fail(res.status || 400, res.code || "invalid_action", res.error);
      return json(res.data);
    }

    /* ---------- Analytics ---------- */
    if (path === "analytics" && method === "GET") {
      const settings = await loadSettings(db);
      const data = await getAnalytics(db, settings, url.searchParams.get("range"));
      return json(data);
    }

    /* ---------- Settings ---------- */
    if (path === "settings" && method === "GET") {
      return json(settingsResponse(env, await loadSettings(db)));
    }
    if (path === "settings" && method === "PUT") {
      return handleSettingsPut(request, env);
    }

    /* ---------- Exports ---------- */
    if (path === "export/products.csv" && method === "GET") {
      const settings = await loadSettings(db);
      const sort = parseSort(url, PRODUCT_SORTS, "sortOrder", "ASC");
      return await productsCsv(db, settings, parseFilter(url), sort);
    }
    if (path === "export/orders.csv" && method === "GET") {
      const sort = parseSort(url, ORDER_SORTS, "createdAt", "DESC");
      return await ordersCsv(db, parseFilter(url), sort);
    }

    return fail(404, "not_found", "Endpoint not found.");
  } catch (err) {
    console.error("Admin API error", method, path, err);
    return fail(500, "server_error", "Something went wrong. Please try again.");
  }
}
