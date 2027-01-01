-- Paiement PayPal direct (commande en attente) et poids pesés par la boutique.
ALTER TABLE orders ADD COLUMN paypal INTEGER NOT NULL DEFAULT 0;
UPDATE variants SET weight_grams = 780 WHERE product = 'tapis';
UPDATE variants SET weight_grams = 200 WHERE product = 'tote';
