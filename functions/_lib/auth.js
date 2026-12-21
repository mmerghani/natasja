// Admin authentication: Resend email one-time codes + HMAC-signed session cookie.
// Runs on Cloudflare Workers/Pages Functions Web Crypto. No secrets reach the browser.

const COOKIE_NAME = "ns_admin_session";
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const MAX_CODES_PER_WINDOW = 5;
const CODE_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

const enc = new TextEncoder();

function b64urlEncode(bytes) {
  let bin = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64urlDecode(str) {
  const pad = str.length % 4 ? "=".repeat(4 - (str.length % 4)) : "";
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmac(secret, data) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(String(secret)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return new Uint8Array(sig);
}

function constantTimeEqual(a, b) {
  const x = enc.encode(String(a));
  const y = enc.encode(String(b));
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function allowedEmails(env) {
  const raw = env.ADMIN_EMAILS || "nadirjrsaad@gmail.com";
  return raw
    .split(",")
    .map((s) => normalizeEmail(s))
    .filter(Boolean);
}

export function sessionSecret(env) {
  return env.ADMIN_SESSION_SECRET || "";
}

export function generateLoginCode() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(buf[0] % 1000000).padStart(6, "0");
}

export async function hashCode(env, email, code) {
  const secret = sessionSecret(env);
  const digest = await hmac(secret, `login-code:${normalizeEmail(email)}:${String(code).trim()}`);
  return Array.from(digest)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function requestLoginCode(env, db, rawEmail) {
  const email = normalizeEmail(rawEmail);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, code: "invalid_email", message: "Enter a valid email address." };
  }
  if (!allowedEmails(env).includes(email)) {
    return { ok: false, status: 403, code: "not_allowed", message: "This email is not allowed to sign in." };
  }
  const now = Date.now();
  const nowDate = new Date(now);
  const windowCutoff = new Date(now - CODE_WINDOW_MS).toISOString();

  const recent = await db
    .prepare("SELECT COUNT(*) AS c, MAX(created_at) AS last FROM admin_login_codes WHERE email = ? AND created_at > ?")
    .bind(email, windowCutoff)
    .first();
  if (recent && Number(recent.c) >= MAX_CODES_PER_WINDOW && env.DEV_ACCESS_BYPASS !== "1") {
    return { ok: false, status: 429, code: "rate_limited", message: "Too many codes requested. Try again in 15 minutes." };
  }
  if (recent && recent.last && env.DEV_ACCESS_BYPASS !== "1") {
    const elapsed = now - new Date(recent.last).getTime();
    if (elapsed >= 0 && elapsed < RESEND_COOLDOWN_MS) {
      const wait = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
      return { ok: false, status: 429, code: "rate_limited", message: `Wait ${wait} seconds before asking for a new code.`, details: { retryAfter: wait } };
    }
  }

  const hasSecret = Boolean(sessionSecret(env));
  if (!hasSecret) {
    return { ok: false, status: 503, code: "auth_not_configured", message: "Admin login is not configured. Set ADMIN_SESSION_SECRET first." };
  }

  const code = generateLoginCode();
  const codeHash = await hashCode(env, email, code);
  const createdAt = nowDate.toISOString();
  const expiresAt = new Date(now + CODE_TTL_MS).toISOString();
  const inserted = await db
    .prepare("INSERT INTO admin_login_codes (email, code_hash, expires_at, attempts, used, created_at) VALUES (?, ?, ?, 0, 0, ?) RETURNING id")
    .bind(email, codeHash, expiresAt, createdAt)
    .first();

  // Housekeeping: remove codes older than one day.
  try {
    await db
      .prepare("DELETE FROM admin_login_codes WHERE created_at < ?")
      .bind(new Date(now - 24 * 60 * 60 * 1000).toISOString())
      .run();
  } catch {}

  if (env.RESEND_API_KEY) {
    const { sendLoginCode } = await import("./email.js");
    const sent = await sendLoginCode(env, email, code);
    if (!sent.ok) {
      try {
        await db.prepare("DELETE FROM admin_login_codes WHERE id = ?").bind(inserted?.id).run();
      } catch {}
      return {
        ok: false,
        status: 502,
        code: "email_failed",
        message: "Could not send the sign-in email to this address yet. The shop owner must finish the email sender setup in Resend, then try again.",
      };
    }
    return { ok: true, status: 200, data: { ok: true, message: "We sent a 6-digit code to your email." } };
  }

  if (env.DEV_ACCESS_BYPASS === "1") {
    return {
      ok: true,
      status: 200,
      data: { ok: true, message: "Local test mode: use the code below.", devCode: code },
    };
  }

  try {
    await db.prepare("DELETE FROM admin_login_codes WHERE id = ?").bind(inserted?.id).run();
  } catch {}
  return {
    ok: false,
    status: 503,
    code: "email_not_configured",
    message: "Email sign-in is not configured yet. Add RESEND_API_KEY in Cloudflare.",
  };
}

export async function verifyLoginCode(env, db, rawEmail, rawCode) {
  const email = normalizeEmail(rawEmail);
  const code = String(rawCode || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^\d{6}$/.test(code)) {
    return { ok: false, status: 400, code: "invalid_code", message: "That code is invalid or has expired. Ask for a new code." };
  }
  if (!allowedEmails(env).includes(email)) {
    return { ok: false, status: 403, code: "not_allowed", message: "This email is not allowed to sign in." };
  }
  if (!sessionSecret(env)) {
    return { ok: false, status: 503, code: "auth_not_configured", message: "Admin login is not configured." };
  }
  const nowIso = new Date().toISOString();
  const row = await db
    .prepare("SELECT * FROM admin_login_codes WHERE email = ? AND used = 0 AND expires_at > ? ORDER BY id DESC LIMIT 1")
    .bind(email, nowIso)
    .first();
  if (!row) {
    return { ok: false, status: 400, code: "invalid_code", message: "That code is invalid or has expired. Ask for a new code." };
  }
  if (Number(row.attempts) >= MAX_ATTEMPTS) {
    await db.prepare("UPDATE admin_login_codes SET used = 1 WHERE id = ?").bind(row.id).run();
    return { ok: false, status: 429, code: "too_many_attempts", message: "Too many tries. Ask for a new code." };
  }
  const expected = await hashCode(env, email, code);
  if (!constantTimeEqual(expected, row.code_hash)) {
    await db.prepare("UPDATE admin_login_codes SET attempts = attempts + 1 WHERE id = ?").bind(row.id).run();
    return { ok: false, status: 400, code: "invalid_code", message: "That code is not correct. Check the email and try again." };
  }
  await db.batch([
    db.prepare("UPDATE admin_login_codes SET used = 1 WHERE id = ?").bind(row.id),
    db.prepare("UPDATE admin_login_codes SET used = 1 WHERE email = ? AND used = 0").bind(email),
  ]);
  const cookie = await createSessionCookie(env, email);
  return { ok: true, status: 200, email, cookie };
}

export async function createSessionCookie(env, email, secure = true) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = b64urlEncode(enc.encode(JSON.stringify({ email, exp })));
  const sig = b64urlEncode(await hmac(sessionSecret(env), `session:${payload}`));
  const token = `${payload}.${sig}`;
  return `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${secure ? "; Secure" : ""}`;
}

export function clearSessionCookie(secure = true) {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}

function parseCookies(request) {
  const header = request.headers.get("Cookie") || "";
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  return out;
}

export async function getAdminSession(request, env) {
  if (!sessionSecret(env)) return null;
  const token = parseCookies(request)[COOKIE_NAME];
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = b64urlEncode(await hmac(sessionSecret(env), `session:${payload}`));
  if (!constantTimeEqual(expected, sig)) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(b64urlDecode(payload)));
    if (!data || typeof data.email !== "string") return null;
    if (typeof data.exp !== "number" || data.exp * 1000 < Date.now()) return null;
    const email = normalizeEmail(data.email);
    if (!allowedEmails(env).includes(email)) return null;
    return { email, exp: data.exp };
  } catch {
    return null;
  }
}

export function isSecureRequest(request) {
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return true;
  }
}

export function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true; // non-browser clients and same-origin GETs
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}
