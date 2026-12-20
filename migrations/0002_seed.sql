-- Seed the current shop catalogue with DKK prices.
-- Every variant starts with test stock 10 so the shop and card checkout can be tested.
-- Set real stock counts in the admin before the live launch.

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('release-album', 'Release Album', 'Album release from Natasja.', 'Music', NULL, 6900, NULL, '/images/products/release-album.jpg', 1, 10, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('i-danmark-er-jag-født', 'I Danmark Er Jag Født Album', 'Album release from Natasja.', 'Music', NULL, 6900, NULL, '/images/products/i-danmark-er-jag-født.jpg', 1, 20, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('shooting-star-album', 'Shooting Star Album', 'Album release from Natasja.', 'Music', 'Best Seller', 6900, NULL, '/images/products/shooting-star-album.jpg', 1, 30, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('legacy', 'Legacy LP', 'Legacy on vinyl LP.', 'Music', NULL, 32900, NULL, '/images/products/legacy.jpg', 1, 40, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('natasja-15-remmemberance', 'Natasja 15 Remembrance', 'T-shirt with the Natasja 15 remembrance print.', 'Apparel', 'New', 13900, NULL, '/images/products/natasja-15-remmemberance.webp', 1, 50, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('natasja-gi-mig-danmark-til-bige', 'Natasja Gi'' Mig Danmark Tilbage', 'T-shirt with the Gi'' Mig Danmark Tilbage print.', 'Apparel', NULL, 13900, NULL, '/images/products/natasja-gi-mig-danmark-til-bige.webp', 1, 60, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('natasja-en-stemme-for-evigt', 'Natasja En Stemme For Evigt', 'T-shirt with the En Stemme For Evigt print.', 'Apparel', NULL, 13900, NULL, '/images/products/natasja-en-stemme-for-evigt.webp', 1, 70, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('natasja-savner-dig', 'Natasja Savner Dig', 'T-shirt with the Savner Dig print.', 'Apparel', NULL, 13900, NULL, '/images/products/natasja-savner-dig.webp', 1, 80, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('i-danmark-er-jeg-født', 'I Danmark Er Jeg Født', 'I Danmark Er Jeg Født release from Natasja.', 'Music', NULL, 13900, NULL, '/images/products/i-danmark-er-jeg-født.jpg', 1, 90, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('natasja-book', 'Natasja Book', 'Om reggaesangeren og sangskriveren Natasja Saads (1974-2007) livsbane fra Islands Brygge over Klampenborg Galopbane og Christianias Pusher Street til den jamaicanske musikscene og alverdens hitlister.', 'Books', NULL, 19900, NULL, '/images/products/natasja-book.jpg', 1, 100, datetime('now'), datetime('now'));

INSERT OR IGNORE INTO products
  (slug, name, description, category, badge, price_ore, compare_at_price_ore, image_key, active, sort_order, created_at, updated_at)
VALUES
  ('natasja-poster', 'Natasja Poster', 'Poster of the painted portrait of Natasja.', 'Art', 'Sale', 12900, 13900, '/images/products/natasja-poster.webp', 1, 110, datetime('now'), datetime('now'));

-- Single-version products (one variant with label NULL, test stock 10).
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, NULL, '364215376135191', 10, 0, 1 FROM products WHERE slug = 'release-album'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id);

INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, NULL, '364215375135191', 10, 0, 1 FROM products WHERE slug = 'i-danmark-er-jag-født'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id);

INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, NULL, '364115376135191', 10, 0, 1 FROM products WHERE slug = 'shooting-star-album'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id);

INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, NULL, '217537123517253', 10, 0, 1 FROM products WHERE slug = 'legacy'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id);

INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, NULL, '126351351935', 10, 0, 1 FROM products WHERE slug = 'natasja-book'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id);

INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, NULL, '671253175371', 10, 0, 1 FROM products WHERE slug = 'natasja-poster'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id);

-- Sized products: S, M, L, XL, XXL, each with test stock 10.
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'S', '366615376135191-S', 10, 1, 1 FROM products WHERE slug = 'natasja-15-remmemberance'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'S');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'M', '366615376135191-M', 10, 2, 1 FROM products WHERE slug = 'natasja-15-remmemberance'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'M');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'L', '366615376135191-L', 10, 3, 1 FROM products WHERE slug = 'natasja-15-remmemberance'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'L');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XL', '366615376135191-XL', 10, 4, 1 FROM products WHERE slug = 'natasja-15-remmemberance'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XL');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XXL', '366615376135191-XXL', 10, 5, 1 FROM products WHERE slug = 'natasja-15-remmemberance'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XXL');

INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'S', '36523641234523-S', 10, 1, 1 FROM products WHERE slug = 'natasja-gi-mig-danmark-til-bige'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'S');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'M', '36523641234523-M', 10, 2, 1 FROM products WHERE slug = 'natasja-gi-mig-danmark-til-bige'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'M');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'L', '36523641234523-L', 10, 3, 1 FROM products WHERE slug = 'natasja-gi-mig-danmark-til-bige'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'L');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XL', '36523641234523-XL', 10, 4, 1 FROM products WHERE slug = 'natasja-gi-mig-danmark-til-bige'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XL');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XXL', '36523641234523-XXL', 10, 5, 1 FROM products WHERE slug = 'natasja-gi-mig-danmark-til-bige'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XXL');

INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'S', '364215376135199-S', 10, 1, 1 FROM products WHERE slug = 'natasja-en-stemme-for-evigt'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'S');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'M', '364215376135199-M', 10, 2, 1 FROM products WHERE slug = 'natasja-en-stemme-for-evigt'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'M');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'L', '364215376135199-L', 10, 3, 1 FROM products WHERE slug = 'natasja-en-stemme-for-evigt'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'L');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XL', '364215376135199-XL', 10, 4, 1 FROM products WHERE slug = 'natasja-en-stemme-for-evigt'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XL');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XXL', '364215376135199-XXL', 10, 5, 1 FROM products WHERE slug = 'natasja-en-stemme-for-evigt'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XXL');

INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'S', '632835642834572-S', 10, 1, 1 FROM products WHERE slug = 'natasja-savner-dig'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'S');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'M', '632835642834572-M', 10, 2, 1 FROM products WHERE slug = 'natasja-savner-dig'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'M');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'L', '632835642834572-L', 10, 3, 1 FROM products WHERE slug = 'natasja-savner-dig'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'L');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XL', '632835642834572-XL', 10, 4, 1 FROM products WHERE slug = 'natasja-savner-dig'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XL');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XXL', '632835642834572-XXL', 10, 5, 1 FROM products WHERE slug = 'natasja-savner-dig'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XXL');

INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'S', '284215376135191-S', 10, 1, 1 FROM products WHERE slug = 'i-danmark-er-jeg-født'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'S');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'M', '284215376135191-M', 10, 2, 1 FROM products WHERE slug = 'i-danmark-er-jeg-født'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'M');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'L', '284215376135191-L', 10, 3, 1 FROM products WHERE slug = 'i-danmark-er-jeg-født'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'L');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XL', '284215376135191-XL', 10, 4, 1 FROM products WHERE slug = 'i-danmark-er-jeg-født'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XL');
INSERT OR IGNORE INTO product_variants (product_id, label, sku, stock, sort_order, active)
SELECT id, 'XXL', '284215376135191-XXL', 10, 5, 1 FROM products WHERE slug = 'i-danmark-er-jeg-født'
  AND NOT EXISTS (SELECT 1 FROM product_variants pv WHERE pv.product_id = products.id AND pv.label = 'XXL');
