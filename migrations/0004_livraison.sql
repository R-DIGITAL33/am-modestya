-- Livraison à domicile, point relais choisi, adresse et bordereau Mondial Relay.
-- SQLite ne modifie pas une contrainte : les deux tables de commandes sont reconstruites.
CREATE TABLE orders_new (
  id              INTEGER PRIMARY KEY,
  number          TEXT NOT NULL UNIQUE,
  email           TEXT NOT NULL,
  delivery        TEXT NOT NULL CHECK (delivery IN ('relay','home','pickup')),
  payment         TEXT NOT NULL CHECK (payment IN ('card','cash')),
  status          TEXT NOT NULL CHECK (status IN ('reserved','to_collect','paid','shipped','completed','cancelled')),
  total_cents     INTEGER NOT NULL,
  shipping_cents  INTEGER NOT NULL DEFAULT 0,
  slot_id         INTEGER REFERENCES slots(id),
  slot_status     TEXT CHECK (slot_status IN ('pending','confirmed')),
  relay_point     TEXT,
  relay_id        TEXT,
  tracking_number TEXT,
  label_url       TEXT,
  label_state     TEXT CHECK (label_state IN ('pending','done','error')),
  label_error     TEXT,
  label_at        TEXT,
  customer_name   TEXT,
  street          TEXT,
  postcode        TEXT,
  city            TEXT,
  stripe_session  TEXT UNIQUE,
  expires_at      TEXT,
  created_at      TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  phone           TEXT,
  weight_grams    INTEGER,
  CHECK (payment = 'card' OR delivery = 'pickup')
);
INSERT INTO orders_new (id, number, email, delivery, payment, status, total_cents, shipping_cents, slot_id, slot_status, relay_point, tracking_number, stripe_session, expires_at, created_at, phone, weight_grams)
  SELECT id, number, email, delivery, payment, status, total_cents, shipping_cents, slot_id, slot_status, relay_point, tracking_number, stripe_session, expires_at, created_at, phone, weight_grams FROM orders;
CREATE TABLE order_items_new (
  order_id   INTEGER NOT NULL REFERENCES orders_new(id),
  variant_id TEXT NOT NULL REFERENCES variants(id),
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  unit_cents INTEGER NOT NULL,
  gift_box   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (order_id, variant_id, gift_box)
);
INSERT INTO order_items_new SELECT order_id, variant_id, quantity, unit_cents, gift_box FROM order_items;
DROP TABLE order_items;
DROP TABLE orders;
ALTER TABLE orders_new RENAME TO orders;
ALTER TABLE order_items_new RENAME TO order_items;

-- Tapis 900 g, tote bag 200 g (à vérifier sur la balance). La boîte et le carton sont comptés à part.
UPDATE variants SET weight_grams = 900 WHERE product = 'tapis';
UPDATE variants SET weight_grams = 200 WHERE product = 'tote';
