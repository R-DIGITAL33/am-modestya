-- Clés de chaque appareil, pour chiffrer le détail de la vente dans la notification.
ALTER TABLE push_subscriptions ADD COLUMN p256dh TEXT;
ALTER TABLE push_subscriptions ADD COLUMN auth TEXT;
-- Visites en cours : un identifiant tiré au hasard, effacé dès que la visite s'arrête.
CREATE TABLE live (
  id      TEXT PRIMARY KEY,
  seen_at INTEGER NOT NULL
);
