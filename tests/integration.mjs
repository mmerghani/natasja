// End-to-end API checks against a local `wrangler pages dev` + tests/mock-stripe.mjs.
// Run: npm run test:integration  (with both local servers running; see README).
import assert from "node:assert/strict";
import Stripe from "stripe";
import { escapeCsv } from "../functions/_lib/http.js";

const BASE = process.env.BASE_URL || "http://127.0.0.1:8788";
const MOCK = process.env.MOCK_STRIPE_URL || "http://127.0.0.1:12111";
const WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET || "whsec_local_test_secret";
const OWNER_EMAIL = process.env.TEST_ADMIN_EMAIL || "nadirjrsaad@gmail.com";

let cookie = "";
let passed = 0;
const stamp = Date.now();

function ok(name) {
  passed += 1;
  console.log("  ok  " + name);
}

async function req(path, { method = "GET", body, headers = {}, auth = true, redirect = "follow" } = {}) {
  const h = { Accept: "application/json", ...headers };
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isForm) h["Content-Type"] = "application/json";
  if (auth && cookie) h.Cookie = cookie;
  if (method !== "GET" && !h.Origin) h.Origin = BASE;
  const res = await fetch(BASE + path, {
    method,
    headers: h,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    redirect,
  });
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) {
    const m = /ns_admin_session=[^;]+/.exec(setCookie);
    if (m) cookie = m[0];
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers, text };
}

async function mock(path, { method = "GET", body } = {}) {
  const res = await fetch(MOCK + path, {
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

async function postWebhook(event) {
  const payload = JSON.stringify(event);
  const sig = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
  const res = await fetch(BASE + "/api/stripe/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Stripe-Signature": sig },
    body: payload,
  });
  return { status: res.status, data: await res.json().catch(() => null) };
}

function updatePayload(p, overrides = {}) {
  return {
    name: p.name,
    slug: p.slug,
    description: p.description || "",
    category: p.category || "",
    badge: p.badge || "",
    priceOre: p.priceOre,
    compareAtPriceOre: p.compareAtPriceOre ?? null,
    imageKey: p.imageKey || null,
    active: p.active,
    sortOrder: p.sortOrder,
    variants: (p.variants || []).map((v) => ({
      id: v.id,
      label: v.label ?? null,
      sku: v.sku ?? null,
      stock: v.stock,
      baseStock: v.stock,
      sortOrder: v.sortOrder ?? 0,
      active: true,
    })),
    ...overrides,
  };
}

async function productBySlug(slug) {
  const pub = await req("/api/shop/products", { auth: false });
  return (pub.data.products || []).find((p) => p.slug === slug) || null;
}

async function run() {
  console.log("Integration checks against " + BASE);

  /* ---------- 1. Auth ---------- */
  let r = await req("/api/admin/me", { auth: false });
  assert.equal(r.status, 401);
  r = await req("/api/admin/auth/request-code", { method: "POST", auth: false, body: { email: "intruder@example.com" } });
  assert.equal(r.status, 403);
  ok("admin rejects missing session and unknown email");

  r = await req("/api/admin/auth/request-code", { method: "POST", auth: false, body: { email: OWNER_EMAIL } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(/^\d{6}$/.test(r.data.devCode || ""), "local dev should return devCode; configure DEV_ACCESS_BYPASS=1 and no RESEND_API_KEY");
  const code = r.data.devCode;

  r = await req("/api/admin/auth/verify", { method: "POST", auth: false, body: { email: OWNER_EMAIL, code: "000000" === code ? "111111" : "000000" } });
  assert.equal(r.status, 400);
  r = await req("/api/admin/auth/verify", { method: "POST", auth: false, body: { email: OWNER_EMAIL, code } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.ok(cookie.startsWith("ns_admin_session="), "session cookie set");
  r = await req("/api/admin/auth/verify", { method: "POST", auth: false, body: { email: OWNER_EMAIL, code } });
  assert.equal(r.status, 400, "code is single use");
  r = await req("/api/admin/me");
  assert.equal(r.status, 200);
  assert.equal(r.data.email, OWNER_EMAIL);
  assert.equal(r.data.currency, "DKK");
  ok("email code login, single-use code, session cookie, /me");

  r = await req("/api/admin/me", { auth: false, headers: { Cookie: "ns_admin_session=forged.token" } });
  assert.equal(r.status, 401);
  ok("forged cookie rejected");

  /* ---------- 2. Upload + product CRUD ---------- */
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nH0AAAAASUVORK5CYII=", "base64");
  let form = new FormData();
  form.append("file", new Blob([png], { type: "image/png" }), "pixel.png");
  r = await req("/api/admin/images", { method: "POST", body: form });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.match(r.data.key, /^products\/[a-z0-9]+\.png$/);
  assert.equal(r.data.url, "/media/" + r.data.key);
  const uploadKey = r.data.key;
  const media = await fetch(BASE + r.data.url);
  assert.equal(media.status, 200);
  assert.equal(media.headers.get("content-type"), "image/png");
  assert.match(media.headers.get("cache-control") || "", /immutable/);
  assert.deepEqual(Buffer.from(await media.arrayBuffer()), png);
  ok("image upload + /media file with immutable cache");

  form = new FormData();
  form.append("file", new Blob(["not an image"], { type: "text/plain" }), "bad.txt");
  r = await req("/api/admin/images", { method: "POST", body: form });
  assert.equal(r.status, 400);
  const missing = await fetch(BASE + "/media/products/nope.webp");
  assert.equal(missing.status, 404);
  ok("upload rejects non-images; missing media is 404");

  const slug = `test-mug-${stamp}`;
  const createPayload = {
    name: "Test Mug",
    slug,
    description: "A premium test mug.",
    category: "Mugs",
    badge: "New",
    priceOre: 14900,
    compareAtPriceOre: 19900,
    imageKey: null,
    active: true,
    sortOrder: 999,
    variants: [{ label: null, sku: "TEST-MUG", stock: 2, sortOrder: 0, active: true }],
  };
  // Use the valid uploaded key from the first upload.
  const firstUploadKey = uploadKey;
  createPayload.imageKey = firstUploadKey;

  r = await req("/api/admin/products", { method: "POST", body: { ...createPayload, priceOre: -1 } });
  assert.equal(r.status, 400);
  r = await req("/api/admin/products", { method: "POST", body: { ...createPayload, slug: "release-album" } });
  assert.equal(r.status, 409);
  assert.match(r.data.error.message, /slug/i);
  ok("product validation and slug conflict");

  r = await req("/api/admin/products", { method: "POST", body: createPayload });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  const productId = r.data.id;
  const variantId = r.data.variants[0].id;
  assert.equal(r.data.totalStock, 2);
  assert.equal(r.data.imageUrl, "/media/" + firstUploadKey);
  let pub = await productBySlug(slug);
  assert.ok(pub, "new product visible in public API");
  assert.equal(pub.priceOre, 14900);
  assert.equal(pub.category, "Mugs");
  assert.equal(pub.inStock, true);
  ok("create product with new category and photo; public API lists it");

  r = await req("/api/admin/products?filter=" + encodeURIComponent(JSON.stringify({ q: slug })));
  assert.equal(r.status, 200);
  assert.equal(r.data.length, 1);
  assert.equal(r.headers.get("x-total-count"), "1");
  r = await req("/api/admin/products?filter=" + encodeURIComponent(JSON.stringify({ category: "Mugs", stock: "low", active: "true" })));
  assert.ok(r.data.some((p) => p.id === productId));
  ok("admin list filters (q, category, stock=low, active)");

  const currentProduct = (await req(`/api/admin/products/${productId}`)).data;
  r = await req(`/api/admin/products/${productId}`, {
    method: "PUT",
    body: updatePayload(currentProduct, {
      priceOre: 13900,
      variants: [
        { label: "Small", sku: "T-S", stock: 1, sortOrder: 1, active: true },
        { label: "Large", sku: "T-L", stock: 4, sortOrder: 2, active: true },
      ],
    }),
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.variants.length, 2);
  assert.equal(r.data.totalStock, 5);
  r = await req(`/api/admin/products/${productId}`, {
    method: "PUT",
    body: updatePayload(r.data, {
      priceOre: 14900,
      variants: [{ label: null, sku: "TEST-MUG", stock: 2, sortOrder: 0, active: true }],
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.data.priceOre, 14900);
  assert.equal(r.data.variants.length, 1);
  assert.equal(r.data.variants[0].id, variantId, "single variant keeps its id");
  assert.equal(r.data.totalStock, 2);
  ok("update product: priced, switched to sizes and back, stock totals right");

  // A stale admin form must not overwrite stock sold while it was open.
  const stale = (await req(`/api/admin/products/${productId}`)).data;
  assert.equal(stale.variants[0].stock, 2);
  r = await req("/api/checkout", {
    method: "POST",
    auth: false,
    body: { items: [{ variantId, qty: 1 }], turnstileToken: "test-token" },
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const holdSid = r.data.url.split("/").pop();
  const holdSess = (await mock(`/__session?id=${holdSid}`)).data;
  assert.equal((await productBySlug(slug)).totalStock, 1);
  r = await req(`/api/admin/products/${productId}`, {
    method: "PUT",
    body: updatePayload(stale, { description: "Updated copy while a hold was open." }),
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.description, "Updated copy while a hold was open.");
  assert.equal(r.data.totalStock, 1, "unchanged stock must not restore the pre-sale count");
  r = await req(`/api/admin/products/${productId}`, {
    method: "PUT",
    body: updatePayload(stale, {
      variants: [{ ...stale.variants[0], stock: 4, baseStock: stale.variants[0].stock }],
    }),
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.totalStock, 3, "a stock edit adds the delta (+2) to live stock (1)");
  r = await req(`/api/admin/orders/${holdSess.metadata.order_id}/actions`, { method: "POST", body: { action: "cancel_hold" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await productBySlug(slug)).totalStock, 4, "cancelling the hold returns the reserved unit");
  const beforeReset = (await req(`/api/admin/products/${productId}`)).data;
  r = await req(`/api/admin/products/${productId}`, {
    method: "PUT",
    body: updatePayload(beforeReset, {
      variants: [{ ...beforeReset.variants[0], stock: 2, baseStock: beforeReset.variants[0].stock }],
    }),
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.totalStock, 2);
  ok("stale admin saves preserve concurrent stock sales; stock edits apply as deltas");

  /* ---------- 3. Storefront tracking ---------- */
  const ua = { "User-Agent": "Mozilla/5.0 IntegrationTest" };
  for (const key of ["shop", "shop"]) {
    r = await req("/api/track", { method: "POST", auth: false, body: { kind: "page", key }, headers: ua });
    assert.equal(r.status, 204);
  }
  for (let i = 0; i < 3; i++) {
    r = await req("/api/track", { method: "POST", auth: false, body: { kind: "product", key: slug }, headers: ua });
    assert.equal(r.status, 204);
  }
  r = await req("/api/track", { method: "POST", auth: false, body: { kind: "page", key: "evil" }, headers: ua });
  assert.equal(r.status, 400);
  r = await req("/api/track", { method: "POST", auth: false, body: { kind: "page", key: "home" }, headers: { "User-Agent": "Googlebot/2.1" } });
  assert.equal(r.status, 204);
  ok("tracking accepts page/product keys, rejects unknown key, ignores bots");

  /* ---------- 4. Checkout guards + paid flow ---------- */
  async function setStock(stock) {
    const cur = await req(`/api/admin/products/${productId}`);
    assert.equal(cur.status, 200);
    const v = cur.data.variants[0];
    const res = await req(`/api/admin/products/${productId}`, {
      method: "PUT",
      body: updatePayload(cur.data, { variants: [{ ...v, label: null, stock, baseStock: v.stock, active: true }] }),
    });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    assert.equal(res.data.totalStock, stock);
    return res.data;
  }
  async function checkout(qty, vid = variantId) {
    return req("/api/checkout", {
      method: "POST",
      auth: false,
      body: { items: [{ variantId: vid, qty }], turnstileToken: "test-token" },
    });
  }
  function paidSession(session, eventId, extra = {}) {
    return {
      id: "evt_" + stamp + "_" + eventId,
      object: "event",
      type: "checkout.session.completed",
      data: {
        object: {
          ...session,
          status: "complete",
          payment_status: "paid",
          payment_intent: extra.payment_intent || `pi_${stamp}_${eventId}`,
          amount_total: extra.amount_total ?? (2 * 14900 + 4900),
          total_details: { amount_tax: 6940, amount_shipping: 4900 },
          customer_details: { email: "buyer@example.com", name: "Test Buyer", address: { line1: "Street 1", postal_code: "1000", city: "Copenhagen", country: "DK" } },
          collected_information: { shipping_details: { name: "Test Buyer", address: { line1: "Street 1", postal_code: "1000", city: "Copenhagen", country: "DK" } } },
        },
      },
    };
  }
  function refundEvent(order, eventId, full = true) {
    const paid = order.amountPaidOre || order.totalOre;
    return {
      id: "evt_" + stamp + "_" + eventId,
      object: "event",
      type: "charge.refunded",
      data: {
        object: {
          id: "ch_" + stamp + "_" + eventId,
          object: "charge",
          payment_intent: order.stripePaymentIntent,
          amount: paid,
          amount_refunded: full ? paid : 1000,
          refunded: full,
          currency: "dkk",
        },
      },
    };
  }

  await setStock(2);
  r = await checkout(3);
  assert.equal(r.status, 409);
  assert.equal(r.data.error.code, "stock_changed");
  assert.equal(r.data.error.details.limited[0].available, 2);
  assert.equal((await productBySlug(slug)).totalStock, 2);
  ok("checkout refuses quantity above stock without holding anything");

  r = await checkout(2);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.url, /\/pay\/cs_test_mock_/);
  const paidSessionId = r.data.url.split("/").pop();
  pub = await productBySlug(slug);
  assert.equal(pub.totalStock, 0);
  assert.equal(pub.inStock, false);
  r = await checkout(1);
  assert.equal(r.status, 409);
  ok("checkout holds stock; second buyer is refused when stock is gone");

  const mockSession = (await mock(`/__session?id=${paidSessionId}`)).data;
  assert.equal(mockSession.amount_total, 2 * 14900 + 4900);
  assert.equal(mockSession._form["automatic_tax[enabled]"], "true");
  assert.equal(mockSession._form["adaptive_pricing[enabled]"], "false");
  assert.equal(mockSession._form["line_items[0][price_data][tax_behavior]"], "inclusive");
  assert.equal(mockSession._form["line_items[0][price_data][product_data][tax_code]"], "txcd_99999999");
  assert.equal(mockSession._form["billing_address_collection"], "required");
  assert.equal(mockSession._form["shipping_options[0][shipping_rate_data][tax_behavior]"], "inclusive");
  assert.equal(mockSession._form["shipping_options[0][shipping_rate_data][tax_code]"], "txcd_92010001");
  assert.equal(mockSession._form["shipping_address_collection[allowed_countries][0]"], "AT");
  assert.ok(Number(mockSession.metadata.order_id) > 0);
  assert.equal(mockSession.client_reference_id, "NS-" + (1000 + Number(mockSession.metadata.order_id)));
  ok("Stripe session: DKK, automatic tax, inclusive VAT, shipping tax, allowed countries");

  const payRes = await mock("/__pay", { method: "POST", body: { id: paidSessionId, customer_details: { email: "buyer@example.com", name: "Test Buyer", address: { line1: "Street 1", postal_code: "1000", city: "Copenhagen", country: "DK" } } } });
  assert.equal(payRes.status, 200);
  r = await req(`/api/orders/status?session_id=${paidSessionId}`, { auth: false });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, "paid");
  assert.equal(r.data.email, "b***@example.com");
  assert.equal(r.data.name, "Test Buyer");
  assert.equal(r.data.city, "Copenhagen");
  assert.equal(r.data.totalOre, 2 * 14900 + 4900);
  assert.equal(r.data.taxOre, 6940);
  assert.equal((await productBySlug(slug)).totalStock, 0);
  ok("success-page reconcile marks the order paid without waiting for a webhook");

  const orderRefStr = r.data.ref;
  r = await req("/api/admin/orders?filter=" + encodeURIComponent(JSON.stringify({ q: orderRefStr })));
  assert.equal(r.data.length, 1);
  const orderId = r.data[0].id;
  let detail = (await req(`/api/admin/orders/${orderId}`)).data;
  assert.equal(String(orderId), mockSession.metadata.order_id);
  assert.equal(detail.paymentStatus, "paid");
  assert.equal(detail.items.length, 1);
  assert.equal(detail.items[0].qty, 2);
  assert.equal(detail.shipping.city, "Copenhagen");
  assert.equal(detail.events.filter((e) => e.type === "paid").length, 1);
  ok("admin order detail has items, address, totals and one paid event");

  const completed = paidSession(mockSession, "completed");
  r = await postWebhook(completed);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await postWebhook(completed);
  assert.equal(r.status, 200);
  assert.equal(r.data.duplicate, true);
  detail = (await req(`/api/admin/orders/${orderId}`)).data;
  assert.equal(detail.paymentStatus, "paid");
  assert.equal(detail.events.filter((e) => e.type === "paid").length, 1);
  assert.equal((await productBySlug(slug)).totalStock, 0);
  ok("webhook completed is idempotent (replay changes nothing)");

  r = await req("/api/stripe/webhook", { method: "POST", auth: false, body: completed, headers: { "Stripe-Signature": "t=1,v1=bad" } });
  assert.equal(r.status, 400);
  ok("webhook rejects a bad signature");

  r = await req(`/api/admin/orders/${orderId}/actions`, { method: "POST", body: { action: "mark_shipped" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.fulfillmentStatus, "shipped");
  assert.ok(r.data.shippedAt);
  r = await req(`/api/admin/orders/${orderId}/actions`, { method: "POST", body: { action: "mark_shipped" } });
  assert.equal(r.status, 409);
  ok("mark shipped is guarded");

  const refund = refundEvent(detail, "refund_full");
  r = await postWebhook(refund);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await postWebhook(refund);
  assert.equal(r.data.duplicate, true);
  detail = (await req(`/api/admin/orders/${orderId}`)).data;
  assert.equal(detail.paymentStatus, "refunded");
  assert.equal(detail.amountRefundedOre, 2 * 14900 + 4900);
  assert.equal(detail.events.filter((e) => e.type === "refunded").length, 1);
  assert.equal((await productBySlug(slug)).totalStock, 0, "refund does not auto-restock");
  r = await req(`/api/admin/orders/${orderId}/actions`, { method: "POST", body: { action: "restock" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await productBySlug(slug)).totalStock, 2);
  r = await req(`/api/admin/orders/${orderId}/actions`, { method: "POST", body: { action: "restock" } });
  assert.equal(r.status, 409);
  ok("full refund marks refunded; return-to-stock adds quantity once");

  /* ---------- 5. Expired / failed / late payment ---------- */
  await setStock(2);
  r = await checkout(1);
  assert.equal(r.status, 200);
  let sid = r.data.url.split("/").pop();
  let sess = (await mock(`/__session?id=${sid}`)).data;
  const expiredEvent = { id: "evt_" + stamp + "_expired1", object: "event", type: "checkout.session.expired", data: { object: sess } };
  assert.equal((await productBySlug(slug)).totalStock, 1);
  r = await postWebhook(expiredEvent);
  assert.equal(r.status, 200);
  assert.equal((await productBySlug(slug)).totalStock, 2);
  r = await postWebhook(expiredEvent);
  assert.equal(r.data.duplicate, true);
  assert.equal((await productBySlug(slug)).totalStock, 2);
  detail = (await req(`/api/admin/orders/${sess.metadata.order_id}`)).data;
  assert.equal(detail.paymentStatus, "expired");
  ok("expired checkout releases stock once, even when replayed");

  r = await checkout(2);
  sid = r.data.url.split("/").pop();
  sess = (await mock(`/__session?id=${sid}`)).data;
  const failedEvent = { id: "evt_" + stamp + "_failed1", object: "event", type: "checkout.session.async_payment_failed", data: { object: sess } };
  r = await postWebhook(failedEvent);
  assert.equal(r.status, 200);
  assert.equal((await productBySlug(slug)).totalStock, 2);
  detail = (await req(`/api/admin/orders/${sess.metadata.order_id}`)).data;
  assert.equal(detail.paymentStatus, "failed");
  ok("failed async payment marks failed and releases stock");

  // Late payment with stock available: expire first, then paid webhook.
  r = await checkout(2);
  sid = r.data.url.split("/").pop();
  sess = (await mock(`/__session?id=${sid}`)).data;
  await postWebhook({ id: "evt_" + stamp + "_expired2", object: "event", type: "checkout.session.expired", data: { object: sess } });
  assert.equal((await productBySlug(slug)).totalStock, 2);
  const lateOk = paidSession(sess, "late_ok", { payment_intent: `pi_${stamp}_late_ok`, amount_total: 34700 });
  r = await postWebhook(lateOk);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  detail = (await req(`/api/admin/orders/${sess.metadata.order_id}`)).data;
  assert.equal(detail.paymentStatus, "paid");
  assert.equal(detail.needsAttention, false);
  assert.equal((await productBySlug(slug)).totalStock, 0);
  assert.ok(detail.events.some((e) => e.type === "paid" && /Late payment/.test(e.detail || "")));
  ok("late payment re-takes stock when available");

  await postWebhook(refundEvent(detail, "refund_late_ok"));
  detail = (await req(`/api/admin/orders/${detail.id}`)).data;
  assert.equal(detail.paymentStatus, "refunded");
  await req(`/api/admin/orders/${detail.id}/actions`, { method: "POST", body: { action: "restock" } });
  assert.equal((await productBySlug(slug)).totalStock, 2);

  // Late payment with stock conflict: expire, sell the stock elsewhere, then paid webhook.
  r = await checkout(1);
  sid = r.data.url.split("/").pop();
  sess = (await mock(`/__session?id=${sid}`)).data;
  await postWebhook({ id: "evt_" + stamp + "_expired3", object: "event", type: "checkout.session.expired", data: { object: sess } });
  await setStock(0);
  const lateBad = paidSession(sess, "late_bad", { payment_intent: `pi_${stamp}_late_bad`, amount_total: 19900 });
  r = await postWebhook(lateBad);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  detail = (await req(`/api/admin/orders/${sess.metadata.order_id}`)).data;
  assert.equal(detail.paymentStatus, "paid");
  assert.equal(detail.needsAttention, true);
  assert.ok(detail.events.some((e) => e.type === "late_payment_stock_conflict"));
  r = await req("/api/admin/analytics?range=30");
  assert.ok(r.data.needsAttention.some((o) => o.ref === detail.ref));
  ok("late payment without stock is paid, flagged for attention, and shown on analytics");

  await postWebhook(refundEvent(detail, "refund_late_bad"));
  await req(`/api/admin/orders/${detail.id}/actions`, { method: "POST", body: { action: "restock" } });

  // Cancel hold action
  await setStock(2);
  r = await checkout(1);
  sid = r.data.url.split("/").pop();
  sess = (await mock(`/__session?id=${sid}`)).data;
  r = await req(`/api/admin/orders/${sess.metadata.order_id}/actions`, { method: "POST", body: { action: "cancel_hold" } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.paymentStatus, "failed");
  assert.equal((await productBySlug(slug)).totalStock, 2);
  r = await req(`/api/admin/orders/${sess.metadata.order_id}/actions`, { method: "POST", body: { action: "cancel_hold" } });
  assert.equal(r.status, 409);
  ok("admin cancel hold releases stock and is guarded");

  /* ---------- 6. Analytics + settings + exports ---------- */
  await setStock(2);
  // One paid order that stays paid. Fully refunded orders must count as zero in top products.
  r = await checkout(1);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const keptSid = r.data.url.split("/").pop();
  await mock("/__pay", {
    method: "POST",
    body: { id: keptSid, customer_details: { email: "buyer@example.com", name: "Test Buyer", address: { line1: "Street 1", postal_code: "1000", city: "Copenhagen", country: "DK" } } },
  });
  const keptSess = (await mock(`/__session?id=${keptSid}`)).data;
  r = await postWebhook(paidSession(keptSess, "kept_paid", { payment_intent: `pi_${stamp}_kept_paid`, amount_total: 14900 + 4900 }));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  detail = (await req(`/api/admin/orders/${keptSess.metadata.order_id}`)).data;
  assert.equal(detail.paymentStatus, "paid");
  await setStock(2);
  r = await req("/api/admin/analytics?range=7");
  assert.equal(r.status, 200);
  assert.equal(r.data.series.length, 7);
  assert.equal(r.data.kpis.today.paidOrders >= 1, true);
  const top = r.data.topProducts.find((p) => p.productId === productId);
  assert.ok(top, "test product in top products");
  assert.equal(top.units, 1, "only the paid, unrefunded unit counts");
  assert.equal(top.revenueOre, 14900, "fully refunded orders add no product revenue");
  assert.equal(top.views >= 3, true);
  assert.ok(r.data.topPages.some((p) => p.key === "shop" && p.views >= 2));
  assert.ok(r.data.conversionRate > 0);
  assert.ok(r.data.lowStock.some((v) => v.variantId === variantId && v.stock === 2));
  assert.ok(r.data.recentOrders.length > 0 && r.data.recentOrders.length <= 5);
  assert.ok(r.data.recentOrders.every((o) => /^NS-\d+$/.test(o.ref || "")));
  assert.ok(Array.isArray(r.data.needsAttention));
  ok("analytics: KPIs, 7-day series, top products/pages, conversion, low stock, recent orders");

  r = await req("/api/admin/analytics?range=90");
  assert.equal(r.status, 200);
  assert.equal(r.data.series.length, 90);
  r = await req("/api/admin/analytics?range=30");
  assert.equal(r.data.series.length, 30);
  ok("analytics ranges 30 and 90 days");

  r = await req("/api/admin/settings");
  assert.equal(r.status, 200);
  assert.equal(r.data.shippingFlatOre, 4900);
  assert.equal(r.data.freeShippingThresholdOre, 60000);
  assert.equal(r.data.mode, "test");
  assert.equal(r.data.currency, "DKK");
  r = await req("/api/admin/settings", { method: "PUT", body: { shippingFlatOre: 3900, freeShippingThresholdOre: 3000 } });
  assert.equal(r.status, 400);
  r = await req("/api/admin/settings", { method: "PUT", body: { shippingFlatOre: 3900, freeShippingThresholdOre: 50000, lowStockThreshold: 5, maxQtyPerItem: 7 } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.shippingFlatOre, 3900);
  assert.equal(r.data.maxQtyPerItem, 7);
  let cfg = await req("/api/shop/config", { auth: false });
  assert.equal(cfg.data.shippingFlatOre, 3900);
  assert.equal(cfg.data.freeShippingThresholdOre, 50000);
  assert.equal(cfg.data.maxQtyPerItem, 7);
  ok("settings validation and public config update");

  r = await req("/api/admin/settings", { method: "PUT", body: { shopOpen: false } });
  assert.equal(r.status, 200);
  cfg = await req("/api/shop/config", { auth: false });
  assert.equal(cfg.data.shopOpen, false);
  r = await checkout(1);
  assert.equal(r.status, 409);
  assert.equal(r.data.error.code, "shop_paused");
  await req("/api/admin/settings", { method: "PUT", body: { shopOpen: true } });
  ok("shop pause switch blocks checkout");

  r = await req("/api/admin/settings", { method: "PUT", body: { shippingFlatOre: 4900, freeShippingThresholdOre: 60000, lowStockThreshold: 3, maxQtyPerItem: 10 } });
  assert.equal(r.status, 200);
  ok("settings restored");

  // Formulas in admin notes or customer text must not run in a spreadsheet.
  assert.equal(escapeCsv("=HYPERLINK(\"http://evil\")"), "\"'=HYPERLINK(\"\"http://evil\"\")\"");
  assert.equal(escapeCsv("+1+1"), "'+1+1");
  assert.equal(escapeCsv("-2+3"), "'-2+3");
  assert.equal(escapeCsv("@SUM(A1:A2)"), "'@SUM(A1:A2)");
  assert.equal(escapeCsv("\t=1+1"), "'\t=1+1");
  r = await req(`/api/admin/orders/${orderId}`, { method: "PUT", body: { note: '=HYPERLINK("http://evil.example")' } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  let csvRes = await fetch(BASE + "/api/admin/export/orders.csv", { headers: { Cookie: cookie } });
  let csvBuf = Buffer.from(await csvRes.arrayBuffer());
  let csvText = csvBuf.toString("utf8");
  assert.equal(csvRes.status, 200);
  assert.deepEqual([...csvBuf.subarray(0, 3)], [0xef, 0xbb, 0xbf], "orders CSV has UTF-8 BOM");
  assert.match(csvRes.headers.get("content-type") || "", /text\/csv/);
  assert.match(csvText, /Order;Created \(UTC\)/);
  assert.match(csvText, new RegExp(orderRefStr));
  assert.ok(csvText.includes("'=HYPERLINK(\"\"http://evil.example\"\")"), "formula note is neutralized in orders CSV");
  assert.ok(!csvText.includes(";=HYPERLINK"), "no raw formula cell in orders CSV");
  csvRes = await fetch(BASE + "/api/admin/export/products.csv", { headers: { Cookie: cookie } });
  csvBuf = Buffer.from(await csvRes.arrayBuffer());
  csvText = csvBuf.toString("utf8");
  assert.equal(csvRes.status, 200);
  assert.deepEqual([...csvBuf.subarray(0, 3)], [0xef, 0xbb, 0xbf], "products CSV has UTF-8 BOM");
  assert.match(csvText, /ID;Slug;Name/);
  assert.match(csvText, new RegExp(slug));
  ok("CSV exports have BOM, semicolon separator and expected rows");

  /* ---------- 7. Archive + logout ---------- */
  r = await req("/api/admin/products/" + productId, { method: "DELETE" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.archived, true, "product with orders is archived, not deleted");
  assert.equal(await productBySlug(slug), null);
  r = await req(`/api/admin/products/${productId}`);
  assert.equal(r.data.active, false);
  ok("deleting a product with orders archives it and hides it from the shop");

  r = await req("/api/admin/auth/logout", { method: "POST" });
  assert.equal(r.status, 204);
  ok("logout");

  console.log(`\nAll ${passed} integration checks passed.`);
}

try {
  await run();
} finally {
  // Best-effort cleanup: restore settings and archive the test product.
  if (cookie) {
    try {
      await req("/api/admin/settings", {
        method: "PUT",
        body: { shippingFlatOre: 4900, freeShippingThresholdOre: 60000, lowStockThreshold: 3, maxQtyPerItem: 10, shopOpen: true },
      });
    } catch {}
  }
}
