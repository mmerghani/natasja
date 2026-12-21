// POST /api/track — cookie-free daily counters. No IPs, no cookies, no personal data.

import { dayKey, fail, methodNotAllowed, readJson } from "../_lib/http.js";

const PAGE_KEYS = new Set([
  "home", "news", "music", "shop", "gallery", "bio", "contact",
  "foundation", "shows", "checkout", "product", "success", "privacy",
]);

const BOT_RE = /bot|crawler|spider|crawlat|bingpreview|facebookexternalhit|slurp|headless|curl|wget|python-requests|monitor|uptime/i;

export async function onRequestPost({ request, env }) {
  const ua = request.headers.get("User-Agent") || "";
  if (!ua || BOT_RE.test(ua)) return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

  const parsed = await readJson(request);
  if (!parsed.ok || !parsed.data) return fail(400, "invalid_json", "Invalid tracking payload.");
  const kind = String(parsed.data.kind || "");
  const key = String(parsed.data.key || "");

  if (kind === "page") {
    if (!PAGE_KEYS.has(key)) return fail(400, "invalid_key", "Unknown page key.");
  } else if (kind === "product") {
    if (!/^[a-z0-9][a-z0-9-]{0,119}$/.test(key)) return fail(400, "invalid_key", "Unknown product key.");
    const product = await env.DB.prepare("SELECT id FROM products WHERE slug = ? AND active = 1").bind(key).first();
    if (!product) return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } else {
    return fail(400, "invalid_kind", "Unknown tracking kind.");
  }

  const day = dayKey();
  try {
    await env.DB
      .prepare(
        `INSERT INTO stats_daily (day, kind, key, count) VALUES (?, ?, ?, 1)
         ON CONFLICT(day, kind, key) DO UPDATE SET count = count + 1`
      )
      .bind(day, kind, key)
      .run();
  } catch (err) {
    console.error("track failed", err);
  }
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

export function onRequest() {
  return methodNotAllowed("POST");
}
