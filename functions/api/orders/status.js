// GET /api/orders/status?session_id=... — limited data for the success page.

import { fail, json, methodNotAllowed, maskEmail, orderRef } from "../../_lib/http.js";
import { fulfilOrder, releaseOrder, sweepExpiredHolds } from "../../_lib/stock.js";
import { extractSessionInfo, getStripe, stripeConfigured } from "../../_lib/stripe.js";
import { sendOrderAlert } from "../../_lib/email.js";

async function present(db, order) {
  const { results: items } = await db
    .prepare("SELECT name, variant_label, qty, line_total_ore FROM order_items WHERE order_id = ? ORDER BY id")
    .bind(order.id)
    .all();
  let shipping = null;
  if (order.shipping_json) {
    try {
      shipping = JSON.parse(order.shipping_json);
    } catch {}
  }
  return {
    status: order.payment_status,
    ref: orderRef(order.id),
    email: maskEmail(order.email || ""),
    name: shipping?.name || order.name || "",
    city: shipping?.city || "",
    items: (items || []).map((i) => ({
      name: i.name,
      variantLabel: i.variant_label ?? null,
      qty: Number(i.qty),
      lineTotalOre: Number(i.line_total_ore),
    })),
    subtotalOre: Number(order.subtotal_ore),
    shippingOre: Number(order.shipping_ore),
    taxOre: order.tax_ore === null || order.tax_ore === undefined ? null : Number(order.tax_ore),
    totalOre: Number(order.total_ore),
    createdAt: order.created_at,
  };
}

export async function onRequestGet({ request, env }) {
  const db = env.DB;
  const url = new URL(request.url);
  const sessionId = (url.searchParams.get("session_id") || "").trim();
  if (!sessionId || sessionId.length > 300 || (!sessionId.startsWith("cs_") && !sessionId.startsWith("cs_test_") && !sessionId.startsWith("cs_live_"))) {
    return fail(400, "invalid_session", "Missing or invalid checkout session.");
  }

  let order = await db.prepare("SELECT * FROM orders WHERE stripe_session_id = ?").bind(sessionId).first();
  if (!order) return fail(404, "not_found", "We could not find that order.");

  if (order.payment_status === "pending") {
    if (stripeConfigured(env)) {
      try {
        const stripe = getStripe(env);
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        const info = extractSessionInfo(session, order);
        if (info.paid) {
          const result = await fulfilOrder(db, order, session, { eventId: null });
          if (result.changed) {
            try {
              await sendOrderAlert(env, db, order.id, env.SITE_URL || url.origin);
            } catch (err) {
              console.error("alert after reconcile failed", err);
            }
          }
          order = await db.prepare("SELECT * FROM orders WHERE id = ?").bind(order.id).first();
        } else if (session.status === "expired") {
          await releaseOrder(db, order, "expired", { detail: "Checkout session expired", eventType: "expired" });
          order = await db.prepare("SELECT * FROM orders WHERE id = ?").bind(order.id).first();
        }
      } catch (err) {
        console.error("status reconcile failed", err?.message || err);
      }
    }
    if (order.payment_status === "pending") {
      if (order.hold_expires_at && new Date(order.hold_expires_at).getTime() < Date.now()) {
        await sweepExpiredHolds(db);
        order = await db.prepare("SELECT * FROM orders WHERE id = ?").bind(order.id).first();
      }
    }
  }

  return json(await present(db, order));
}

export function onRequest() {
  return methodNotAllowed("GET");
}
