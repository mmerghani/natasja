# Natasja Saad — tribute site

Static website for Natasja Saad. It has the latest news, biography, music, gallery, shows, the foundation, a contact page, and a small shop. It was migrated from Wix and has no backend. The cart is kept in the visitor's browser, and checkout and contact open the visitor's email app.

Live site: <https://natasja.pages.dev>

## Files

All site files live in `public/`:

- `*.html` — one page per section, plus the product and checkout pages
- `styles.css`, `app.js` — shared styling and behaviour
- `data/` — editable content: `site.json` (email addresses and links), `products.json`, and `content.json`
- `images/` — photos and product images
- `_headers` — cache and security headers for Cloudflare Pages

`wrangler.jsonc` holds the Cloudflare Pages settings (project `natasja`, output folder `public`).

## Preview locally

You need Node.js. From the project root, run:

```sh
npx wrangler pages dev public
```

Open the address it prints (usually <http://localhost:8788>).

## Deploy to Cloudflare Pages

You need access to the `natasja` project in Cloudflare. From the project root, run:

```sh
npx wrangler pages deploy public --project-name natasja --branch main
```

Wrangler asks you to log in to Cloudflare the first time. When the upload ends, the site is live at <https://natasja.pages.dev>.
