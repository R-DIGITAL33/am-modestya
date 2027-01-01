-- Compteurs anonymes du tunnel d'achat (aucune donnée sur les visiteuses).
CREATE TABLE events (
  day   TEXT NOT NULL,
  type  TEXT NOT NULL CHECK (type IN ('visit','cart','checkout')),
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, type)
);
-- Appareils qui reçoivent la notification de vente.
CREATE TABLE push_subscriptions (
  endpoint   TEXT PRIMARY KEY,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Réglages internes (clé de signature des notifications).
CREATE TABLE settings (
  name  TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
