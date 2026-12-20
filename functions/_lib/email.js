// Resend email helpers (server-side only). Never import this from browser code.

import { moneyText, orderRef } from "./http.js";

const DEFAULT_FROM = "Natasja Shop <onboarding@resend.dev>";

export function resendConfigured(env) {
  return Boolean(env.RESEND_API_KEY);
}

export async function sendResendEmail(env, { to, subject, text }) {
  if (!env.RESEND_API_KEY) return { ok: false, error: "RESEND_API_KEY is not set" };
  const from = env.RESEND_FROM || DEFAULT_FROM;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, text }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      let body = "";
      try {
        body = await res.text();
      } catch {}
      return { ok: false, error: `Resend ${res.status}: ${body.slice(0, 300)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || "Resend request failed" };
  }
}

export async function sendLoginCode(env, email, code) {
  const minutes = 10;
  const text =
    `Your Natasja admin sign-in code is:\n\n` +
    `    ${code}\n\n` +
    `It expires in ${minutes} minutes. If you did not ask for this code, you can ignore this email.\n`;
  return sendResendEmail(env, {
    to: email,
    subject: `Your Natasja admin code: ${code}`,
    text,
  });
}

export async function sendOrderAlert(env, db, orderId, origin) {
  try {
    const order = await db.prepare("SELECT * FROM orders WHERE id = ?").bind(orderId).first();
    if (!order) return { ok: false, error: "order not found" };
    const { results: items } = await db
      .prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY id")
      .bind(orderId)
      .all();
    const { results: settingRows } = await db
      .prepare("SELECT key, value FROM settings WHERE key = 'notify_email'")
      .all();
    let notifyEmail = env.NOTIFY_EMAIL || "nadirjrsaad@gmail.com";
    if (settingRows && settingRows[0]) {
      try {
        const parsed = JSON.parse(settingRows[0].value);
        if (typeof parsed === "string" && parsed.includes("@")) notifyEmail = parsed;
      } catch {}
    }

    const label = order.currency === "DKK" ? "kr" : order.currency;
    const ref = orderRef(order.id);
    const itemCount = items.reduce((s, i) => s + Number(i.qty || 0), 0);
    const lines = items.map((i) => {
      const name = i.variant_label ? `${i.name} (${i.variant_label})` : i.name;
      return `• ${name} × ${i.qty} — ${moneyText(i.line_total_ore, label)}`;
    });

    let shipping = null;
    if (order.shipping_json) {
      try {
        shipping = JSON.parse(order.shipping_json);
      } catch {}
    }
    const address = shipping
      ? [
          shipping.name,
          shipping.line1,
          shipping.line2,
          [shipping.postal_code, shipping.city].filter(Boolean).join(" "),
          shipping.state,
          shipping.country,
        ]
          .filter(Boolean)
          .join("\n")
      : "See Stripe Dashboard";

    const baseUrl = (env.SITE_URL || origin || "").replace(/\/$/, "");
    const attention = order.needs_attention
      ? "\nATTENTION: stock was not available for this late payment. Refund or source the item by hand.\n"
      : "";

    const subject = `New order ${ref} — ${itemCount} ${itemCount === 1 ? "item" : "items"}, ${moneyText(order.total_ore, label)}`;
    const text =
      `New paid order ${ref}\n` +
      attention +
      `\nITEMS\n${lines.join("\n")}\n\n` +
      `Subtotal: ${moneyText(order.subtotal_ore, label)}\n` +
      `Shipping: ${moneyText(order.shipping_ore, label)}\n` +
      `VAT included: ${order.tax_ore !== null && order.tax_ore !== undefined ? moneyText(order.tax_ore, label) : "—"}\n` +
      `Total: ${moneyText(order.total_ore, label)}\n\n` +
      `CUSTOMER\n${order.name || "—"}\n${order.email || "—"}\n\n` +
      `SHIP TO\n${address}\n\n` +
      `Open the admin: ${baseUrl}/admin/orders\n`;

    const result = await sendResendEmail(env, { to: notifyEmail, subject, text });
    if (!result.ok) {
      try {
        await db
          .prepare("INSERT INTO order_events (order_id, type, detail, created_at) VALUES (?, 'alert_failed', ?, ?)")
          .bind(orderId, String(result.error).slice(0, 300), new Date().toISOString())
          .run();
      } catch {}
    }
    return result;
  } catch (err) {
    try {
      await db
        .prepare("INSERT INTO order_events (order_id, type, detail, created_at) VALUES (?, 'alert_failed', ?, ?)")
        .bind(orderId, String(err?.message || err).slice(0, 300), new Date().toISOString())
        .run();
    } catch {}
    return { ok: false, error: err?.message || "alert failed" };
  }
}
