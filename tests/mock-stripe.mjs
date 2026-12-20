// Tiny local Stripe API mock for integration tests. Lives on 127.0.0.1:12111.
import http from "node:http";

const PORT = Number(process.env.MOCK_STRIPE_PORT || 12111);
const sessions = new Map();
let counter = 0;

function parseForm(body) {
  const out = {};
  const params = new URLSearchParams(body);
  for (const [k, v] of params) out[k] = v;
  return out;
}

function computeTotals(form) {
  let subtotal = 0;
  let maxIndex = -1;
  for (const key of Object.keys(form)) {
    const m = /^line_items\[(\d+)\]\[price_data\]\[unit_amount\]$/.exec(key);
    if (m) {
      const i = Number(m[1]);
      maxIndex = Math.max(maxIndex, i);
      const qty = Number(form[`line_items[${i}][quantity]`] || 1);
      subtotal += Number(form[key]) * qty;
    }
  }
  let shipping = 0;
  for (const key of Object.keys(form)) {
    const m = /^shipping_options\[(\d+)\]\[shipping_rate_data\]\[fixed_amount\]\[amount\]$/.exec(key);
    if (m) shipping += Number(form[key]);
  }
  return { subtotal, shipping, total: subtotal + shipping };
}

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");

  // Test controls
  if (req.method === "GET" && url.pathname === "/__session") {
    const id = url.searchParams.get("id");
    const s = sessions.get(id);
    if (!s) return json(res, 404, { error: "no session" });
    return json(res, 200, s);
  }
  if (req.method === "POST" && url.pathname.startsWith("/__")) {
    const body = raw ? JSON.parse(raw) : {};
    if (url.pathname === "/__reset") {
      sessions.clear();
      return json(res, 200, { ok: true });
    }
    if (url.pathname === "/__pay") {
      const s = sessions.get(body.id);
      if (!s) return json(res, 404, { error: "no session" });
      s.status = "complete";
      s.payment_status = "paid";
      s.payment_intent = body.payment_intent || `pi_mock_${s.id}`;
      s.customer_details = body.customer_details || { email: "test@example.com", name: "Test Buyer", address: { line1: "Street 1", postal_code: "1000", city: "Copenhagen", country: "DK" } };
      s.collected_information = body.collected_information || { shipping_details: { name: "Test Buyer", address: { line1: "Street 1", postal_code: "1000", city: "Copenhagen", country: "DK" } } };
      s.total_details = { amount_tax: body.tax ?? Math.round(s.amount_total * 0.25 / 1.25), amount_shipping: s._shipping || 0 };
      return json(res, 200, { ok: true, session: s });
    }
    if (url.pathname === "/__expire") {
      const s = sessions.get(body.id);
      if (!s) return json(res, 404, { error: "no session" });
      s.status = "expired";
      return json(res, 200, { ok: true, session: s });
    }
    if (url.pathname === "/__session") {
      const s = sessions.get(url.searchParams.get("id"));
      return json(res, s ? 200 : 404, s || { error: "no session" });
    }
    return json(res, 404, { error: "unknown control" });
  }

  if (req.url.startsWith("/pay/")) {
    res.writeHead(200, { "Content-Type": "text/plain" });
    return res.end("mock checkout page");
  }

  // Create Checkout Session
  if (req.method === "POST" && url.pathname === "/v1/checkout/sessions") {
    const form = parseForm(raw);
    const totals = computeTotals(form);
    counter += 1;
    const id = `cs_test_mock_${Date.now().toString(36)}${String(counter).padStart(3, "0")}`;
    const now = Math.floor(Date.now() / 1000);
    const session = {
      id,
      object: "checkout.session",
      mode: form.mode || "payment",
      status: "open",
      payment_status: "unpaid",
      currency: form["line_items[0][price_data][currency]"] || "dkk",
      amount_subtotal: totals.subtotal,
      amount_total: totals.total,
      expires_at: Number(form.expires_at) || now + 1860,
      url: `http://127.0.0.1:${PORT}/pay/${id}`,
      metadata: {
        order_id: form["metadata[order_id]"] || null,
        order_ref: form["metadata[order_ref]"] || null,
      },
      client_reference_id: form.client_reference_id || null,
      _form: form,
      _shipping: totals.shipping,
      _subtotal: totals.subtotal,
    };
    sessions.set(id, session);
    return json(res, 200, session);
  }

  // Retrieve Checkout Session
  const m = /^\/v1\/checkout\/sessions\/([^/]+)$/.exec(url.pathname);
  if (req.method === "GET" && m) {
    const s = sessions.get(decodeURIComponent(m[1]));
    if (!s) return json(res, 404, { error: { type: "invalid_request_error", message: "No such checkout session" } });
    return json(res, 200, s);
  }

  return json(res, 404, { error: { type: "invalid_request_error", message: `Unhandled mock route ${req.method} ${url.pathname}` } });
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`mock stripe listening on http://127.0.0.1:${PORT}`);
});
