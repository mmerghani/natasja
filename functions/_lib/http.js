// Shared HTTP, money, time and validation helpers for Pages Functions.

export function json(data, status = 200, headers = {}) {
  const h = new Headers(headers);
  if (!h.has("Content-Type")) h.set("Content-Type", "application/json; charset=utf-8");
  if (!h.has("Cache-Control")) h.set("Cache-Control", "no-store");
  if (!h.has("X-Content-Type-Options")) h.set("X-Content-Type-Options", "nosniff");
  return new Response(JSON.stringify(data), { status, headers: h });
}

export function fail(status, code, message, details) {
  const error = { message, code };
  if (details !== undefined) error.details = details;
  return json({ error }, status);
}

export async function readJson(request) {
  try {
    const text = await request.text();
    if (!text) return { ok: true, data: {} };
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, data: null };
  }
}

export function methodNotAllowed(allow = "GET") {
  return json(
    { error: { message: "Method not allowed.", code: "method_not_allowed" } },
    405,
    { Allow: allow }
  );
}

export function nowIso() {
  return new Date().toISOString();
}

export function moneyText(ore, label = "kr") {
  const n = Number(ore) || 0;
  const negative = n < 0;
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${negative ? "-" : ""}${grouped},${cents} ${label}`;
}

export function dkkNumber(ore) {
  return (Number(ore || 0) / 100).toFixed(2).replace(".", ",");
}

export function isInt(n, min = -Infinity, max = Infinity) {
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
}

export function cleanString(value, max = 500) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\u0000/g, "").trim().slice(0, max);
}

export function imageUrl(imageKey) {
  if (!imageKey) return "";
  const key = String(imageKey);
  if (key.startsWith("/") || key.startsWith("https://")) return key;
  return "/media/" + key;
}

export function orderRef(id) {
  return "NS-" + (1000 + Number(id));
}

export function orderIdFromRef(ref) {
  const m = /^NS-(\d+)$/i.exec(String(ref || "").trim());
  if (!m) return null;
  const id = Number(m[1]) - 1000;
  return id > 0 ? id : null;
}

/* ---------- Europe/Copenhagen dates ---------- */

export const SHOP_TZ = "Europe/Copenhagen";

export function dayKey(date = new Date(), tz = SHOP_TZ) {
  const d = date instanceof Date ? date : new Date(date);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function addDays(day, n) {
  const d = new Date(day + "T00:00:00.000Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function tzOffsetMs(date, tz) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t)?.value || 0);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - date.getTime();
}

// UTC Date for 00:00 on a YYYY-MM-DD day in Europe/Copenhagen (handles CET/CEST).
export function dayStartUtc(day, tz = SHOP_TZ) {
  const guess = new Date(day + "T00:00:00.000Z");
  const first = new Date(guess.getTime() - tzOffsetMs(guess, tz));
  // Re-evaluate at the candidate time to settle DST boundaries.
  const second = new Date(guess.getTime() - tzOffsetMs(first, tz));
  return second;
}

export function isEmail(value) {
  return typeof value === "string" && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function escapeCsv(value) {
  let s = value === null || value === undefined ? "" : String(value);
  // Stop spreadsheets from treating customer-supplied text as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[";\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function csvResponse(filename, header, rows) {
  const lines = [header, ...rows].map((cols) => cols.map(escapeCsv).join(";")).join("\r\n");
  return new Response("\uFEFF" + lines + "\r\n", {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function maskEmail(email) {
  if (!email || !email.includes("@")) return "";
  const [local, domain] = email.split("@");
  const first = local.slice(0, 1);
  return `${first}${local.length > 1 ? "***" : ""}@${domain}`;
}
