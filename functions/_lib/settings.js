// Shop settings stored in the D1 `settings` table as JSON values.

export const DEFAULT_SETTINGS = {
  currency: "DKK",
  currency_label: "kr",
  shipping_flat_ore: 4900,
  free_shipping_threshold_ore: 60000,
  low_stock_threshold: 3,
  max_qty_per_item: 10,
  notify_email: "nadirjrsaad@gmail.com",
  shop_open: true,
};

export async function loadSettings(db) {
  const out = { ...DEFAULT_SETTINGS };
  try {
    const { results } = await db.prepare("SELECT key, value FROM settings").all();
    for (const row of results || []) {
      if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, row.key)) {
        try {
          out[row.key] = JSON.parse(row.value);
        } catch {
          // keep default when a stored value is not valid JSON
        }
      }
    }
  } catch (err) {
    console.error("loadSettings failed", err);
  }
  return out;
}

export async function writeSetting(db, key, value) {
  await db
    .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .bind(key, JSON.stringify(value))
    .run();
}

export async function writeSettings(db, entries) {
  const stmts = Object.entries(entries).map(([key, value]) =>
    db
      .prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(key, JSON.stringify(value))
  );
  if (stmts.length) await db.batch(stmts);
}
