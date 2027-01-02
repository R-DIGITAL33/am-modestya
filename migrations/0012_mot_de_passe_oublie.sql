-- Liens « mot de passe oublié » : valables une heure, une seule fois.
CREATE TABLE resets (
  token_hash  TEXT PRIMARY KEY,
  customer_id INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
