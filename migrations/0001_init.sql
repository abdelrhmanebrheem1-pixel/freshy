-- Freshy | الجداول الأساسية

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- الصور تُخزَّن داخل D1 (base64) ليبقى المشروع على D1 فقط
CREATE TABLE IF NOT EXISTS images (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  mime       TEXT NOT NULL,
  data       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT NOT NULL,
  image_id   INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price       REAL NOT NULL CHECK (price >= 0),
  unit        TEXT NOT NULL DEFAULT 'kg' CHECK (unit IN ('kg','half_kg','piece','box')),
  image_id    INTEGER,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS offers (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  title            TEXT NOT NULL DEFAULT '',
  product_id       INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  discount_percent REAL NOT NULL CHECK (discount_percent > 0 AND discount_percent <= 95),
  ends_at          TEXT,
  active           INTEGER NOT NULL DEFAULT 1,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  phone         TEXT NOT NULL,
  address       TEXT NOT NULL,
  notes         TEXT NOT NULL DEFAULT '',
  items         TEXT NOT NULL,
  subtotal      REAL NOT NULL,
  delivery_fee  REAL NOT NULL DEFAULT 0,
  total         REAL NOT NULL,
  status        TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','preparing','delivering','completed','cancelled')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT NOT NULL,
  at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_products_cat    ON products(category_id, active);
CREATE INDEX IF NOT EXISTS idx_offers_product  ON offers(product_id, active);
CREATE INDEX IF NOT EXISTS idx_orders_created  ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_phone    ON orders(phone);
CREATE INDEX IF NOT EXISTS idx_login_ip        ON login_attempts(ip, at);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('store_name',        'فريشي Freshy'),
  ('tagline',           'طازة لباب بيتك'),
  ('whatsapp',          ''),
  ('phone',             ''),
  ('address',           ''),
  ('hero_image_id',     ''),
  ('hero_title',        ''),
  ('hero_subtitle',     ''),
  ('announcement',      ''),
  ('delivery_fee',      '0'),
  ('free_delivery_over','0'),
  ('min_order',         '0');

INSERT INTO categories (name, sort_order) VALUES ('خضروات', 1), ('فواكه', 2);
