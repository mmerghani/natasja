// GET /api/shop/products — public catalogue with live stock.

import { json, imageUrl } from "../../_lib/http.js";
import { loadSettings } from "../../_lib/settings.js";
import { sweepExpiredHolds } from "../../_lib/stock.js";

export async function onRequestGet({ env }) {
  const db = env.DB;
  await sweepExpiredHolds(db);
  const settings = await loadSettings(db);

  const { results: products } = await db
    .prepare("SELECT * FROM products WHERE active = 1 ORDER BY sort_order ASC, id ASC")
    .all();
  const { results: variants } = await db
    .prepare(
      `SELECT pv.* FROM product_variants pv
       JOIN products p ON p.id = pv.product_id
       WHERE pv.active = 1 AND p.active = 1
       ORDER BY pv.sort_order ASC, pv.id ASC`
    )
    .all();

  const byProduct = new Map();
  for (const v of variants || []) {
    if (!byProduct.has(v.product_id)) byProduct.set(v.product_id, []);
    byProduct.get(v.product_id).push({
      id: v.id,
      label: v.label,
      stock: Number(v.stock || 0),
      sku: v.sku || null,
    });
  }

  const mapped = (products || []).map((p) => {
    const vs = byProduct.get(p.id) || [];
    const totalStock = vs.reduce((sum, v) => sum + v.stock, 0);
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      description: p.description || "",
      category: p.category || "",
      badge: p.badge || null,
      priceOre: Number(p.price_ore),
      compareAtPriceOre: p.compare_at_price_ore === null || p.compare_at_price_ore === undefined ? null : Number(p.compare_at_price_ore),
      imageUrl: imageUrl(p.image_key),
      inStock: totalStock > 0,
      totalStock,
      variants: vs,
    };
  });

  return json({
    currency: settings.currency,
    currencyLabel: settings.currency_label,
    lowStockThreshold: Number(settings.low_stock_threshold),
    maxQtyPerItem: Number(settings.max_qty_per_item),
    shopOpen: Boolean(settings.shop_open),
    products: mapped,
  });
}
