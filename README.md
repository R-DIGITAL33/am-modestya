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
3. Les tarifs d'envoi sont dans `wrangler.jsonc` (`SHIPPING_GRID` pour le point relais,
   `HOME_GRID` pour le domicile) : tarifs Mondial Relay, sans marge (point relais : tarifs pro HT x 1,2, à revoir
   si la boutique passe 10 colis par mois). Les poids sont
   dans la table `variants`, la boîte cadeau dans `src/cart.js`, le carton dans `PACKAGING_GRAMS`.
4. Faire un achat avec la carte de test `4242 4242 4242 4242`, puis passer aux clés réelles.

Apple Pay s'affiche automatiquement sur la page de paiement Stripe, sur les appareils Apple compatibles.

## Bordereaux Mondial Relay

À ajouter dans Cloudflare, tous en type **Secret** (une variable en clair serait effacée au déploiement) :

| Nom | Où le trouver |
| --- | --- |
| `MR_ENSEIGNE`, `MR_PRIVATE_KEY` | espace Mondial Relay Connect, paramètres de l'API 1 (liste des points relais) |
| `MR_API_LOGIN`, `MR_API_PASSWORD`, `MR_CUSTOMER_ID` | Connect, « Configuration des API », version 2 (bordereaux) |
| `SENDER_NAME`, `SENDER_STREET`, `SENDER_POSTCODE`, `SENDER_CITY`, `SENDER_PHONE`, `SENDER_EMAIL` | adresse d'expédition |
| `ADMIN_PASSWORD` | à choisir, long : il ouvre la page `/admin` |

Dès qu'une commande est payée, le bordereau est créé et facturé sur le compte Mondial Relay ;
il s'imprime depuis `/admin`. Format A4 par défaut, `MR_LABEL_FORMAT=10x15` pour une imprimante
à étiquettes. Pour un essai sans facturation, `MR_API_URL=https://connect-api-sandbox.mondialrelay.com/api/shipment`.

## Appli admin (`/admin`)

Commandes, stock, prix, visibilité des articles, statistiques et tunnel d'achat (compteurs
anonymes, seulement après accord dans le bandeau). « Activer le son et les notifications » enregistre l'appareil : la
notification part quand Stripe confirme un paiement. Sur iPhone (iOS 16.4 ou plus), ajouter
d'abord la page à l'écran d'accueil et l'ouvrir depuis l'icône.

## Clientes, offres et PayPal

- `/compte` : inscription, connexion, historique des commandes, profil (dont date de naissance),
  changement d'e-mail et de mot de passe, favoris. La newsletter ne s'envoie pas depuis le site
  (les adresses se copient depuis l'onglet Clients de l'admin).
- Tote bag offert dès 85 € d'articles (avant réduction, hors livraison), dans la limite du stock.
- Codes promo : à créer et supprimer dans l'onglet Promos de l'admin (pourcentage sur les articles,
  une fois par e-mail ou sans limite).
- PayPal direct (`PAYPAL_ME` dans `wrangler.jsonc`) : la commande est réservée « en attente »,
  la cliente paie sur PayPal avec son numéro de commande. La boutique vérifie le montant sur PayPal
  puis appuie sur « Paiement PayPal reçu » (ou « Annuler », qui rend le stock). Rien n'est automatique.
- Dans le panier, « Créer mon compte » (coché) inscrit la cliente avec ses coordonnées. Une commande
  passée sans compte se rattache ensuite avec son numéro et le même e-mail.
- L'application PayPal peut ignorer le montant d'un lien PayPal.Me : la page l'affiche à recopier.
- Supprimer une commande, un compte ou une adresse de newsletter est définitif (confirmation demandée).
- Poids : tapis 780 g, avec boîte 960 g, tote bag 200 g, plus `PACKAGING_GRAMS` pour le carton.

## E-mails automatiques (Resend)

1. Sur resend.com : ajouter le domaine `ammodestya.com` (statut « Verified »), créer une clé d'API.
2. Dans Cloudflare (Settings, Variables and Secrets), ajouter en **Secret** `RESEND_API_KEY`. Jamais dans le dépôt.
3. Dans `/admin`, « Vérifier les réglages » doit afficher « E-mails automatiques ✅ ».

Envoyés : commande enregistrée, paiement PayPal reçu, colis expédié, créneau validé, retour en
stock, mot de passe oublié. Expéditeur et adresse de réponse : `MAIL_FROM` et `MAIL_REPLY_TO`
dans `wrangler.jsonc`. Offre gratuite Resend : 100 e-mails par jour.

## Produits ajoutés

Dans `/admin`, onglet « Stock » : « Ajouter un produit » (nom, description, prix, stock, poids,
1 à 4 photos réduites automatiquement, gardées dans D1). La boîte cadeau reste réservée aux tapis.

## Mise à jour de la base

La base en ligne doit recevoir les nouvelles migrations avant le nouveau code. Dans Cloudflare
(am-modestya, Settings, Build), « Deploy command » :

```
npx wrangler d1 migrations apply DB --remote && npx wrangler deploy
```

## Retrait à Bordeaux

Les créneaux se créent dans `/admin`, onglet « Créneaux » : du … au …, les jours de la semaine, une plage « de … à … » et le nombre de commandes par jour. Tant qu'il n'y en a pas, le retrait
reste possible (créneau convenu ensuite) mais le paiement en espèces n'est pas proposé. En
espèces : 5 articles par commande et 2 réservations en attente par personne au plus. « Annuler »
remet le stock ; une commande payée par carte se rembourse depuis Stripe.

## Compte à rebours (avant l'ouverture)

`/annonce` (public) : page animée à filmer pour annoncer le site en story. Un toucher lance l'animation.

Jusqu'à la date `OUVERTURE` (dans `wrangler.jsonc`), le public ne voit que `public/bientot.html`. Pour voir la boutique et l'admin : adresse du site suivie de `/coulisses`, puis le mot de passe de l'admin (une fois par appareil, valable 90 jours). `/coulisses/essai` rejoue l'animation, `/coulisses/sortir` déconnecte pour revoir le site comme le public. À la date prévue, la boutique s'ouvre toute seule à la même adresse.
