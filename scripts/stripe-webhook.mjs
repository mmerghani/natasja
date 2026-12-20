#!/usr/bin/env node
// Create the Stripe webhook endpoint and save its signing secret in .dev.vars.
// Usage: node scripts/stripe-webhook.mjs [--url=https://natasja.pages.dev/api/stripe/webhook] [--replace]
// Reads STRIPE_SECRET_KEY from .dev.vars or the environment. Never prints secrets.

import fs from "node:fs";
import path from "node:path";
import Stripe from "stripe";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const ENV_PATH = path.join(ROOT, ".dev.vars");
const EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
  "charge.refunded",
];

function readEnvFile() {
  if (!fs.existsSync(ENV_PATH)) return {};
  const out = {};
  for (const line of fs.readFileSync(ENV_PATH, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

function setEnvValue(key, value) {
  let text = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, "utf8") : "";
  const re = new RegExp(`^${key}=.*$`, "m");
  const line = `${key}=${value}`;
  if (re.test(text)) text = text.replace(re, line);
  else text = text.trimEnd() + (text.trimEnd() ? "\n" : "") + line + "\n";
  fs.writeFileSync(ENV_PATH, text, { mode: 0o600 });
}

const args = process.argv.slice(2);
const urlArg = args.find((a) => a.startsWith("--url="));
const targetUrl = urlArg ? urlArg.slice(6) : "https://natasja.pages.dev/api/stripe/webhook";
const replace = args.includes("--replace");

const fileEnv = readEnvFile();
const key = process.env.STRIPE_SECRET_KEY || fileEnv.STRIPE_SECRET_KEY;
if (!key || !/^sk_(test|live)_/.test(key)) {
  console.error("No Stripe secret key (sk_test_... or sk_live_...) found in .dev.vars or the environment.");
  process.exit(1);
}
const mode = key.startsWith("sk_live_") ? "LIVE" : "TEST";
console.log(`Stripe mode: ${mode}`);
console.log(`Webhook URL: ${targetUrl}`);
if (mode === "LIVE" && !args.includes("--yes")) {
  console.error("Refusing to create a LIVE webhook without --yes. Check the URL first.");
  process.exit(1);
}

const stripe = new Stripe(key);

try {
  const existing = await stripe.webhookEndpoints.list({ limit: 100 });
  const matches = (existing.data || []).filter((e) => e.url === targetUrl);
  if (matches.length && !replace) {
    console.log(`A webhook for this URL already exists (${matches.map((m) => m.id).join(", ")}).`);
    console.log("Stripe shows the signing secret only once. To make a new one, run again with --replace.");
    console.log("Then put the new secret in .dev.vars as STRIPE_WEBHOOK_SECRET and run: npm run secrets:push && npm run deploy");
    process.exit(0);
  }
  for (const m of matches) {
    await stripe.webhookEndpoints.del(m.id);
    console.log(`Removed old webhook ${m.id}`);
  }
  const endpoint = await stripe.webhookEndpoints.create({
    url: targetUrl,
    enabled_events: EVENTS,
    description: "Natasja Saad shop orders",
  });
  if (!endpoint.secret) throw new Error("Stripe did not return a signing secret");
  setEnvValue("STRIPE_WEBHOOK_SECRET", endpoint.secret);
  console.log(`Created webhook ${endpoint.id}.`);
  console.log("Saved STRIPE_WEBHOOK_SECRET to .dev.vars (value hidden).");
  console.log("Next: npm run secrets:push && npm run deploy");
} catch (err) {
  console.error("Stripe webhook setup failed:", err?.message || err);
  process.exit(1);
}
