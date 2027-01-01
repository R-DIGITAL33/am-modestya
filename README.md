# AM Modestya

Boutique en ligne et appli admin. React + Vite, Cloudflare Workers et D1.

## Lancer en local

```bash
npm install
npm run db:local
npm run dev
```

## Mettre en ligne

```bash
npx wrangler login
npx wrangler d1 create am-modestya   # copier database_id dans wrangler.jsonc
npm run db:remote
npm run deploy
```

Ne jamais ajouter de clé Stripe ou Mondial Relay au dépôt : utiliser `npx wrangler secret put NOM`.

## Ouvrir le paiement (Stripe, carte et Apple Pay)

1. Dans Stripe, en mode test : créer un webhook vers `https://<adresse du site>/api/stripe/webhook`
   avec les événements `checkout.session.completed` et `checkout.session.expired`.
2. Dans Cloudflare (Workers, am-modestya, Settings, Variables and Secrets), ajouter en **Secret** :
   `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET`.
3. Renseigner `SHIPPING_GRID` dans `wrangler.jsonc` : la grille Mondial Relay, par paliers
   `poids max en grammes:prix en centimes`, par exemple `"1000:490,2000:590,3000:690"`.
   Les frais affichés sont ceux de Mondial Relay, sans marge. `PACKAGING_GRAMS` ajoute le
   poids du carton. Le poids de chaque article se règle dans la table `variants`
   (`weight_grams`), à peser avant l'ouverture des ventes.
4. Faire un achat avec la carte de test `4242 4242 4242 4242`, puis passer aux clés réelles.

Apple Pay s'affiche automatiquement sur la page de paiement Stripe, sur les appareils Apple compatibles.
