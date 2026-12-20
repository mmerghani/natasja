// GET /api/shop/config — public shop settings (no secrets).

import { json } from "../../_lib/http.js";
import { loadSettings } from "../../_lib/settings.js";

export async function onRequestGet({ env }) {
  const s = await loadSettings(env.DB);
  return json(
    {
      currency: s.currency,
      currencyLabel: s.currency_label,
      shippingFlatOre: Number(s.shipping_flat_ore),
      freeShippingThresholdOre: Number(s.free_shipping_threshold_ore),
      lowStockThreshold: Number(s.low_stock_threshold),
      maxQtyPerItem: Number(s.max_qty_per_item),
      shopOpen: Boolean(s.shop_open),
      turnstileSiteKey: env.TURNSTILE_SITE_KEY || "",
    },
    200,
    { "Cache-Control": "public, max-age=60, s-maxage=60" }
  );
}
