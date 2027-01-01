-- Produits ajoutés depuis l'admin, favoris, alertes de retour en stock et mot de passe oublié.
-- SQLite ne modifie pas une contrainte : variants et order_items sont reconstruites.
CREATE TABLE variants_new (
  id           TEXT PRIMARY KEY,
  product      TEXT NOT NULL CHECK (product IN ('tapis','tote','autre')),
  name         TEXT NOT NULL,
  price_cents  INTEGER NOT NULL CHECK (price_cents >= 0),
  stock        INTEGER NOT NULL CHECK (stock >= 0),
  active       INTEGER NOT NULL DEFAULT 1,
  weight_grams INTEGER NOT NULL DEFAULT 0,
  description  TEXT NOT NULL DEFAULT '',
  images       TEXT NOT NULL DEFAULT '[]',
  deleted      INTEGER NOT NULL DEFAULT 0
);
INSERT INTO variants_new (id, product, name, price_cents, stock, active, weight_grams)
  SELECT id, product, name, price_cents, stock, active, weight_grams FROM variants ORDER BY rowid;
CREATE TABLE order_items_new (
  order_id   INTEGER NOT NULL REFERENCES orders(id),
  variant_id TEXT NOT NULL REFERENCES variants_new(id),
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  unit_cents INTEGER NOT NULL,
  gift_box   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (order_id, variant_id, gift_box)
);
INSERT INTO order_items_new SELECT order_id, variant_id, quantity, unit_cents, gift_box FROM order_items;
DROP TABLE order_items;
DROP TABLE variants;
ALTER TABLE variants_new RENAME TO variants;
ALTER TABLE order_items_new RENAME TO order_items;

-- Photos des produits ajoutés (JPEG réduit par l'appli admin, en base64).
CREATE TABLE images (
  id   TEXT PRIMARY KEY,
  data TEXT NOT NULL
);
-- « Prévenez-moi » : effacé dès que l'e-mail est parti.
CREATE TABLE alerts (
  variant_id TEXT NOT NULL,
  email      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (variant_id, email)
);
-- Liens « mot de passe oublié » : valables une heure, une seule fois.
CREATE TABLE resets (
  token_hash  TEXT PRIMARY KEY,
  customer_id INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
ALTER TABLE customers ADD COLUMN favorites TEXT NOT NULL DEFAULT '[]';
