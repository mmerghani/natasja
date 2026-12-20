# Natasja Saad shop: admin, card payments and analytics — design

- Date: 2026-12-20
- Status: Approved by owner (2026-12-20); built for the test site. See §20 for the changes made during the build.
- Owner: Mohamed Merghani (`mmerghani`)
- Repo: `mmerghani/natasja` (local `/Users/morgan/Natasha`)

## 1. Intent and why

The public site (static HTML, CSS and JS on Cloudflare Pages) shows the shop and takes orders by opening the visitor's email app. Orders live in an inbox: there is no stock count, no order record, no payment on the site and no visitor stats.

The owner wants one cheap system to run the shop: add and edit products, set prices, manage stock, take card payments through Stripe, track orders, and see sales and visitor numbers. It must be easy to use, solid, cost little or nothing per month (Stripe fees aside), and not lock the data in.

## 2. What exists today

- `public/`: 11 HTML pages, `app.js`, `styles.css`, JSON data, images. Deployed to Cloudflare Pages project `natasja` (production branch `main`) at https://natasja.pages.dev. Custom domain `natasjasaad.dk` is attached and waits for DNS activation.
- Products: `public/data/products.json` (11 products, currency SEK, display label `kr`). Fields: slug, name, price, compareAtPrice, badge, category, sku, image, description. No stock, no variants.
- Shop: `shop.html` shows cards; `product.html?slug=` shows details; `checkout.html` reads the bag from `localStorage` (`natasja_cart_v1`) and builds a `mailto:` order to `site.json.orderEmail`.
- `public/_headers`: cache + basic security headers; no CSP yet.
- Repo: git on GitHub (`mmerghani/natasja`), README, no `package.json`, no backend.

## 3. Decisions from the brainstorm

| Topic | Decision |
|---|---|
| Platform | Option A: everything on Cloudflare plus an open-source admin kit (React-Admin). Medusa and other full platforms were rejected: about $10–50/month hosting and their own storefront. |
| Payments | Stripe Checkout (Stripe-hosted payment page), sandbox first, live keys later. Email ordering is removed. |
| Currency | Danish kroner (DKK), display `kr`. Initial prices converted from SEK (see §15). |
| Ships to | EU (27), United Kingdom, Norway, Iceland. |
| Shipping fee | Flat fee per order; free above a set order total. Amounts: §15. |
| VAT | Stripe Tax; automatic tax by buyer location; listed prices include VAT. |
| Admin login | Cloudflare Access one-time email codes for the owner and helpers. |
| Product options | T-shirts have sizes (S–XXL proposed), stock per size. Other products have one version. |
| Order emails | Stripe receipt to the customer (switched on in Stripe); short alert to the owner per paid order via Resend (free tier). |
| Admin UI | React-Admin (MIT, free) + Material UI + Recharts. |

## 4. Goals

1. The owner runs the whole shop from a private `/admin` area on a laptop or phone: add, edit and archive products, prices, sale prices, badges, categories, photos, sizes and stock; see and act on orders; change shipping and notification settings.
2. Customers pay by card on a secure Stripe page. Stock stays accurate and cannot be oversold in normal use. Every payment becomes one order record.
3. A dashboard shows sales and visitor numbers in simple charts.
4. No fixed monthly cost inside free limits: Cloudflare Workers/Pages Functions (100,000 requests/day), D1 (5 GB, 5 million reads/day, 100,000 writes/day), R2 (10 GB), Cloudflare Access (50 users), Turnstile (free), Resend (free tier). Stripe takes its normal fee per payment, plus Stripe Tax (0.5% per transaction where registered).
5. The data is portable: D1 SQL export, CSV exports from the admin, and payments stay in Stripe.
6. No card data ever touches our code or servers.

## 5. Non-goals (this version)

- Editing news, gallery, foundation and shows (they stay in `public/data/content.json`).
- Discount codes, coupons, gift cards.
- Variants other than one option (sizes); no colour picker; no per-size prices (all sizes share the product price).
- More than one photo per product.
- Customer accounts, wish lists, reviews.
- Automatic shipping labels or tracking integration.
- Multi-currency, translations.
- Automated refunds (the owner refunds in the Stripe Dashboard; the admin mirrors the result).
- Editing site text or design from the admin.
- Roles and permissions (every allowed admin has full access).

## 6. Anti-goals (must not happen)

- Stripe secret keys, webhook secrets or API keys in git or in browser code.
- A public "adjust stock" or "list orders" endpoint without protection.
- Overselling the last item; double stock changes or duplicate alert emails from Stripe webhook retries.
- Losing an order when a webhook or an email fails.
- A fixed monthly bill for hosting or tooling.
- Making the owner edit prices or products in the Stripe Dashboard.

## 7. Approaches considered

- **A. Cloudflare all-in-one + React-Admin (chosen).** D1 + Pages Functions + R2 + Access + Stripe Checkout, with an admin built on React-Admin. No servers; free tiers cover a small shop; data stays in one SQL database. Trade-off: the shop logic and screens are ours to build and maintain.
- **B. Cloudflare site + Supabase.** Hosted Postgres with a ready table editor and login. Rejected: second account and vendor; free projects pause after inactivity (risky for a live shop); its table editor is not a product/order admin; custom Stripe and stock logic would still be needed.
- **C. Medusa (open-source Shopify-like).** MIT core, ready admin, Stripe module, orders and inventory. Rejected: needs Node + PostgreSQL + Redis (about $10–50/month hosting, or Medusa Cloud from $29/month), the storefront must be connected or rebuilt, and it is far larger than an 11-product single-seller shop needs.
- **D. Hand-made admin pages in plain HTML/JS.** Rejected: interactive tables, forms, filters and charts would mostly be built from scratch.
- **E. Status quo (email orders).** Rejected by the owner: no payments, stock, order records or analytics.

Earlier rejects: Saleor, Vendure, Bagisto, WooCommerce, Sylius (server + database hosting, their own storefront, heavier); Payload CMS on Cloudflare (needs Workers Paid $5/month because of bundle size, D1 adapter beta).

## 8. Architecture

```
Customer
  │  shop / product / checkout / order-success (static HTML+JS on Cloudflare Pages)
  ├─ GET  /api/shop/config               → currency, shipping, shop open, Turnstile site key
  ├─ GET  /api/shop/products             → active products + variants + stock
  ├─ POST /api/checkout                  → validate, hold stock, create Stripe Checkout Session → {url}
  ├─ GET  /api/orders/status?session_id  → order status for the success page
  └─ POST /api/track                     → cookie-free daily counters
Stripe (Checkout + Tax)
  └─ POST /api/stripe/webhook            → signature check, state change, stock release, alert email
Owner and helpers
  └─ /admin (React-Admin app, behind Cloudflare Access)
       └─ /api/admin/* (Access JWT checked in Functions) → D1, R2
Images
  └─ GET /media/<key>                    → R2 object, long cache
```

### 8.1 Components

| Part | Technology | Where |
|---|---|---|
| Public site | static HTML/CSS/JS | `public/` |
| Admin app | React + React-Admin + MUI + Recharts, built with Vite | source `admin/` → build `public/admin/` (git-ignored) |
| API and pages | Cloudflare Pages Functions (ES modules) | `functions/api/...`, `functions/media/...` |
| Database | Cloudflare D1 (SQLite), binding `DB` | database `natasja-shop`, migrations in `migrations/` |
| Image store | Cloudflare R2, binding `MEDIA` | bucket `natasja-media` |
| Admin login | Cloudflare Access (Zero Trust Free), one-time PIN by email | protects `/admin` and `/api/admin` on the main domain and on previews; admin is closed on `natasja.pages.dev` |
| Payments | Stripe Checkout (hosted page), Stripe Tax, webhooks | sandbox now, live later |
| Bot guard | Cloudflare Turnstile on checkout | site key in public config, secret in Cloudflare |
| Order alert email | Resend API (free tier) | server-side only |
| Hosting and deploy | Cloudflare Pages project `natasja`, Wrangler CLI | `main` = production |

### 8.2 Repo layout (after this project)

```
public/                  static site (+ built admin in public/admin, git-ignored)
  data/site.json         contact email + social links (orderEmail removed)
  data/content.json      news, gallery, foundation, shows (unchanged)
  data/products.json     removed after seeding D1 (kept until cutover)
admin/                   React-Admin source (Vite root)
functions/
  api/shop/config.js, products.js
  api/checkout.js
  api/orders/status.js
  api/stripe/webhook.js
  api/track.js
  api/admin/...          me, products, images, orders, analytics, settings, export
  media/[[path]].js      serves R2 images
  _lib/                  stripe.js, db.js, access.js, stock.js, email.js, validate.js, money.js
migrations/              D1 migrations and seed
scripts/                 seed products, upload images, create Stripe webhook, push secrets
wrangler.jsonc           Pages config + D1 + R2 bindings
package.json             scripts: dev:site, dev:admin, build:admin, deploy, db:*
.dev.vars.example        names of local secrets (.dev.vars is git-ignored)
docs/superpowers/specs/  this design and the plan
```

### 8.3 Build and deploy

- `npm run dev:site` = `wrangler pages dev public` (local D1/R2, `.dev.vars`).
- `npm run dev:admin` = Vite dev server for `admin/`, proxies `/api` and `/media` to `http://127.0.0.1:8788`.
- `npm run build:admin` = Vite build → `public/admin/` (base `/admin/`).
- `npm run deploy` = `npm run build:admin && wrangler pages deploy public --project-name natasja --branch main`.
- `public/_redirects`: `/admin/* /admin/index.html 200` for deep links.
- `.gitignore` adds `node_modules/`, `public/admin/`, `.dev.vars`, `.wrangler/`.
- README updated with the new commands and setup.

## 9. Money, currency, VAT and shipping

- **Currency:** DKK only; display label `kr`. Money is stored as integer øre (`price_ore`). Formatting like the current site, for example `1 299,00 kr`.
- **Price and sale price:** `price_ore` is what is charged; optional `compare_at_price_ore` is struck through when higher; optional `badge`.
- **VAT:** listed prices include VAT. Each Checkout line item uses `price_data` with `tax_behavior=inclusive` and the physical-goods tax code (the book uses Stripe's books category so a reduced book rate applies where the origin country has one). `automatic_tax[enabled]=true`. Stripe Tax works out the VAT inside the listed price from the buyer's location and shows the VAT part on the receipt. Shipping is sent with `tax_behavior=inclusive` and the shipping tax code (`txcd_92010001`), so tax on shipping is counted too.
- **Owner setup in Stripe (sandbox and live):** activate Stripe Tax, set the head-office origin address, add tax registrations, set the default tax behavior to inclusive, and turn on receipts for successful payments. The site never files taxes; registrations and filings stay with the owner and bookkeeper.
- **Shipping:** one flat fee per order; free when the item subtotal reaches the threshold. Checkout gets one shipping option: `Shipping 49,00 kr`, or `Free shipping` when the threshold is met. Stripe Checkout collects the shipping address; allowed countries are the EU 27 plus GB, NO and IS. Fee and threshold are admin settings, not hardcoded.
- **Stripe charge currency:** DKK. If the owner's Stripe account settles in another currency, Stripe converts as usual.

## 10. Data model (D1)

Amounts are integer øre. Timestamps are ISO-8601 UTC text. Only these tables exist.

**products**
`id` INTEGER PK AUTOINCREMENT, `slug` TEXT UNIQUE NOT NULL, `name` TEXT NOT NULL, `description` TEXT, `category` TEXT, `badge` TEXT, `price_ore` INTEGER NOT NULL CHECK (price_ore >= 0), `compare_at_price_ore` INTEGER NULL, `image_key` TEXT NULL, `active` INTEGER NOT NULL DEFAULT 1, `sort_order` INTEGER NOT NULL DEFAULT 0, `created_at` TEXT NOT NULL, `updated_at` TEXT NOT NULL.

**product_variants**
`id` INTEGER PK AUTOINCREMENT, `product_id` INTEGER NOT NULL REFERENCES products(id), `label` TEXT NULL (NULL = single version), `sku` TEXT NULL, `stock` INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0), `sort_order` INTEGER NOT NULL DEFAULT 0, `active` INTEGER NOT NULL DEFAULT 1, UNIQUE (`product_id`, `label`).

Every product has at least one variant. A product without options has one variant with `label = NULL` (no picker is shown). A T-shirt has one variant per size. Checkout and stock always work on variant IDs.

**orders**
`id` INTEGER PK AUTOINCREMENT, `stripe_session_id` TEXT UNIQUE NULL, `stripe_payment_intent` TEXT NULL, `email` TEXT NULL, `name` TEXT NULL, `shipping_json` TEXT NULL (address from Stripe), `currency` TEXT NOT NULL DEFAULT 'DKK', `subtotal_ore` INTEGER NOT NULL, `shipping_ore` INTEGER NOT NULL, `tax_ore` INTEGER NULL (from Stripe after payment), `total_ore` INTEGER NOT NULL, `amount_paid_ore` INTEGER NULL, `amount_refunded_ore` INTEGER NOT NULL DEFAULT 0, `payment_status` TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','expired','failed','refunded')), `fulfillment_status` TEXT NOT NULL DEFAULT 'unfulfilled' CHECK (fulfillment_status IN ('unfulfilled','shipped')), `needs_attention` INTEGER NOT NULL DEFAULT 0, `restocked_at` TEXT NULL, `hold_expires_at` TEXT NULL, `note` TEXT NULL, `created_at` TEXT NOT NULL, `paid_at` TEXT NULL, `shipped_at` TEXT NULL.

Display number: `NS-` plus (1000 + id), from one helper `orderRef(id)`. It is not stored.

**order_items**
`id` INTEGER PK AUTOINCREMENT, `order_id` INTEGER NOT NULL REFERENCES orders(id), `product_id` INTEGER NULL, `variant_id` INTEGER NULL, `name` TEXT NOT NULL (snapshot), `variant_label` TEXT NULL (snapshot), `sku` TEXT NULL (snapshot), `unit_price_ore` INTEGER NOT NULL (snapshot), `qty` INTEGER NOT NULL CHECK (qty > 0), `line_total_ore` INTEGER NOT NULL.

**order_events** (audit trail shown on the order page)
`id` INTEGER PK AUTOINCREMENT, `order_id` INTEGER NOT NULL, `type` TEXT NOT NULL (`created`, `held`, `paid`, `expired`, `released`, `shipped`, `refunded`, `restocked`, `alert_failed`, `late_payment_stock_conflict`), `detail` TEXT NULL, `created_at` TEXT NOT NULL.

**stripe_events** (idempotency)
`event_id` TEXT PK, `type` TEXT NOT NULL, `received_at` TEXT NOT NULL.

**settings** (`key` TEXT PK, `value` TEXT JSON)
`currency` = "DKK", `currency_label` = "kr", `shipping_flat_ore` = 4900, `free_shipping_threshold_ore` = 60000, `low_stock_threshold` = 3, `max_qty_per_item` = 10, `notify_email` = "nadirjrsaad@gmail.com", `shop_open` = true.

**stats_daily**
`day` TEXT NOT NULL (YYYY-MM-DD, Europe/Copenhagen), `kind` TEXT NOT NULL CHECK (kind IN ('page','product')), `key` TEXT NOT NULL (page name or product slug), `count` INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (`day`, `kind`, `key`).

Indexes: `orders(payment_status, created_at)`, `orders(stripe_session_id)`, `order_items(order_id)`, `product_variants(product_id)`, `products(active, sort_order)`, `stats_daily(day)`.

Archive rule: a product that appears in any order is never hard-deleted. `active = 0` hides it from the shop and stops sales. A product with no order items may be deleted with its variants.

## 11. Stripe Checkout, stock holds and order states

### 11.1 Status machine

- `payment_status`: `pending` → `paid` → `refunded`; or `pending` → `expired` / `failed`. Nothing returns to `pending`.
- `fulfillment_status`: `unfulfilled` → `shipped` (admin action only).
- Stock goes down when a hold is taken (checkout starts) and back up when the hold is released. Sold stock stays down when the order is paid. Returning stock after a refund is a manual admin action.

### 11.2 Checkout creation — `POST /api/checkout`

Input: `{ items: [{ variantId, qty }], turnstileToken }`. Limits: 1–20 different items; qty 1–`max_qty_per_item` (10); whole numbers. The server trusts variant IDs and quantities only, never prices from the browser.

1. If `shop_open` is false → 409 "The shop is paused."
2. Verify the Turnstile token with Cloudflare (fail closed in production).
3. Sweep expired holds (§11.4) so stock counts are fresh.
4. Load variants with products and prices from D1. Reject inactive products or variants. Merge duplicate variant IDs. Reject qty above stock with 409 and a list of the limited lines.
5. subtotal = Σ price × qty; shipping = 0 if subtotal ≥ free-shipping threshold, else the flat fee; total = subtotal + shipping.
6. In one D1 batch (transaction): insert the `orders` row (`pending`, `hold_expires_at = now + 30 min`) and `order_items` snapshots; for each item run `UPDATE product_variants SET stock = stock - ? WHERE id = ? AND stock >= ? RETURNING stock`. If any line changes 0 rows, run a compensating batch that restocks only the lines whose decrement changed one row, marks the order `failed` with `restocked_at = now`, adds an event, and returns 409; the buyer re-checks the bag. An order stays `pending` only when every line was taken, so the release routine (§11.3) can safely restock all lines of a `pending` order.
7. Create the Stripe Checkout Session server-side with the secret key:
   - `mode=payment`; `line_items` built from D1 snapshots: `price_data` with `currency: 'dkk'`, `unit_amount = unit_price_ore`, `product_data.name` = product name (plus ` — ` and the size label when set), short description, absolute image URL, `tax_behavior: 'inclusive'`, physical-goods tax code; `quantity`.
   - `automatic_tax[enabled]=true`; `billing_address_collection: 'required'` so the tax location is always known.
   - `shipping_address_collection[allowed_countries][]` = the 31 allowed countries.
   - `shipping_options[]`: one `shipping_rate_data` (`type: 'fixed_amount'`, `display_name`, `fixed_amount: { amount: shipping, currency: 'dkk' }`, `tax_behavior: 'inclusive'`, `tax_code: 'txcd_92010001'`).
   - `success_url = https://<host>/order-success?session_id={CHECKOUT_SESSION_ID}`, `cancel_url = https://<host>/checkout?cancelled=1`.
   - `expires_at = now + 30 min` (Stripe's minimum; the hold ends at the same time), `metadata.order_id`, `client_reference_id`.
   - Payment methods follow the Stripe Dashboard settings (cards and wallets; MobilePay or Klarna can be switched on in Stripe later without code changes).
   - A fresh session is created on every attempt, so a retry starts a new hold; older pending holds stay until expiry or the sweep.
8. Save `stripe_session_id` on the order; add a `held` event; return `{ url }`. If the Stripe call fails, release the hold (expire + restock), mark `failed`, return 502 with a friendly message.

### 11.3 Stripe webhook — `POST /api/stripe/webhook`

- Read the raw body; verify the `Stripe-Signature` header against `STRIPE_WEBHOOK_SECRET` (`stripe.webhooks.constructEventAsync` in the Workers runtime). Bad or missing signature → 400, no state change.
- Idempotency and atomicity: look up `stripe_events` by `event_id`; if the event was already processed → 200 at once. Otherwise handle the event, and insert the `stripe_events` row in the same D1 batch as the guarded order state change. If that batch fails, return 500 without the event row, so Stripe retries and no paid order is lost. If the order is already in the target state (the guarded update changes 0 rows), insert the event row alone and return 200.
- Events handled; every state change is guarded by the expected current status so repeats and out-of-order events cannot act twice:

| Event | Action |
|---|---|
| `checkout.session.completed` | If `payment_status = 'paid'`: fulfil. If unpaid (delayed payment method): stay `pending`; `async_payment_succeeded` follows. |
| `checkout.session.async_payment_succeeded` | Fulfil. |
| `checkout.session.async_payment_failed` | `pending` → `failed`; release stock. |
| `checkout.session.expired` | `pending` → `expired`; release stock. |
| `charge.refunded` | Store `amount_refunded_ore` and `amount_paid_ore`. A partial refund keeps `paid`; a full refund sets `refunded`. No automatic restock. |

**Fulfil(order, session, eventId?):** one D1 batch guarded by `payment_status = 'pending'`: set `paid`, `paid_at`, `stripe_payment_intent`, `email`, `name`, `shipping_json`, `tax_ore` (from the session's `total_details.amount_tax`), `amount_paid_ore`, update totals from the session; add a `paid` event; when called from the webhook, insert the `stripe_events` row in this same batch. Only when the batch changed the order (first time) send the owner alert email. If the order is already `paid`, do nothing. **Late payment:** if the order is already `expired` (hold released but Stripe reports paid), try to re-take stock with the same guarded decrements. If all succeed → `paid`, clear `restocked_at`, add event. If any fails → `paid`, `needs_attention = 1`, event `late_payment_stock_conflict`, and an alert email so the owner refunds or sources the item by hand.

**Release(order, newStatus, eventId?):** guarded by `payment_status = 'pending' AND restocked_at IS NULL`, in one batch: (1) for every line, `UPDATE product_variants SET stock = stock + (SELECT SUM(qty) FROM order_items WHERE order_id = ? AND variant_id = product_variants.id) WHERE EXISTS (SELECT 1 FROM orders WHERE id = ? AND payment_status = 'pending' AND restocked_at IS NULL)`; (2) `UPDATE orders SET payment_status = ?, restocked_at = now WHERE id = ? AND payment_status = 'pending' AND restocked_at IS NULL`; (3) an event; when called from the webhook, insert the `stripe_events` row in this same batch. Every line was taken, because only fully taken orders stay `pending` (§11.2). D1 runs one writer at a time, so a duplicate or racing call (webhook and sweep together) sees the changed row in step 2 and does nothing. Only when step 2 changed the row is the release counted.

**Alert email:** after the first successful fulfilment, call Resend (`POST https://api.resend.com/emails`): to `settings.notify_email`; subject `New order NS-1042 — 2 items, 278,00 kr`; text with the lines, totals, buyer name and shipping address; link to `/admin/orders`. From `Natasja Shop <onboarding@resend.dev>` until the Resend account owns the verified `natasjasaad.dk` domain, then `shop@natasjasaad.dk`. The Resend account must be created with `nadirjrsaad@gmail.com` as its owner so `onboarding@resend.dev` can deliver there before the domain is verified; with any other account email, alerts wait until `natasjasaad.dk` is verified in Resend (which needs the domain's DNS active). Best effort: any failure adds an `alert_failed` event and never changes the order. No automatic retry in v1; the order is safe in the admin.

### 11.4 Expired holds

Two independent mechanisms:
- Stripe sends `checkout.session.expired` → the webhook releases the hold.
- Before any stock change or product list read, the server calls `sweepExpiredHolds()`: it finds up to 20 `pending` orders with `hold_expires_at < now` and runs the guarded release for each. This covers missed or delayed webhooks; the guarded updates make webhook and sweep races harmless.

### 11.5 Success page — `/order-success?session_id=...`

- The static page calls `GET /api/orders/status?session_id=...`. Only the order with that `stripe_session_id` is returned; the response has status, ref, item lines, totals, masked email and shipping name/city. No address, no Stripe IDs.
- While `pending` and within 2 minutes of creation, the server retrieves the Checkout Session from Stripe. If Stripe reports `paid`, it runs **Fulfil**, so the page works even when the webhook is slow. The page polls every 2 seconds for up to 30 seconds.
- When `paid`: show "Thank you — order NS-1042 is paid", the summary, and clear the bag. When `pending` after 30 seconds: "Payment received — your confirmation is on its way" and clear the bag after the Stripe redirect. When `expired` or `failed`: a clear message and a link back to the bag.

### 11.6 Cancel, ship, refund (admin)

- **Cancel hold** (pending orders only): guarded release → `failed` (stock back).
- **Mark shipped** (paid only): `fulfillment_status = shipped`, `shipped_at`, event.
- **Refund** (paid orders): the owner refunds in the Stripe Dashboard from the linked payment; the `charge.refunded` webhook records it (`refunded` when fully refunded; `paid` with a refunded amount for a partial refund). After a full refund the admin may press **Return to stock**, which adds each line's qty once (only when `restocked_at IS NULL`, then sets it, adds an event) for a parcel that came back or was never sent.
- **Note:** editable free text.

### 11.7 Stripe Dashboard setup (owner)

For each mode (sandbox now, live before launch):
1. Copy the secret key (`sk_test_…` now, `sk_live_…` later) into Cloudflare as `STRIPE_SECRET_KEY`.
2. Add a webhook endpoint `https://<live host>/api/stripe/webhook` with events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`. Copy its signing secret (`whsec_…`) into `STRIPE_WEBHOOK_SECRET`. A helper script can create the endpoint with the secret key and print the secret once.
3. Stripe Tax: activate, origin address, registrations, default tax behavior inclusive or automatic.
4. Emails: turn on receipts for successful payments.

Stripe test cards (for example `4242 4242 4242 4242`) cost nothing. The admin header shows a `TEST MODE` badge while the secret key starts with `sk_test_`.

## 12. Public API and site changes

### 12.1 Public endpoints (no login)

| Endpoint | Purpose | Notes |
|---|---|---|
| `GET /api/shop/config` | `{ currency, currencyLabel, shippingFlatOre, freeShippingThresholdOre, shopOpen, turnstileSiteKey }` | cache 60 s; no secrets |
| `GET /api/shop/products` | active products in order, each with variants `{ id, label, stock, sku }` and `{ slug, name, description, category, badge, priceOre, compareAtPriceOre, imageUrl }` | runs the hold sweep first; `Cache-Control: no-store` |
| `POST /api/checkout` | §11.2 | JSON only, Turnstile required |
| `GET /api/orders/status?session_id=` | §11.5 | limited fields only |
| `POST /api/stripe/webhook` | §11.3 | Stripe only; raw body + signature |
| `POST /api/track` | `{ kind: 'page' \| 'product', key }` | whitelisted keys; ignores bots; 204 |
| `GET /media/<key>` | R2 object | `Cache-Control: public, max-age=31536000, immutable`; 404 when missing |

### 12.2 Storefront changes (`app.js` and pages)

- **Data source:** the shop, product and checkout pages read `/api/shop/products` instead of `/data/products.json`. `site.json` keeps the contact email and social links; `orderEmail` is removed. `products.json` is removed after the D1 seed and cutover.
- **Bag:** new storage key `natasja_cart_v2`, items `{ variantId, qty }`. On load and on the checkout page, items are matched against fresh product data: missing or inactive variants are dropped with a short notice; qty is capped to stock; a sold-out line is removed with a message. The badge count is the sum of quantities.
- **Shop list:** shows "Sold out" on the card when all variants have 0 stock; the add button is disabled.
- **Product page:** size picker when a product has named variants (unavailable sizes disabled); stock line "In stock" / "Only X left" (at or below the low-stock threshold) / "Sold out"; the quantity stepper is capped at the chosen variant's stock. The order info text changes to secure card payment via Stripe, with shipping and VAT noted at checkout.
- **Checkout page:** the delivery form and `mailto:` are removed. Shows bag lines (name, size, unit price, qty stepper capped to stock, remove), subtotal, shipping ("Free" when over the threshold, else the fee), total, a note that VAT is included, and the Turnstile widget. "Pay with card" posts to `/api/checkout` and redirects to the returned Stripe URL. Errors (sold out, limit, shop paused, network) show inline above the button; the button is disabled while waiting.
- **Success page:** new `public/order-success.html` (§11.5).
- **Tracking:** a small `track()` call in `app.js` sends one `page` view on each page load and one `product` view on product pages via `navigator.sendBeacon` (fallback `fetch` keepalive). Not on admin.
- **Copy:** the `shop.html` footnote, the product page "Orders" line and bag hints are updated; README updated.

### 12.3 Headers and CSP

Add a Content-Security-Policy in `public/_headers`: `default-src 'self'`; `script-src 'self' https://challenges.cloudflare.com`; `frame-src https://challenges.cloudflare.com`; `connect-src 'self' https://challenges.cloudflare.com`; `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com`; `font-src https://fonts.gstatic.com`; `img-src 'self' data:`. Today every page has a small inline `<script>` in `<head>` (`document.documentElement.classList.add('js')`) and some markup and JS strings use inline `style=` attributes. The inline head script moves to `/init.js`, so `script-src` needs no `'unsafe-inline'`; inline style attributes stay allowed for now. Existing no-sniff, referrer and frame headers stay. API responses get `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.

## 13. Admin app

### 13.1 Shape

React-Admin v5 (MIT) + Material UI + Recharts + `ra-data-simple-rest` with a small custom data provider (same-origin credentials, JSON, error mapping, upload helper). One app at `/admin/` with base path `/admin`. Left menu: Dashboard, Products, Orders, Analytics, Settings, "Open shop ↗". The header shows the signed-in email and a `TEST MODE` or `LIVE` badge. It works on a phone: lists scroll, forms stack, key actions stay visible. The app is served only on the hostnames in `ADMIN_HOSTS` (§14).

### 13.2 Screens

**Dashboard (home):** KPI cards for today, 7 days and 30 days — revenue (paid minus refunded), paid orders, average order value, visits; a needs-attention banner when an order has `needs_attention` or stock is low; the last 5 orders with status chips; low-stock list (variants at or below `low_stock_threshold`, sold out first); quick links.

**Products:** list with thumbnail, name, category, price, total stock, active switch; search by name or SKU; filters for category, active and stock state (low, out); sort; pagination. Create and edit in two tabs:
- *Details:* name, slug (made from the name, editable, unique check), description, category (free text with suggestions), badge, price in DKK (stored as øre), compare-at price (optional), active, sort order.
- *Photo and stock:* image drop zone with preview (JPEG, PNG or WebP up to 5 MB; the browser shrinks it to 1600 px on the long edge and turns it into WebP before uploading to `POST /api/admin/images`); stock editor: switch "This product has sizes or options" off → one stock number and optional SKU; on → rows of label (default S, M, L, XL, XXL; add and remove rows) with stock and SKU each. Removing a size sets its variant inactive (hidden; hidden stock is not counted in totals). Order items keep snapshots, so renaming labels is safe.
- Delete: archived when the product has order items, otherwise deleted (confirmation dialog).

**Orders:** list with ref, date, customer email and name, total, payment chip (pending, paid, refunded, expired, failed), fulfilment chip (unfulfilled, shipped), attention flag; search by ref, email or name; filter by status and date; newest first. Detail page: lines (name, size, SKU, unit price, qty, line total), totals (subtotal, shipping, VAT included, total, paid, refunded), customer and shipping address, links to the payment and Checkout Session in the Stripe Dashboard, timestamps, a note box, action buttons (Cancel hold, Mark shipped, Return to stock) and the audit trail (`order_events`). CSV export of the current filter.

**Analytics:** range switch 7, 30 or 90 days. Charts: revenue per day (bars), paid orders per day (bars), visits per day (line), product views per day (line). Tables: top products (units, revenue, views), top pages (views). Conversion = paid orders ÷ page visits, shown as approximate. Visits count page views only (not product views or checkout), so the ratio stays honest enough for a small shop.

**Settings:** flat shipping fee, free-shipping threshold, low-stock threshold, max quantity per item, order alert email, shop open/paused switch. Read-only lines show the Stripe mode (test or live) and links to the Stripe Dashboard. Saving checks numbers ≥ 0 and threshold ≥ fee; writes `settings`.

### 13.3 Admin API

All under `/api/admin/*`: every request first passes the Access check (§14), then returns JSON. Lists follow `ra-data-simple-rest` (`range`, `sort`, `filter` JSON; `X-Total-Count` header).

| Method and path | Does |
|---|---|
| `GET /api/admin/me` | `{ email, mode: 'test' \| 'live', shopOpen }` |
| `GET /api/admin/products`, `GET /api/admin/products/:id` | list with variants and order counts; one product |
| `POST /api/admin/products`, `PUT /api/admin/products/:id`, `DELETE /api/admin/products/:id` | create / update (product + variants in one transaction) / archive or delete |
| `POST /api/admin/images` | multipart `file`; checks type and size; stores `products/<random>.<ext>` in R2; returns `{ key, url }` |
| `GET /api/admin/orders`, `GET /api/admin/orders/:id`, `PUT /api/admin/orders/:id` | list and detail; update the note |
| `POST /api/admin/orders/:id/actions` | `{ action: 'cancel_hold' \| 'mark_shipped' \| 'restock' }`; guarded; adds an `order_events` row |
| `GET /api/admin/analytics?range=7\|30\|90` | KPIs, series, top products and pages, low stock |
| `GET /api/admin/settings`, `PUT /api/admin/settings` | read / update settings |
| `GET /api/admin/export/products.csv`, `GET /api/admin/export/orders.csv` | CSV download (UTF-8 BOM, `;` separator for Excel) |

Validation: name, slug, price and variant rows are required; slug pattern `[a-z0-9-]+`; price 0–100000 kr; stock 0–100000; unknown fields ignored; every mutation returns the saved record. Errors are `{ error: { message, code } }` with 400, 401, 403, 404, 409 or 500.

## 14. Admin login and security

- **Cloudflare Access (Zero Trust Free):** one-time PIN identity provider. On the main domain, self-hosted Access applications cover `/admin` and `/api/admin` on `natasjasaad.dk` and on `www.natasjasaad.dk` (created once the domain's DNS is active; the zone is in the account). For preview deployments, turn on **Settings → General → Enable access policy** in the Pages project: Cloudflare creates a Pages-managed application for `*.<project>.pages.dev`; give it the same allowed emails. A normal Access application cannot target the production `natasja.pages.dev` hostname (it is not a zone in the account) and the Pages toggle covers whole deployments, not one path. The admin is therefore host-restricted (next bullet): it works on the main domain and on Access-protected previews, and is closed on `natasja.pages.dev`. One reusable Allow policy lists the owner and helper emails; everything else is denied. Session length is set in Access (for example 1 week; a new email code is needed when it ends). The webhook and public API paths are not under Access. The owner creates the Zero Trust plan, the Pages preview policy and these applications in the Cloudflare dashboard with my step-by-step guide, because the current Wrangler login does not have Zero Trust permissions. Cloudflare can ask for a payment card when the free Zero Trust plan is turned on (nothing is charged below 50 users); if the owner does not want to add one, the fallback is a built-in admin login with email and password (open item §19).
- **In-app check (defence in depth):** `functions/_lib/access.js` first checks the request hostname against `ADMIN_HOSTS` (exact names plus the wildcard `*.natasja.pages.dev` for previews; normally `natasjasaad.dk,www.natasjasaad.dk,*.natasja.pages.dev`). Any other host, including `natasja.pages.dev`, gets 404 on `/api/admin/*`, and `/admin` serves a short page saying the admin is on the main domain only. Next it checks the `Cf-Access-Jwt-Assertion` header: signature via the team's JWKS (cached), `aud` is one of the allowed AUD tags, `iss` equals the team domain, `exp` not passed. Missing or invalid → 401. Every Access application has its own AUD tag (the preview application plus the main-domain ones), so `ACCESS_AUD` is a comma-separated list of the accepted tags. Configuration comes from Cloudflare environment variables `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`; if they are missing in production, the API refuses every request. Local development may set `DEV_ACCESS_BYPASS=1` in `.dev.vars` only, which also skips the host check on localhost; `.dev.vars` is git-ignored and never uploaded.
- **Secrets:** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` live in Cloudflare Pages secrets (`wrangler pages secret put … --project-name natasja`) and locally in `.dev.vars`; `ADMIN_HOSTS` (plain text, for example `natasjasaad.dk,www.natasjasaad.dk,*.natasja.pages.dev`) is a Pages environment variable. `.dev.vars.example` lists names only. The owner fills `.dev.vars` locally and runs `scripts/push-secrets.sh` to upload the values to Cloudflare; secret values never go through chat or git, and the script prints no values. Nothing secret reaches the browser.
- **Payments:** hosted Stripe Checkout; no card fields on our pages; webhook signatures checked; prices always read from D1 server-side; no amount accepted from the client.
- **Abuse limits:** Turnstile on checkout, quantity caps, `shop_open` pause, sold-out guard in SQL, 30-minute holds, admin rate-limited by Access. The track endpoint accepts whitelisted keys only and does one upsert per view.
- **Images:** `/media` serves only keys matching `products/[a-z0-9-]+\.(jpg|jpeg|png|webp)`; uploads are limited to 5 MB and image MIME types; SVG is rejected.
- **Backups and portability:** D1 Time Travel keeps 7 days of restore points (free); full SQL export with `wrangler d1 export natasja-shop --remote --output=backup.sql`; CSV exports in the admin; optional `scripts/backup.sh` writes an export to R2. Moving to another host needs a new runtime for the Functions and the same SQL data; payments stay in Stripe.

## 15. Calls I made — please check

1. **Starting DKK prices** (rate 0.66255 SEK→DKK on 2026-12-20, rounded to normal price points; all editable in the admin):

   | Product | Now (SEK) | Proposed (DKK) |
   |---|---|---|
   | Release Album / I Danmark Er Jag Født Album / Shooting Star Album | 99 | 69 |
   | 4 T-shirts + I Danmark Er Jeg Født | 199 | 139 |
   | Natasja Book | 299 | 199 |
   | Legacy LP | 499 | 329 |
   | Natasja Poster (sale) | 189.05 (was 199) | 129 (was 139) |

2. **Shipping:** 49 DKK flat per order; free shipping when the item subtotal is 600 DKK or more. Countries: EU 27 + UK + Norway + Iceland. Both numbers are admin settings.
3. **VAT display:** listed prices include VAT; Stripe Tax extracts the VAT by buyer location and shows it on the receipt. The other way (VAT added on top at checkout) is possible; say if you want it instead. Stripe Tax needs the owner's origin country, tax registrations and default tax behavior set in the Stripe Dashboard. I am not giving tax advice — check the registrations with your bookkeeper.
4. **Sizes:** the 5 T-shirts get S, M, L, XL, XXL, each with its own stock; the other 6 products have one version. Stock starts at 0 for every item; real counts are entered in the admin before going live (so the shop shows "Sold out" until then).
5. **Limits:** at most 10 of one variant per order; a checkout hold lasts 30 minutes (Stripe's minimum session time).
6. **Admin kit:** React-Admin + Material UI + Recharts; the admin lives at `/admin` on the main domain (`natasjasaad.dk`) and on Access-protected previews. It is closed on `natasja.pages.dev`.
7. **Order alert email:** from `onboarding@resend.dev` to `nadirjrsaad@gmail.com` until the Resend domain `natasjasaad.dk` is verified, then `shop@natasjasaad.dk`. Create the Resend account with `nadirjrsaad@gmail.com` so alerts work before the domain is verified. Customer receipts come from Stripe.
8. **Cutover:** production keeps the email checkout while we build and test on a preview URL with Stripe sandbox. One deploy switches production to card payment once live keys, stock, prices and emails are ready, with the shop paused until you open it.
9. **Non-goals** in §5 stay out of this build.

## 16. Rollout

1. Build the whole flow locally against local D1/R2 and Stripe sandbox; add seed and migration scripts; add checks for money, stock guards and webhook handlers.
2. Cloudflare resources: I create D1 `natasja-shop`, the R2 bucket `natasja-media` and the Pages bindings with Wrangler where the current login allows. The owner creates the Zero Trust plan, turns on the Pages preview access policy and creates the Turnstile widget in the Cloudflare dashboard with my step-by-step guide, and adds the secrets (§14). `ADMIN_HOSTS` is `natasjasaad.dk,www.natasjasaad.dk,*.natasja.pages.dev`, so the admin is closed on `natasja.pages.dev`.
3. Sandbox test on a preview deployment (a non-production branch deploy with its own `*.pages.dev` URL, never the live production URL): complete checkout with Stripe test cards, webhook updates, stock holds, analytics and alert email. Admin is tested locally with the dev bypass and on the preview URL, which sits behind the Pages preview Access policy. Production stays on the current email checkout during this time.
4. Before cutover, the owner's work is finished: confirm prices, shipping and sizes; enter stock counts in the admin on the Access-protected preview (or on the main domain once it is active); set up Stripe Tax, receipts, live keys and the live webhook; add the Resend key.
5. Cutover in one step: switch `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` to live values, build and deploy to production (card checkout replaces email checkout), keep `shop_open = false` until a final live check passes, then set `shop_open = true`. Clear sandbox test orders and stats before opening. Place one small real order and refund it to confirm the live path. When `natasjasaad.dk` is active, create the Access applications for its `/admin` and `/api/admin` paths with the owner and helper emails, add their AUD tags to `ACCESS_AUD`, and check that `/admin` asks for an email code. Optionally redirect `natasja.pages.dev` to `natasjasaad.dk` so there is one public address.
6. Rollback: Cloudflare Pages keeps the previous deployment; restoring it brings back the email checkout; D1 data stays intact.

## 17. Acceptance checks

- Shop and product pages load products from D1, show DKK prices, sizes and stock states; sold-out variants cannot be added.
- A Stripe sandbox payment with a test card creates one paid order, lowers stock once, sends one alert email, shows the success page and clears the bag; replaying the same webhook event changes nothing.
- Two checkouts for the last item: the second is refused with a clear message.
- An abandoned checkout releases stock on `checkout.session.expired` and by the sweep after 30 minutes.
- A refund in Stripe marks the order refunded; "Return to stock" restores each quantity once.
- On `natasjasaad.dk`, `/admin` and `/api/admin/*` refuse requests without an Access session; an allowed email gets in with the code; helper emails work. On `natasja.pages.dev`, `/api/admin/*` returns 404 and `/admin` explains that the admin is on the main domain or an Access-protected preview.
- Admin can create a product with a photo and sizes, edit price and stock, archive it; orders list, ship, cancel, export CSV; settings save; analytics tiles and charts match D1.
- The visitor tracker counts page and product views, ignores bots; no cookies or IPs are stored.
- No secret in git; CSP allows Turnstile only; existing pages still pass the layout and console checks.

## 18. Left to the builder

- Detailed implementation plan (task order, files, checkpoints).
- Exact SQL DDL, validation code, API error codes, React-Admin components, styling of dashboard and analytics.
- Helper scripts for seeding products and images and creating the Stripe webhook.
- Checks for checkout, stock guards, webhook idempotency, Access verification and tracker whitelist.

## 19. Open items for the owner

- **Zero Trust card:** Cloudflare can ask for a payment card when you turn on the free Zero Trust plan (nothing is charged up to 50 users). Are you willing to add one? If not, tell me and I will use a built-in admin login with email and password instead of Cloudflare Access.
- **Resend account email:** create the free Resend account with `nadirjrsaad@gmail.com` so new-order alerts can reach that inbox before `natasjasaad.dk` is verified. Say if you want alerts at another address.
- **Admin login emails:** send the email addresses for the owner and helpers when Access is set up.
- **Shop details:** confirm the DKK price list and shipping numbers in §15 (or send your own); confirm T-shirt sizes (S–XXL?) and give starting stock when ready; confirm the VAT display choice and check Stripe Tax registrations with your bookkeeper.

## 20. Build addendum (2026-12-20) — what changed and what is built

The owner approved the design with these answers: prices in DKK; build and test on `https://natasja.pages.dev` with Stripe sandbox first, then connect the same build to `natasjasaad.dk`; premium look; Cloudflare card is fine; Resend API key exists; the shop will grow with caps, mugs and more. The build resolves the open items in §19 as follows.

**Changes from the draft above**

- **Admin login is built-in email-code login, not Cloudflare Access.** Cloudflare Access is no longer required. `POST /api/admin/auth/request-code` emails a 6-digit code through Resend (10-minute expiry, hashed in `admin_login_codes`, max 5 attempts, 30-second resend cooldown, 5 codes per 15 minutes, allowed emails from `ADMIN_EMAILS`). `POST /api/admin/auth/verify` sets an HMAC-signed HttpOnly Secure SameSite=Lax cookie for 7 days. A signed-in helper can do everything an admin can do. Cloudflare Access can still be added in front of `/admin` and `/api/admin` on the live domain as an extra layer.
- **Admin works on every host**, so `/admin` and `/api/admin/*` work on `natasja.pages.dev` for testing and on `natasjasaad.dk` later without code changes. The §17 check that expected 404 on `natasja.pages.dev` is superseded.
- **Test deployment first.** `natasja.pages.dev` is the testing site with Stripe sandbox keys and Turnstile test keys. The same build moves to `natasjasaad.dk` with live keys later. `SITE_URL` is optional; alert links use the request origin.
- **DKK prices and `kr` display.** Seed prices: 69, 129 (sale from 139), 139, 199, 329 kr. `public/data/products.json` (SEK legacy) was removed after seeding D1.
- **30 allowed countries:** EU 27 + GB + NO + IS (the draft's "31" was an arithmetic slip).
- **Seed stock is test stock 10 per variant** (31 variants, 11 products). Real stock is set in the admin before live. T-shirt categories have S–XXL variants; all other products have one variant with `label NULL`.
- **Categories are open text** with suggestions from existing products, so Caps, Mugs and similar items need no code change.
- **Images:** seed images use `/images/products/...`; admin uploads go to R2 `natasja-media` under `products/<random>.<ext>` and are served at `/media/<key>`. Uploads check magic bytes (JPEG/PNG/WebP, max 5 MB), resize to 1600 px on the long edge and convert to WebP.
- **Stripe:** Checkout Sessions use DKK with `adaptive_pricing: { enabled: false }` (customers never see converted currencies such as SEK), `automatic_tax: true`, `tax_behavior: 'inclusive'`, tax code `txcd_99999999` (physical goods), `txcd_35010000` (books), shipping `txcd_92010001`; `shipping_address_collection` for the 30 countries; the shipping option is 49 kr or free from 600 kr (both from settings); hold is 31 minutes. Success page reconciles the session with Stripe in case the webhook is slow. Webhook, status route and hold sweep are guarded and idempotent.
- **Email:** Resend sends the admin login code, the owner alert per paid order (`NOTIFY_EMAIL`) and the late-payment/stock-conflict alert. The customer gets the Stripe receipt. From address defaults to `Natasja Shop <onboarding@resend.dev>`, which can send only to the Resend account owner until `natasjasaad.dk` is verified.
- **Admin deep links** are served by `functions/admin/[[path]].js` from the built `public/admin/index.html`; `_redirects` is empty because the old SPA rule caused a loop warning.
- **Admin CSV exports:** UTF-8 BOM, `;` separator, semicolon-safe quoting, for Excel in Danish/European locales.
- **Order numbers:** `NS-` + 1000 + order ID (`NS-1001`, …).
- **Local test harness:** `tests/mock-stripe.mjs` and `tests/integration.mjs` (33 checks). A local-only Stripe host override works only with `DEV_ACCESS_BYPASS=1`; it cannot be enabled remotely. The official Turnstile test secret always passes so local tests do not depend on the network.
- **Late payment after expiry:** if stock is available it is taken again, `restocked_at` is cleared (so a later refund can return it), and the order becomes paid. If stock is short, the order becomes paid, stays flagged `needs_attention`, and the stock is not taken twice.

**Secrets vs plain settings (final split):** Cloudflare Pages rejects a deploy when the same name is both a secret and a `wrangler.jsonc` variable (`Binding name '...' already in use`). True secrets live in `.dev.vars` and Cloudflare secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `ADMIN_SESSION_SECRET` (`npm run secrets:push`, then `npm run deploy`). Plain settings live in `wrangler.jsonc` and deploy with the site: `ADMIN_EMAILS`, `NOTIFY_EMAIL`, `RESEND_FROM`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`. The pushed secret values take effect on the next deployment.

**Still open (owner action):** before live, real stock counts, real Turnstile keys in `wrangler.jsonc`, a verified Resend domain, live Stripe keys/webhook, helper emails in `ADMIN_EMAILS`, and Stripe Tax registrations checked with the bookkeeper. Secrets go in `.dev.vars` (never in chat or git), then `npm run secrets:push` uploads them and `npm run deploy` applies them.

**Audit fixes (same day):** CSV export cells that start with `=`, `+`, `-`, `@`, tab or carriage return get a leading `'` so spreadsheets do not run formulas from customer text, notes or names. Admin product saves send the stock value shown when the form was loaded (`baseStock`); the server applies stock edits as a delta and leaves stock untouched when the field did not change, so a stale form or an active toggle cannot overwrite units sold in the meantime. Top-product revenue and units in Analytics subtract refunds in proportion to line value, so fully refunded orders count as zero. Stripe status in the admin shows "Not configured" when no valid key is set instead of "Test mode". Pending orders show no Stripe Checkout link until a real session exists. The secret push script skips the local mock Stripe values. The integration suite now has 33 checks.
