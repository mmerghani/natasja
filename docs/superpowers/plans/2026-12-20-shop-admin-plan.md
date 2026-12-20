# Natasja Saad shop: build plan and API contract

- Date: 2026-12-20
- Design: `docs/superpowers/specs/2026-12-20-shop-admin-design.md`
- Status: Approved by owner; built and verified locally (33 integration checks), deployed to `natasja.pages.dev`

## Owner answers (2026-12-20)

1. Prices are DKK, not SEK.
2. Build everything on `natasja.pages.dev` first, with Stripe sandbox. Use it as the test site. Connect the same build to `natasjasaad.dk` after tests pass.
3. The site is the official page of Natasja Saad. It must look premium and be production ready.
4. The owner accepts adding a card for Cloudflare Zero Trust if needed.
5. The owner created a Resend API key. The shop will sell more than today's list: caps, mugs and other goods. Categories are open text, not fixed.

## Changes to the design (for the test site)

- **Admin login:** built-in email-code login sent with Resend. It works on `natasja.pages.dev`, preview URLs and `natasjasaad.dk`, so no Cloudflare Access setup is needed now. The session is an HMAC-signed, HttpOnly, Secure, SameSite=Lax cookie valid for 7 days. A `admin_login_codes` table stores hashed 6-digit codes that expire after 10 minutes, with attempt limits and a 30-second resend cooldown. Cloudflare Access can still be added in front of the admin on the custom domain later.
- **Hosts:** the admin is open on every host that serves this Pages project, protected by the login. The old `ADMIN_HOSTS` restriction is removed.
- **Env vars:** `ADMIN_EMAILS` (comma list), `ADMIN_SESSION_SECRET`, `RESEND_API_KEY`, `RESEND_FROM`, `NOTIFY_EMAIL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`. Optional local flags: `DEV_ACCESS_BYPASS=1` returns the login code in the API response when Resend is not configured.
- **Product images:** `image_key` can be a static path (`/images/products/...` for seeded images) or an R2 key (`products/...` for uploads). The public URL is the static path itself or `/media/<key>`.
- **Test stock:** every seeded variant starts with stock 10 so the test site can be tested end to end. The owner replaces these with real counts in the admin before the live launch.
- **Deploy target now:** `natasja.pages.dev` (production Pages deployment) with Stripe test keys and Turnstile test keys. Later: live Stripe keys, real Turnstile keys, then the custom domain.
- **Categories:** open text with suggestions in the admin; the shop renders categories from products.

## Build tasks

1. Root project: `package.json`, `wrangler.jsonc`, D1 `natasja-shop`, R2 `natasja-media`, migrations and seed (done).
2. Backend: shared `functions/_lib/*`; public API (`config`, `products`, `checkout`, `orders/status`, `stripe/webhook`, `track`, `media`); admin API (`functions/api/admin/[[path]].js`); auth; Stripe Checkout, stock holds, webhook, email; analytics; CSV export.
3. Admin app: React-Admin + MUI + Recharts in `admin/`, built to `public/admin/` (git-ignored).
4. Storefront: `/init.js`, CSP headers, new bag key, API products with variants and stock, premium shop/product/checkout/success pages, tracking, remove email checkout.
5. Scripts and docs: `.dev.vars.example`, secrets push, Stripe webhook helper, backup, README, updated design doc.
6. Local checks: migration + seed + local dev server; API checks for products, auth code login, admin CRUD, checkout guards, signed webhook fulfil/expire/refund, tracking, analytics; admin build; storefront syntax.
7. Deploy to `natasja.pages.dev` with sandbox configuration. Owner adds Stripe and Resend keys through `.dev.vars` and the push script.

## Public API shapes

All errors: `{ "error": { "message": "Human text", "code": "machine_code", "details": {} } }`.

### `GET /api/shop/config`
```json
{
  "currency": "DKK",
  "currencyLabel": "kr",
  "shippingFlatOre": 4900,
  "freeShippingThresholdOre": 60000,
  "lowStockThreshold": 3,
  "maxQtyPerItem": 10,
  "shopOpen": true,
  "turnstileSiteKey": "1x00000000000000000000AA"
}
```

### `GET /api/shop/products`
```json
{
  "currency": "DKK",
  "currencyLabel": "kr",
  "lowStockThreshold": 3,
  "maxQtyPerItem": 10,
  "shopOpen": true,
  "products": [
    {
      "id": 1,
      "slug": "release-album",
      "name": "Release Album",
      "description": "Album release from Natasja.",
      "category": "Music",
      "badge": null,
      "priceOre": 6900,
      "compareAtPriceOre": null,
      "imageUrl": "/images/products/release-album.jpg",
      "inStock": true,
      "totalStock": 10,
      "variants": [
        { "id": 1, "label": null, "stock": 10, "sku": "364215376135191" }
      ]
    }
  ]
}
```
A sized product has active variants like `{ "id": 12, "label": "S", "stock": 10, "sku": "..." }`. Only active products and active variants are returned. `inStock` is true when any active variant has stock > 0.

### `POST /api/checkout`
Request: `{ "items": [{ "variantId": 12, "qty": 1 }], "turnstileToken": "..." }`.
Success: `{ "url": "https://checkout.stripe.com/..." }`.
Errors: 400 (bad input), 409 `shop_paused`, 409 `stock_changed` with `details.limited` (`[{variantId, name, variantLabel, requested, available}]`), 403 `turnstile_failed`, 503 `payments_not_configured`, 502 `checkout_failed`.

### `GET /api/orders/status?session_id=...`
```json
{
  "status": "paid",
  "ref": "NS-1001",
  "email": "n***@gmail.com",
  "name": "Nadir S",
  "city": "Copenhagen",
  "items": [{ "name": "Natasja 15 Remembrance", "variantLabel": "M", "qty": 1, "lineTotalOre": 13900 }],
  "subtotalOre": 13900,
  "shippingOre": 4900,
  "taxOre": 3760,
  "totalOre": 18800,
  "createdAt": "2026-12-20T20:00:00.000Z"
}
```
`status` is `pending | paid | expired | failed | refunded`. `taxOre` may be null while pending. 404 `not_found`.

### `POST /api/track`
Request: `{ "kind": "page", "key": "shop" }` or `{ "kind": "product", "key": "legacy" }`. Returns 204.

## Admin API shapes

Cookie: `ns_admin_session`. Every admin endpoint except `auth/request-code`, `auth/verify` and `auth/logout` needs a valid session and returns 401 otherwise.

- `POST /api/admin/auth/request-code` body `{email}` → 200 `{ok: true, message}`; 403 `not_allowed`; 429 `rate_limited`; 503 `email_not_configured`.
- `POST /api/admin/auth/verify` body `{email, code}` → 200 `{email}` and sets cookie; 400 `invalid_code`.
- `POST /api/admin/auth/logout` → 204.
- `GET /api/admin/me` → `{email, mode: "test"|"live", shopOpen, currency: "DKK", currencyLabel: "kr", notifyEmail, resendConfigured, turnstileConfigured}`.

React-Admin simple-REST style: `range=[start,end]`, `sort=["field","ASC"|"DESC"]`, `filter=<JSON>`. List responses set `X-Total-Count` and `Content-Range`.

### Products
List query filters: `q` (name/slug/SKU), `category`, `active` (`"true"|"false"`), `stock` (`"low"|"out"`). Sort fields: `sortOrder`, `name`, `priceOre`, `totalStock`, `createdAt`, `category`, `active`.

Product record:
```json
{
  "id": 1,
  "slug": "release-album",
  "name": "Release Album",
  "description": "Album release from Natasja.",
  "category": "Music",
  "badge": null,
  "priceOre": 6900,
  "compareAtPriceOre": null,
  "imageKey": "/images/products/release-album.jpg",
  "imageUrl": "/images/products/release-album.jpg",
  "active": true,
  "sortOrder": 10,
  "createdAt": "2026-12-20T20:00:00.000Z",
  "updatedAt": "2026-12-20T20:00:00.000Z",
  "orderCount": 0,
  "totalStock": 10,
  "variants": [
    { "id": 1, "label": null, "sku": "364215376135191", "stock": 10, "sortOrder": 0, "active": true }
  ]
}
```
- `GET /api/admin/products` → array + `X-Total-Count`.
- `GET /api/admin/products/:id` → record.
- `POST /api/admin/products` body `{name, slug, description, category, badge, priceOre, compareAtPriceOre, imageKey, active, sortOrder, variants: [{label, sku, stock, sortOrder, active}]}` → 201 record.
- `PUT /api/admin/products/:id` body same, with `id` on existing variants; omitted existing variants become inactive; new variants have no `id` → 200 record.
- `DELETE /api/admin/products/:id` → `{id, archived: true|false}`. Archived (active = 0) when the product has order items; otherwise deleted with variants.
- `POST /api/admin/images` multipart field `file` (JPEG/PNG/WebP, max 5 MB) → 201 `{key: "products/<rand>.<ext>", url: "/media/products/<rand>.<ext>"}`.

### Orders
List filters: `q` (ref like `NS-1001`, email, name), `paymentStatus`, `fulfillmentStatus`, `needsAttention` (`"true"|"false"`), `from` / `to` (YYYY-MM-DD, on created date, Europe/Copenhagen). Sort fields: `createdAt`, `totalOre`, `paymentStatus`, `fulfillmentStatus`, `email`, `name`.

Order summary:
```json
{
  "id": 1, "ref": "NS-1001", "email": "x@y.dk", "name": "X Y",
  "totalOre": 18800, "currency": "DKK",
  "paymentStatus": "paid", "fulfillmentStatus": "unfulfilled",
  "needsAttention": false, "createdAt": "2026-12-20T20:00:00.000Z",
  "paidAt": "2026-12-20T20:01:00.000Z", "itemCount": 2
}
```
Order detail = summary plus:
```json
{
  "subtotalOre": 13900, "shippingOre": 4900, "taxOre": 3760,
  "amountPaidOre": 18800, "amountRefundedOre": 0,
  "restockedAt": null, "holdExpiresAt": "2026-12-20T20:31:00.000Z",
  "note": "", "shippedAt": null,
  "stripeSessionId": "cs_test_...", "stripePaymentIntent": "pi_...",
  "shipping": { "name": "X Y", "line1": "...", "line2": "", "postal_code": "...", "city": "...", "state": "", "country": "DK" },
  "items": [{ "id": 1, "productId": 1, "variantId": 2, "name": "Natasja 15 Remembrance", "variantLabel": "M", "sku": "...", "unitPriceOre": 13900, "qty": 1, "lineTotalOre": 13900 }],
  "events": [{ "id": 1, "type": "paid", "detail": null, "createdAt": "..." }]
}
```
- `GET /api/admin/orders` → array + `X-Total-Count`.
- `GET /api/admin/orders/:id` → detail.
- `PUT /api/admin/orders/:id` body `{note}` → detail.
- `POST /api/admin/orders/:id/actions` body `{action: "cancel_hold" | "mark_shipped" | "restock"}` → detail. Guarded; 409 `invalid_state` when not allowed.
- `GET /api/admin/export/products.csv`, `GET /api/admin/export/orders.csv` → CSV file, UTF-8 BOM, `;` separator, same query params as the list.

### Analytics
`GET /api/admin/analytics?range=7|30|90` →
```json
{
  "range": 30,
  "kpis": {
    "today": { "revenueOre": 0, "paidOrders": 0, "aovOre": 0, "visits": 0 },
    "d7": { "revenueOre": 0, "paidOrders": 0, "aovOre": 0, "visits": 0 },
    "d30": { "revenueOre": 0, "paidOrders": 0, "aovOre": 0, "visits": 0 }
  },
  "series": [{ "day": "2026-12-20", "revenueOre": 0, "paidOrders": 0, "visits": 0, "productViews": 0 }],
  "topProducts": [{ "productId": 1, "name": "Legacy LP", "units": 0, "revenueOre": 0, "views": 0 }],
  "topPages": [{ "key": "home", "views": 0 }],
  "conversionRate": 0,
  "needsAttention": [{ "id": 1, "ref": "NS-1001", "email": "x@y.dk", "name": "X Y", "totalOre": 18800, "createdAt": "..." }],
  "lowStock": [{ "productId": 1, "productName": "Legacy LP", "variantId": 3, "label": null, "sku": "...", "stock": 2, "active": true }],
  "recentOrders": [{ "id": 1, "ref": "NS-1001", "email": "x@y.dk", "name": "X Y", "totalOre": 18800, "paymentStatus": "paid", "fulfillmentStatus": "unfulfilled", "needsAttention": false, "createdAt": "..." }]
}
```
`series` has one entry per day for the selected range, oldest first, ending today (Europe/Copenhagen). Revenue = `amount_paid_ore - amount_refunded_ore` of paid/refunded orders, booked on the Europe/Copenhagen day of `paid_at`. `aovOre` = revenue ÷ paid orders (0 when no orders). `conversionRate` = paid orders in range ÷ page visits in range (page views only; 0–1, 4 decimals). `visits` counts `kind = 'page'`. `lowStock` lists active variants with stock ≤ low threshold (sold out first). `recentOrders` = last 5 orders. `needsAttention` = orders with `needs_attention = 1` and payment_status = paid, newest first.

### Settings
`GET /api/admin/settings` →
```json
{
  "shippingFlatOre": 4900,
  "freeShippingThresholdOre": 60000,
  "lowStockThreshold": 3,
  "maxQtyPerItem": 10,
  "notifyEmail": "nadirjrsaad@gmail.com",
  "shopOpen": true,
  "currency": "DKK",
  "currencyLabel": "kr",
  "mode": "test",
  "resendConfigured": true,
  "turnstileConfigured": true
}
```
`PUT /api/admin/settings` accepts any of `shippingFlatOre`, `freeShippingThresholdOre`, `lowStockThreshold`, `maxQtyPerItem`, `notifyEmail`, `shopOpen` and returns the full object. Validation: integers ≥ 0; threshold ≥ shipping fee; maxQty 1–100; valid email.
