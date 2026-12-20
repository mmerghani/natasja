// POST /api/checkout — validate the bag, hold stock, create a Stripe Checkout Session.

import { fail, json, methodNotAllowed, readJson, isInt, orderRef, imageUrl } from "../_lib/http.js";
import { loadSettings } from "../_lib/settings.js";
import { sweepExpiredHolds, createHold, releaseOrder } from "../_lib/stock.js";
import {
  ALLOWED_COUNTRIES,
  TAX_CODE_SHIPPING,
  getStripe,
  stripeConfigured,
  taxCodeForProduct,
} from "../_lib/stripe.js";

const HOLD_SECONDS = 31 * 60; // Stripe requires at least 30 minutes; 31 avoids clock-skew errors.

async function verifyTurnstile(env, token) {
  const siteKey = env.TURNSTILE_SITE_KEY;
  const secretKey = env.TURNSTILE_SECRET_KEY;
  // Turnstile is only off when both keys are absent. A half-configured pair fails closed.
  if (!siteKey && !secretKey) return true;
  if (!siteKey || !secretKey) return false;
  // Cloudflare's documented test secret always passes (used on the test deployment).
  if (secretKey === "1x0000000000000000000000000000000AA") return true;
  if (typeof token !== "string" || !token || token.length > 4096) return false;
  try {
    const form = new FormData();
    form.append("secret", env.TURNSTILE_SECRET_KEY);
    form.append("response", token);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data && data.success);
  } catch (err) {
    console.error("Turnstile verify failed", err);
    return false;
  }
}

function normalizeItems(rawItems, maxQty) {
  if (!Array.isArray(rawItems) || rawItems.length < 1 || rawItems.length > 20) {
    return { error: "Your bag is empty or has too many different items." };
  }
  const merged = new Map();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") return { error: "One item in your bag is not valid." };
    const variantId = Number(raw.variantId);
    const qty = Number(raw.qty);
    if (!isInt(variantId, 1) || !isInt(qty, 1, maxQty)) {
      return { error: `Each item must have a quantity from 1 to ${maxQty}.` };
    }
    merged.set(variantId, (merged.get(variantId) || 0) + qty);
  }
  for (const [variantId, qty] of merged) {
    if (qty > maxQty) return { error: `You can order at most ${maxQty} of one item.`, variantId };
  }
  return { items: Array.from(merged, ([variantId, qty]) => ({ variantId, qty })) };
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const db = env.DB;
  const settings = await loadSettings(db);

  if (!settings.shop_open) {
    return fail(409, "shop_paused", "The shop is paused right now. Please come back soon.");
  }

  const parsed = await readJson(request);
  if (!parsed.ok || !parsed.data || typeof parsed.data !== "object") {
    return fail(400, "invalid_json", "We could not read your order. Please try again.");
  }

  const origin = new URL(request.url).origin;
  const reqOrigin = request.headers.get("Origin");
  if (reqOrigin) {
    try {
      if (new URL(reqOrigin).host !== new URL(request.url).host) {
        return fail(403, "bad_origin", "This request is not allowed.");
      }
    } catch {
      return fail(403, "bad_origin", "This request is not allowed.");
    }
  }

  const maxQty = Number(settings.max_qty_per_item) || 10;
  const normalized = normalizeItems(parsed.data.items, maxQty);
  if (normalized.error) return fail(400, "invalid_items", normalized.error);

  if (!stripeConfigured(env)) {
    return fail(503, "payments_not_configured", "Card payment is not set up yet. Please try again later.");
  }

  const turnstileOk = await verifyTurnstile(env, parsed.data.turnstileToken);
  if (!turnstileOk) {
    return fail(403, "turnstile_failed", "The security check did not pass. Please reload the page and try again.");
  }

  await sweepExpiredHolds(db);

  const ids = normalized.items.map((i) => i.variantId);
  const placeholders = ids.map(() => "?").join(",");
  const { results } = await db
    .prepare(
      `SELECT pv.id AS variant_id, pv.label AS variant_label, pv.sku, pv.stock, pv.active AS variant_active,
              p.id AS product_id, p.slug, p.name, p.description, p.category, p.price_ore, p.image_key, p.active AS product_active
       FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.id IN (${placeholders})`
    )
    .bind(...ids)
    .all();

  const byId = new Map((results || []).map((r) => [r.variant_id, r]));
  const limited = [];
  const items = [];

  for (const wanted of normalized.items) {
    const v = byId.get(wanted.variantId);
    if (!v || !v.product_active || !v.variant_active) {
      limited.push({ variantId: wanted.variantId, name: v?.name || "Item", variantLabel: v?.variant_label ?? null, requested: wanted.qty, available: 0 });
      continue;
    }
    const available = Number(v.stock || 0);
    if (wanted.qty > available) {
      limited.push({
        variantId: v.variant_id,
        name: v.name,
        variantLabel: v.variant_label ?? null,
        requested: wanted.qty,
        available,
      });
      continue;
    }
    items.push({
      variantId: v.variant_id,
      productId: v.product_id,
      name: v.name,
      variantLabel: v.variant_label ?? null,
      sku: v.sku || null,
      category: v.category || "",
      description: v.description || "",
      unitPriceOre: Number(v.price_ore),
      imageUrl: imageUrl(v.image_key),
      qty: wanted.qty,
      lineTotalOre: Number(v.price_ore) * wanted.qty,
    });
  }

  if (limited.length) {
    const names = limited
      .map((l) => `${l.name}${l.variantLabel ? ` (${l.variantLabel})` : ""}${l.available > 0 ? ` — only ${l.available} left` : " — sold out"}`)
      .join(", ");
    return fail(
      409,
      "stock_changed",
      `Some items in your bag are no longer available in that quantity: ${names}. Please review your bag.`,
      { limited }
    );
  }

  const subtotalOre = items.reduce((sum, i) => sum + i.lineTotalOre, 0);
  const shippingOre = subtotalOre >= Number(settings.free_shipping_threshold_ore) ? 0 : Number(settings.shipping_flat_ore);
  const totalOre = subtotalOre + shippingOre;

  const holdRef = "hold_" + crypto.randomUUID().replace(/-/g, "");
  const holdExpiresAt = new Date(Date.now() + HOLD_SECONDS * 1000).toISOString();
  const hold = await createHold(db, holdRef, items, { subtotalOre, shippingOre, totalOre }, holdExpiresAt);

  if (!hold.ok) {
    // Refresh availability for the limited lines.
    const refreshed = [];
    for (const f of hold.failed) {
      const row = await db.prepare("SELECT stock FROM product_variants WHERE id = ?").bind(f.variantId).first();
      refreshed.push({
        variantId: f.variantId,
        name: f.name,
        variantLabel: f.variantLabel,
        requested: f.qty,
        available: Number(row?.stock || 0),
      });
    }
    const names = refreshed
      .map((l) => `${l.name}${l.variantLabel ? ` (${l.variantLabel})` : ""}${l.available > 0 ? ` — only ${l.available} left` : " — sold out"}`)
      .join(", ");
    return fail(
      409,
      "stock_changed",
      `Some items in your bag just sold out: ${names}. Please review your bag.`,
      { limited: refreshed }
    );
  }

  const orderId = hold.orderId;
  const ref = orderRef(orderId);

  try {
    const stripe = getStripe(env);
    const expiresAt = Math.floor(Date.now() / 1000) + HOLD_SECONDS;
    const lineItems = items.map((item) => {
      let absImage = "";
      if (item.imageUrl) {
        absImage = item.imageUrl.startsWith("http") ? item.imageUrl : origin + item.imageUrl;
        if (absImage.length > 2048) absImage = "";
      }
      const title = (item.variantLabel ? `${item.name} — ${item.variantLabel}` : item.name).slice(0, 250);
      const productData = {
        name: title,
        tax_code: taxCodeForProduct(item),
      };
      if (item.description) productData.description = item.description.slice(0, 300);
      if (absImage) productData.images = [absImage];
      return {
        quantity: item.qty,
        price_data: {
          currency: "dkk",
          unit_amount: item.unitPriceOre,
          tax_behavior: "inclusive",
          product_data: productData,
        },
      };
    });

    const shippingLabel = shippingOre === 0 ? "Free shipping" : "Shipping";
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: lineItems,
      automatic_tax: { enabled: true },
      // Prices are set in DKK. Turn off Stripe Adaptive Pricing so customers are not shown SEK or other currencies.
      adaptive_pricing: { enabled: false },
      billing_address_collection: "required",
      shipping_address_collection: { allowed_countries: ALLOWED_COUNTRIES },
      shipping_options: [
        {
          shipping_rate_data: {
            type: "fixed_amount",
            display_name: shippingLabel,
            fixed_amount: { amount: shippingOre, currency: "dkk" },
            tax_behavior: "inclusive",
            tax_code: TAX_CODE_SHIPPING,
          },
        },
      ],
      success_url: `${origin}/order-success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/checkout?cancelled=1`,
      expires_at: expiresAt,
      metadata: { order_id: String(orderId), order_ref: ref },
      payment_intent_data: { metadata: { order_id: String(orderId), order_ref: ref } },
      client_reference_id: ref,
      locale: "auto",
    });

    if (!session || !session.url) throw new Error("Stripe did not return a Checkout URL");

    await db
      .prepare("UPDATE orders SET stripe_session_id = ?, hold_expires_at = ? WHERE id = ? AND stripe_session_id = ?")
      .bind(session.id, new Date((session.expires_at || expiresAt) * 1000).toISOString(), orderId, holdRef)
      .run();

    return json({ url: session.url });
  } catch (err) {
    console.error("Stripe Checkout create failed", err?.message || err);
    try {
      const order = await db.prepare("SELECT * FROM orders WHERE id = ?").bind(orderId).first();
      if (order) {
        await releaseOrder(db, order, "failed", {
          eventType: "released",
          detail: "Could not start the payment session",
        });
      }
    } catch (releaseErr) {
      console.error("Hold release after Stripe failure failed", releaseErr);
    }
    return fail(502, "checkout_failed", "We could not start the payment right now. Please try again in a moment.");
  }
}

export function onRequest() {
  return methodNotAllowed("POST");
}
