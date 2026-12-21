# Natasja Saad — official site and shop

Official website of Natasja Saad (1974–2007) and the Estate of Natasja Saad. It runs on Cloudflare Pages with Pages Functions, a D1 database, an R2 image bucket, Stripe Checkout (sandbox first) and an admin at `/admin`.

- Test site: <https://natasja.pages.dev>
- Admin: <https://natasja.pages.dev/admin/>
- Custom domain: `natasjasaad.dk` (connect after the test site passes)
- Currency: DKK (`kr`), prices include VAT. Shipping: 49 kr flat, free from 600 kr. Ships to the EU, the UK, Norway and Iceland.

## What is in the shop system

- **Storefront:** `shop.html`, `product.html`, `checkout.html`, `order-success.html` and `app.js` read products and stock from the API. Sizes have their own stock. Checkout redirects to Stripe's secure payment page. The bag is stored in the browser (`natasja_cart_v2`).
- **Payments:** Stripe Checkout with Stripe Tax (`automatic_tax`, inclusive VAT, physical goods and book tax codes, shipping tax code). Stripe Adaptive Pricing is off (`adaptive_pricing.enabled: false`), so customers always see and pay in DKK. Stock is held for about 30 minutes when checkout starts. Webhooks and a success-page check mark orders paid. Refunds are made in the Stripe Dashboard and shown in the admin.
- **Admin:** React-Admin app in `admin/`, built to `public/admin/` (git-ignored). Log in with a 6-digit code sent by Resend. Owner and helpers are listed in `ADMIN_EMAILS`. Screens: Dashboard, Products (details, photo upload with automatic WebP resize, single or multi-size stock, categories such as Caps and Mugs), Orders (filters, note, cancel hold, mark shipped, return to stock, CSV export), Analytics (sales and visits), Settings (shipping, limits, alert email, shop pause switch).
- **Images:** seeded products use `/images/products/...`; new uploads go to R2 under `products/...` and are served at `/media/products/...` with long cache.
- **Analytics:** cookie-free daily counters in D1 (`stats_daily`) for page and product views. No cookies, IPs or personal data are stored.
- **Security:** secrets stay in Cloudflare and local `.dev.vars` (git-ignored). Admin sessions use an HMAC-signed HttpOnly cookie. Checkout uses Turnstile, server-side prices and guarded stock updates. CSP is set in `public/_headers`.
- **No fixed monthly cost** inside the free limits of Cloudflare Pages/Functions, D1, R2, Resend and Turnstile. Stripe charges its normal fee per payment.

## Repository layout

```
public/                 static site, storefront JS/CSS, images, _headers, _redirects, init.js
public/admin/           built admin app (git-ignored; created by npm run build:admin)
admin/                  React-Admin source (Vite app, base /admin/)
functions/
  api/shop/             public config and products
  api/checkout.js       stock hold + Stripe Checkout Session
  api/orders/status.js  status for the success page
  api/stripe/webhook.js Stripe webhook
  api/track.js          cookie-free visitor counter
  api/admin/[[path]].js auth, products, images, orders, analytics, settings, CSV exports
  admin/[[path]].js     serves the built admin index for deep links
  media/[[path]].js     serves R2 product images
  _lib/                 shared helpers: auth, stock, stripe, email, analytics, settings, http
migrations/             D1 schema and seed (DKK prices, test stock 10 per variant)
scripts/                push secrets, create Stripe webhook, backup, reset test data
tests/                  local Stripe mock and API integration checks
docs/superpowers/       design document and build plan
wrangler.jsonc          Pages project, D1 and R2 bindings, public vars
.dev.vars.example       names of local secrets (copy to .dev.vars)
```

## Local development

You need Node.js 20 or newer. Install packages once:

```sh
npm install
```

Create local secrets and apply the database migrations to the local D1 database:

```sh
cp .dev.vars.example .dev.vars
# edit .dev.vars (never commit it)
npm run db:migrate:local
npm run build:admin
```

For local admin login without sending email, set `DEV_ACCESS_BYPASS=1` in `.dev.vars` and leave `RESEND_API_KEY` empty: the login API returns the 6-digit code in its JSON response (`devCode`), and the admin login screen works normally with that code. For local checkout, either use real Stripe test keys, or run the local mock:

```sh
# terminal 1: local Stripe mock on 127.0.0.1:12111
npm run dev:mock

# terminal 2: site + functions on http://127.0.0.1:8788
npm run dev:site

# optional: admin dev server with hot reload (proxy /api and /media to 8788)
npm run dev:admin
```

With the mock, add these lines to `.dev.vars` and set `STRIPE_SECRET_KEY=sk_test_local_dummy`:

```
STRIPE_API_HOST=127.0.0.1
STRIPE_API_PORT=12111
STRIPE_API_PROTOCOL=http
```

The mock path only works when `DEV_ACCESS_BYPASS=1`; it is never active in production.

### Integration checks

Start `npm run dev:mock` and `npm run dev:site` (with `DEV_ACCESS_BYPASS=1`, no `RESEND_API_KEY`, and the local webhook secret `whsec_local_test_secret`), then run:

```sh
npm run test:integration
```

It checks 33 behaviours: email-code login, admin CRUD and uploads, tracking, stock holds, checkout overbooking guard, stale-save stock safety, Stripe session fields, success-page reconcile, webhook idempotency, refunds, restock, expired/failed holds, late payments (with and without stock), analytics (refunds excluded from top products), settings, CSV exports (formula-safe) and archiving.

## Secrets and environment

True secrets live in Cloudflare Pages secrets for project `natasja` and in local `.dev.vars` (both outside git). Values never go into chat or commits. Plain settings live in `wrangler.jsonc` and deploy with the site.

A name cannot be both a Cloudflare secret and a `wrangler.jsonc` variable: Pages rejects the deploy with `Binding name '...' already in use`. Keep the split below.

**Cloudflare secrets (pushed from `.dev.vars` by `npm run secrets:push`)**

| Name | What it is |
|---|---|
| `STRIPE_SECRET_KEY` | Stripe secret key: `sk_test_...` for sandbox, `sk_live_...` for live |
| `STRIPE_WEBHOOK_SECRET` | Signing secret (`whsec_...`) of the webhook endpoint for this site (different for sandbox and live) |
| `RESEND_API_KEY` | Resend API key (`re_...`) for admin login codes and order alerts |
| `ADMIN_SESSION_SECRET` | Long random value (for example `openssl rand -hex 32`) for signing admin sessions |

After editing `.dev.vars`, push the secrets and deploy:

```sh
npm run secrets:push
npm run deploy
```

The script uploads only the four secret names above, skips empty/placeholder values and the local mock Stripe values, and prints names only. A deploy is needed before the live functions use the new values. Local values in `.dev.vars` for the plain settings below override `wrangler.jsonc` only when you run `npm run dev:site`.

**Plain settings in `wrangler.jsonc` (deployed with `npm run deploy`; not secrets)**

| Name | What it is |
|---|---|
| `ADMIN_EMAILS` | Comma list of allowed admin emails (owner and helpers) |
| `RESEND_FROM` | Sender: `Natasja Shop <onboarding@resend.dev>` until `natasjasaad.dk` is verified in Resend, then `Natasja Shop <shop@natasjasaad.dk>` |
| `NOTIFY_EMAIL` | Inbox for new-order alerts (default `nadirjrsaad@gmail.com`; the admin Settings page can override it in the database) |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile keys. The current values are Cloudflare's test keys; replace them with real keys before live and redeploy |
| `SITE_URL` | Optional environment value for links in alert emails (defaults to the request host; add it in `wrangler.jsonc` or the Cloudflare dashboard if needed) |

### First-time Cloudflare setup for the test site

1. **Cloudflare resources:** D1 `natasja-shop` (EU) and R2 `natasja-media` are created. Apply the schema and seed to the remote database once:

   ```sh
   npm run db:migrate
   ```

2. **Admin session secret:** generate one and add it to `.dev.vars` (`ADMIN_SESSION_SECRET=...`), then push secrets.

3. **Resend:** create the free account with `nadirjrsaad@gmail.com` as owner, create an API key, and put `RESEND_API_KEY=re_...` in `.dev.vars`. Until `natasjasaad.dk` is verified in Resend, `onboarding@resend.dev` can send only to that owner inbox. Helpers can sign in only after the domain is verified and `shop@natasjasaad.dk` (or another verified sender) is set in `RESEND_FROM` in `wrangler.jsonc`. To add helpers, edit `ADMIN_EMAILS` in `wrangler.jsonc` and redeploy.

4. **Stripe sandbox:**
   - In the Stripe Dashboard (test mode), copy the secret key (`sk_test_...`) into `.dev.vars` as `STRIPE_SECRET_KEY`.
   - Activate Stripe Tax: set the head-office origin address, add your tax registrations, set the default tax behavior to inclusive. Check registrations with your bookkeeper; this site does not give tax advice. Until a head office and at least one active registration exist, Stripe Tax calculates 0 kr VAT and the success page shows `VAT included 0,00 kr` even though prices include VAT.
   - Turn on receipts for successful payments in Stripe Dashboard → Settings → Emails (for example the "Successful payments" toggle). Without it, Stripe does not email a receipt to the customer.
   - In Stripe Dashboard → Settings → Business → Business details → Public details, set the privacy policy URL to <https://natasjasaad.dk/privacy> (or <https://natasja.pages.dev/privacy> while testing on the sandbox address). The page is `public/privacy.html` and it is linked in the footer of every site page.
   - Create the webhook and save its signing secret to `.dev.vars`:

     ```sh
     npm run stripe:webhook -- --url=https://natasja.pages.dev/api/stripe/webhook
     ```

     This creates the endpoint with the five needed events (`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`) and writes `STRIPE_WEBHOOK_SECRET` to `.dev.vars` without printing it. If an endpoint for that URL already exists, add `--replace` to make a new one.
   - Push secrets and deploy:

     ```sh
     npm run secrets:push
     npm run deploy
     ```

   - Test with card `4242 4242 4242 4242`, any future expiry and any CVC. Test payments move no real money.

5. **Admin login:** open <https://natasja.pages.dev/admin/>, enter an email from `ADMIN_EMAILS`, and use the 6-digit code from the inbox.

## Deploy

```sh
npm run deploy
```

This builds the admin into `public/admin/` and deploys `public/` with `functions/` and the bindings from `wrangler.jsonc` to the `natasja` Pages project (`main` branch → <https://natasja.pages.dev>). The first production deploy switches `natasja.pages.dev` to this shop build; it stays in Stripe test mode while `STRIPE_SECRET_KEY` starts with `sk_test_`.

## Before going live (live keys and `natasjasaad.dk`)

1. Enter real stock counts and prices in the admin; the seed uses test stock 10 per variant.
2. Clear sandbox orders, login codes and visitor stats (products, stock and settings stay):

   ```sh
   npx wrangler d1 execute natasja-shop --remote --file=scripts/reset-shop-data.sql
   ```

3. Verify `natasjasaad.dk` in Resend and set `RESEND_FROM` to `"Natasja Shop <shop@natasjasaad.dk>"` in `wrangler.jsonc`.
4. Create a real Turnstile widget for `natasjasaad.dk` and `natasja.pages.dev`, replace `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in `wrangler.jsonc`, and add any other helper emails to `ADMIN_EMAILS` there.
5. Create a live Stripe webhook for `https://natasjasaad.dk/api/stripe/webhook` (`npm run stripe:webhook -- --url=https://natasjasaad.dk/api/stripe/webhook --yes` after switching `STRIPE_SECRET_KEY` in `.dev.vars` to `sk_live_...`), then run `npm run secrets:push` and `npm run deploy`.
6. Optional extra layer: create Cloudflare Access applications for `/admin` and `/api/admin` on `natasjasaad.dk` and `www.natasjasaad.dk` (one-time PIN, allow the same emails). The built-in email-code login stays active.
7. Deploy with live keys, pause the shop in Settings, make one small real order and refund it, then open the shop.
8. Point `natasjasaad.dk` at Cloudflare Pages once the domain is active (nameservers `howard.ns.cloudflare.com` and `isla.ns.cloudflare.com` at Simply.com, then attach the custom domain in Pages).

## Backups and data export

- Admin: **Export CSV** on Products and Orders (UTF-8 BOM, `;` separator for Excel).
- Full SQL export: `npm run backup` writes `backups/natasja-shop-<date>.sql` (git-ignored).
- Cloudflare D1 Time Travel keeps 7 days of restore points on the free plan.
- Payments and receipts stay in the Stripe Dashboard.

## Notes

- Catalogue categories are open text. Type new ones in the admin (for example Caps, Mugs, Accessories); the shop filters build themselves from products.
- Order numbers are `NS-` plus 1000 + the order ID (`NS-1001`, `NS-1002`, …).
- Product images upload as JPEG, PNG or WebP up to 5 MB; the admin resizes to 1600 px on the long edge and converts to WebP before upload. SVG is rejected.
- Stripe shipping covers 30 countries: EU 27 plus GB, NO and IS.
- `public/data/products.json` was removed; products now live in D1. `public/data/site.json` keeps the contact email and social links; `public/data/content.json` keeps news, gallery, foundation and shows.
