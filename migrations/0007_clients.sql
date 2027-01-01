-- Suivi de préparation, code promo, comptes clients et newsletter.
ALTER TABLE orders ADD COLUMN prepared_at TEXT;
ALTER TABLE orders ADD COLUMN customer_id INTEGER;
ALTER TABLE orders ADD COLUMN promo TEXT;
ALTER TABLE orders ADD COLUMN discount_cents INTEGER NOT NULL DEFAULT 0;

CREATE TABLE customers (
  id            INTEGER PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt          TEXT NOT NULL,
  profile       TEXT,
  fails         INTEGER NOT NULL DEFAULT 0,
  locked_until  INTEGER,
  created_at    TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  customer_id INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE TABLE subscribers (
  email      TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
