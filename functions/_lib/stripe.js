// Stripe helpers. Server-side only.

import Stripe from "stripe";

export const ALLOWED_COUNTRIES = [
  // EU 27
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE",
  "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  // UK, Norway, Iceland
  "GB", "NO", "IS",
];

export const TAX_CODE_PHYSICAL = "txcd_99999999";
export const TAX_CODE_BOOKS = "txcd_35010000";
export const TAX_CODE_SHIPPING = "txcd_92010001";

export function stripeMode(env) {
  const key = String(env.STRIPE_SECRET_KEY || "");
  if (key.startsWith("sk_live_")) return "live";
  if (key.startsWith("sk_test_")) return "test";
  return "unconfigured";
}

export function stripeConfigured(env) {
  return /^sk_(test|live)_/.test(String(env.STRIPE_SECRET_KEY || ""));
}

export function getStripe(env) {
  if (!stripeConfigured(env)) return null;
  const config = {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 0,
    timeout: 20000,
  };
  // Local integration tests only: never active in production (needs DEV_ACCESS_BYPASS=1).
  if (env.DEV_ACCESS_BYPASS === "1" && env.STRIPE_API_HOST) {
    config.host = env.STRIPE_API_HOST;
    config.port = env.STRIPE_API_PORT || 12111;
    config.protocol = env.STRIPE_API_PROTOCOL || "http";
  }
  return new Stripe(env.STRIPE_SECRET_KEY, config);
}

export async function verifyStripeSignature(env, rawBody, signature) {
  if (!env.STRIPE_WEBHOOK_SECRET) throw new Error("STRIPE_WEBHOOK_SECRET is not set");
  const stripe = new Stripe(env.STRIPE_SECRET_KEY && stripeConfigured(env) ? env.STRIPE_SECRET_KEY : "sk_test_webhook_only", {
    httpClient: Stripe.createFetchHttpClient(),
  });
  return stripe.webhooks.constructEventAsync(
    rawBody,
    signature,
    env.STRIPE_WEBHOOK_SECRET,
    undefined,
    Stripe.createSubtleCryptoProvider()
  );
}

/** Normalize the parts of a Checkout Session we store. Handles old and new API shapes. */
export function extractSessionInfo(session, order) {
  const s = session || {};
  const collected = s.collected_information || {};
  const shipping = collected.shipping_details || s.shipping_details || null;
  const customer = s.customer_details || {};
  const address = shipping?.address || customer.address || null;
  const name = shipping?.name || customer.name || order?.name || null;
  const email = customer.email || s.customer_email || order?.email || null;

  let shippingJson = null;
  if (address) {
    shippingJson = JSON.stringify({
      name: name || "",
      line1: address.line1 || "",
      line2: address.line2 || "",
      postal_code: address.postal_code || "",
      city: address.city || "",
      state: address.state || "",
      country: address.country || "",
    });
  } else if (order?.shipping_json) {
    shippingJson = order.shipping_json;
  }

  const pi = s.payment_intent;
  const paymentIntent = typeof pi === "string" ? pi : pi?.id || order?.stripe_payment_intent || null;
  const paid = s.payment_status === "paid" || s.payment_status === "no_payment_required";
  const amountPaid = typeof s.amount_total === "number" ? s.amount_total : order?.total_ore ?? 0;

  return {
    paymentIntent,
    email,
    name,
    shippingJson,
    taxOre: typeof s.total_details?.amount_tax === "number" ? s.total_details.amount_tax : order?.tax_ore ?? null,
    amountPaidOre: paid ? amountPaid : null,
    totalOre: typeof s.amount_total === "number" ? s.amount_total : order?.total_ore ?? 0,
    currency: String(s.currency || order?.currency || "DKK").toUpperCase(),
    paid,
    sessionStatus: s.status || null,
    expiresAt: typeof s.expires_at === "number" ? s.expires_at : null,
  };
}

export function taxCodeForProduct(product) {
  const category = String(product?.category || "").toLowerCase();
  const name = String(product?.name || "").toLowerCase();
  if (category.includes("book") || /\bbook\b/.test(name)) return TAX_CODE_BOOKS;
  return TAX_CODE_PHYSICAL;
}
