-- AM Modestya : base Cloudflare D1. Les montants sont en centimes.
CREATE TABLE variants (
  id          TEXT PRIMARY KEY,
  product     TEXT NOT NULL CHECK (product IN ('tapis','tote')),
  name        TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  stock       INTEGER NOT NULL CHECK (stock >= 0),
  active      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE slots (
  id        INTEGER PRIMARY KEY,
  starts_at TEXT NOT NULL,
  capacity  INTEGER NOT NULL DEFAULT 1 CHECK (capacity > 0),
  open      INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE orders (
  id              INTEGER PRIMARY KEY,
  number          TEXT NOT NULL UNIQUE,
  email           TEXT NOT NULL,
  delivery        TEXT NOT NULL CHECK (delivery IN ('relay','pickup')),
  payment         TEXT NOT NULL CHECK (payment IN ('card','cash')),
  status          TEXT NOT NULL CHECK (status IN ('reserved','to_collect','paid','shipped','completed','cancelled')),
  total_cents     INTEGER NOT NULL,
  shipping_cents  INTEGER NOT NULL DEFAULT 0,
  slot_id         INTEGER REFERENCES slots(id),
  slot_status     TEXT CHECK (slot_status IN ('pending','confirmed')),
  relay_point     TEXT,
  tracking_number TEXT,
  stripe_session  TEXT UNIQUE,
  expires_at      TEXT,
  created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (payment = 'card' OR delivery = 'pickup')
);

CREATE TABLE order_items (
  order_id   INTEGER NOT NULL REFERENCES orders(id),
  variant_id TEXT NOT NULL REFERENCES variants(id),
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  unit_cents INTEGER NOT NULL,
  gift_box   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (order_id, variant_id, gift_box)
);

INSERT INTO variants (id, product, name, price_cents, stock) VALUES
  ('tapis-rose',   'tapis', 'Rose',   2900, 45),
  ('tapis-vert',   'tapis', 'Vert',   2900, 30),
  ('tapis-creme',  'tapis', 'Crème',  2900, 30),
  ('tapis-bleu',   'tapis', 'Bleu',   2900, 8),
  ('tapis-violet', 'tapis', 'Violet', 2900, 7),
  ('tote',         'tote',  'Pray about it', 1600, 30);
