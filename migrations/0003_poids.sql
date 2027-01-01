-- Poids d'un article emballé, en grammes. À ajuster sur la balance avant l'ouverture des ventes.
ALTER TABLE orders ADD COLUMN weight_grams INTEGER;
ALTER TABLE variants ADD COLUMN weight_grams INTEGER NOT NULL DEFAULT 0;
UPDATE variants SET weight_grams = 1000 WHERE product = 'tapis';
UPDATE variants SET weight_grams = 200 WHERE product = 'tote';
