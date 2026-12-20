-- Natasja Saad shop schema (D1 / SQLite)

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,
  badge TEXT,
  price_ore INTEGER NOT NULL CHECK (price_ore >= 0),
  compare_at_price_ore INTEGER NULL,
  image_key TEXT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_variants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  label TEXT NULL,
  sku TEXT NULL,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (product_id, label)
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stripe_session_id TEXT UNIQUE NULL,
  stripe_payment_intent TEXT NULL,
  email TEXT NULL,
  name TEXT NULL,
  shipping_json TEXT NULL,
  currency TEXT NOT NULL DEFAULT 'DKK',
  subtotal_ore INTEGER NOT NULL,
  shipping_ore INTEGER NOT NULL,
  tax_ore INTEGER NULL,
  total_ore INTEGER NOT NULL,
  amount_paid_ore INTEGER NULL,
  amount_refunded_ore INTEGER NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'paid', 'expired', 'failed', 'refunded')),
  fulfillment_status TEXT NOT NULL DEFAULT 'unfulfilled'
    CHECK (fulfillment_status IN ('unfulfilled', 'shipped')),
  needs_attention INTEGER NOT NULL DEFAULT 0,
  restocked_at TEXT NULL,
  hold_expires_at TEXT NULL,
  note TEXT NULL,
  created_at TEXT NOT NULL,
  paid_at TEXT NULL,
  shipped_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NULL,
  variant_id INTEGER NULL,
  name TEXT NOT NULL,
  variant_label TEXT NULL,
  sku TEXT NULL,
  unit_price_ore INTEGER NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  line_total_ore INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  detail TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stripe_events (
  event_id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stats_daily (
  day TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('page', 'product')),
  key TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, key)
);

CREATE TABLE IF NOT EXISTS admin_login_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(payment_status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_session ON orders(stripe_session_id);
CREATE INDEX IF NOT EXISTS idx_orders_payment_intent ON orders(stripe_payment_intent);
CREATE INDEX IF NOT EXISTS idx_orders_hold ON orders(payment_status, hold_expires_at);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items(product_id);
CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_products_active_sort ON products(active, sort_order);
CREATE INDEX IF NOT EXISTS idx_stats_day ON stats_daily(day);
CREATE INDEX IF NOT EXISTS idx_login_codes_email ON admin_login_codes(email, created_at);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('currency', '"DKK"'),
  ('currency_label', '"kr"'),
  ('shipping_flat_ore', '4900'),
  ('free_shipping_threshold_ore', '60000'),
  ('low_stock_threshold', '3'),
  ('max_qty_per_item', '10'),
  ('notify_email', '"nadirjrsaad@gmail.com"'),
  ('shop_open', 'true');
