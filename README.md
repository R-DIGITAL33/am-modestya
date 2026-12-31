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
