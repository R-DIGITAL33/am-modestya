import { paypalLink } from './paypal.js';
import { useEffect, useState } from 'react';
import { RUGS, addedPhotos, euros, stockText } from './data.js';
import { ProductSheet } from './ProductSheet.jsx';
import { Rug3D } from './Rug3D.jsx';
import { GiftBox3D } from './GiftBox3D.jsx';
import { Gallery } from './Gallery.jsx';
import { ToteView } from './ToteView.jsx';
import { AddButton, BuyActions, GiftToggle, Heart, Restock, Swatches } from './Buy.jsx';
import { canAdd } from './cart.js';
import { Link } from './router.jsx';

export function Home({ shop }) {
  const { find, cart, add, buy, color, setColor, favs, mail } = shop;
  const [gift, setGift] = useState(false);
  // Un article masqué dans l'appli admin disparaît du site.
  const rugs = shop.loaded ? RUGS.filter((r) => find(r.id)) : RUGS;
  const look = rugs.find((r) => r.id === color) ?? rugs[0] ?? RUGS[0];
  const rug = find(look.id);
  // Sur téléphone, le bouton est sous le tapis : on remonte pour voir la boîte se préparer.
  const toggleGift = (on) => {
    setGift(on);
    if (on && scrollY > 40) scrollTo({ top: 0, behavior: 'smooth' });
  };
  const tote = find('tote');
  return (
    <>
      <section className="hero" style={{ backgroundColor: look.stage }}>
        <div className="show">
          {gift ? <GiftBox3D key={look.id} rug={look} /> : <Rug3D rug={look} />}
          <Heart id={look.id} name={`le tapis ${look.name.toLowerCase()}`} favs={favs} />
          <p className="tip">{gift ? 'Votre tapis, prêt à offrir' : 'Glissez pour le faire tourner à 360°'}</p>
        </div>
        <div className="panel">
          <h1>Tapis de prière brodé</h1>
          <p>Fleurs brodées, couche épaisse et douce, finitions à franges.</p>
          <Swatches rugs={rugs} value={look.id} onChange={setColor} />
          <BuyActions product={rug} cart={cart} mail={mail} onAdd={() => add(rug, gift)} onBuy={() => buy(rug, gift)} />
          <GiftToggle on={gift} onChange={toggleGift} rug={look} />
        </div>
      </section>

      {(tote || !shop.loaded) && <section className="split">
        <ToteView />
        <div>
          <h2>Le tote bag Pray about it</h2>
          <p>Un grand format pour vos essentiels : 54 cm sur 35, anses de 30 cm.</p>
          <p className="price"><span>{tote ? euros(tote.price_cents) : '16 €'}</span><em>{stockText(tote)}</em></p>
          {mail && tote?.stock === 0 ? <Restock id={tote.id} /> : (
            <div className="actions">
              <button className="btn" disabled={!tote || !canAdd(cart, tote)} onClick={() => buy(tote)}>Acheter maintenant</button>
              <AddButton product={tote} cart={cart} onAdd={() => add(tote)} />
            </div>
          )}
        </div>
      </section>}

      <section className="page narrow sheet">
        <h2>Le tapis dans le détail</h2>
        <ProductSheet />
      </section>

      <section className="services">
        <div><h3>Point relais</h3><p>Envoi avec Mondial Relay.</p></div>
        <div><h3>Retrait à Bordeaux</h3><p>Sans frais d’envoi.</p></div>
        <div><h3>Boîte cadeau</h3><p>En option sur les tapis.</p></div>
      </section>
    </>
  );
}

function Card({ id, shop, title, rug }) {
  const { find, cart, add, buy, favs, mail } = shop;
  const [gift, setGift] = useState(false);
  const p = find(id);
  const boxShot = gift && !!rug?.box;
  const added = p?.product === 'autre';
  return (
    <article className="card" id={id}>
      <div className="shot">
        {rug ? <Gallery key={String(boxShot)} photos={boxShot ? [rug.box, ...rug.photos] : rug.photos} /> : added ? <Gallery photos={addedPhotos(p)} /> : <ToteView />}
        <Heart id={id} name={title} favs={favs} />
      </div>
      <h2>{title}</h2>
      {added && p.description && <p className="desc">{p.description}</p>}
      <BuyActions product={p} cart={cart} mail={mail} onAdd={() => add(p, gift)} onBuy={() => buy(p, gift)} />
      {rug && <GiftToggle on={gift} onChange={setGift} rug={rug} />}
      {rug && <details><summary>Fiche produit</summary><ProductSheet /></details>}
    </article>
  );
}

// Les articles du catalogue : les tapis, le tote bag, puis ceux ajoutés depuis l'admin.
const catalogue = (shop) => [
  ...RUGS.filter((r) => !shop.loaded || shop.find(r.id)).map((r) => ({ id: r.id, title: `Tapis de prière floral ${r.name.toLowerCase()}`, rug: r })),
  ...(!shop.loaded || shop.find('tote') ? [{ id: 'tote', title: 'Tote bag Pray about it' }] : []),
  ...shop.products.filter((p) => p.product === 'autre').map((p) => ({ id: p.id, title: p.name })),
];
const cards = (list, shop) => <div className="grid">{list.map((c) => <Card key={c.id} shop={shop} {...c} />)}</div>;

export function Catalogue({ shop }) {
  // Un lien « de retour en stock » mène à l'article : il n'existe qu'une fois le catalogue chargé.
  useEffect(() => {
    if (shop.loaded && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, [shop.loaded]);
  return (
    <section className="page">
      <h1>Catalogue</h1>
      {cards(catalogue(shop), shop)}
    </section>
  );
}

export function Favorites({ shop }) {
  const list = catalogue(shop).filter((c) => shop.favs.has(c.id));
  return (
    <section className="page">
      <h1>Mes favoris</h1>
      {list.length ? cards(list, shop) : (
        <div className="center">
          <p>Aucun favori pour le moment. Touchez le cœur d’un article pour le retrouver ici.</p>
          <Link className="btn" to="/catalogue">Voir le catalogue</Link>
        </div>
      )}
      {list.length > 0 && !shop.favs.linked() && <p className="center note"><Link className="link" to="/compte">Connectez-vous</Link> pour les retrouver sur tous vos appareils.</p>}
    </section>
  );
}

const STORY = [
  ['Deux sœurs jumelles', 'Même si vous pourriez croire qu’il n’y a qu’une seule personne derrière le compte, nous sommes deux.', 'duo', 'Deux tapis, rose et vert, posés côte à côte'],
  ['Du vêtement à la prière', 'À l’origine, AMMODESTYA était dédiée aux vêtements. Puis nous avons changé de direction pour nous consacrer à la création de tote bags et à de magnifiques tapis de prière.', 'pile', 'Quatre tapis roulés et empilés'],
  ['Un espace pour la femme musulmane', 'Des pièces qui l’accompagnent au quotidien, et des rappels autour de notre belle religion.', 'tote-2', 'Le tote bag sur un fauteuil, devant des livres'],
];

export function About() {
  return (
    <section className="page">
      <h1>Qui sommes-nous</h1>
      {STORY.map(([title, text, img, alt]) => (
        <div className="split" key={title}>
          <img src={`/img/${img}.webp`} alt={alt} />
          <div><h2>{title}</h2><p>{text}</p></div>
        </div>
      ))}
      <p className="thanks">Merci d’être de plus en plus nombreuses à faire partie de cette aventure.</p>
      <p className="center"><Link className="btn" to="/catalogue">Voir le catalogue</Link></p>
    </section>
  );
}

export function Faq({ shop }) {
  const { grid, payments } = shop;
  const questions = [
    ['Comment payer ?', payments ? 'Par carte bancaire, Apple Pay ou Google Pay sur la page sécurisée de Stripe, ou par PayPal avec votre numéro de commande. Apple Pay s’affiche sur les appareils Apple qui l’ont activé.' : 'Le paiement en ligne par carte bancaire ou Apple Pay ouvre bientôt.'],
    ['Combien coûte la livraison ?', `Les colis partent avec Mondial Relay, en point relais ou à votre domicile. Les frais suivent le tarif de Mondial Relay selon le poids du colis, sans marge de notre part${grid ? ` : à partir de ${euros(grid[0][1])}` : ''}. Le montant exact s’affiche dans le panier, avant le paiement.`],
    ['Comment choisir mon point relais ?', 'Saisissez votre code postal dans le panier : les points relais les plus proches vous sont proposés.'],
    ['Puis-je retirer ma commande à Bordeaux ?', 'Oui, sans frais d’envoi. Choisissez un créneau dans le panier, puis payez par carte en ligne ou en espèces au retrait. Nous vous confirmons le lieu.'],
    ['Y a-t-il un cadeau ?', 'Un tote bag est offert dès 85 € d’articles, dans la limite du stock.'],
    ['La boîte cadeau est-elle disponible pour tous les articles ?', 'Elle est proposée en option sur les tapis, pour 4 €.'],
    ['Quelles sont les dimensions du tapis ?', '120 cm sur 70 cm.'],
    ['Comment entretenir le tapis ?', 'À la main ou en machine, à 30 °C maximum.'],
    ['Quelles sont les dimensions du tote bag ?', '54 cm de largeur, 35 cm de hauteur et des anses de 30 cm.'],
    ['Comment vous contacter ?', 'En message privé sur Instagram, @am.modestya.'],
  ];
  return (
    <section className="page narrow">
      <h1>Questions fréquentes</h1>
      {questions.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
    </section>
  );
}

// Commande PayPal : réservée, la cliente envoie le paiement avec son numéro de commande.
function PayPalSteps({ number, name, cents }) {
  const [copied, setCopied] = useState('');
  const amount = (cents / 100).toFixed(2).replace('.', ',');
  const copy = (text, what) => navigator.clipboard?.writeText(text).then(() => setCopied(what), () => {});
  return (
    <section className="page narrow center paypal-steps">
      <h1>Plus qu’à payer sur PayPal</h1>
      <p>Vos articles sont réservés. Votre commande sera validée dès que nous aurons reçu votre paiement.</p>
      <div className="number">
        <span>Votre numéro de commande</span>
        <b>{number}</b>
        <button type="button" className="link" onClick={() => copy(number, 'number')}>{copied === 'number' ? 'Numéro copié' : 'Copier le numéro'}</button>
        <span>Montant à payer</span>
        <b>{euros(cents)}</b>
        <button type="button" className="link" onClick={() => copy(amount, 'amount')}>{copied === 'amount' ? 'Montant copié' : 'Copier le montant'}</button>
      </div>
      <ol>
        <li>Appuyez sur le bouton ci-dessous : le numéro est copié et PayPal s’ouvre.</li>
        <li>Vérifiez le montant. <b>Si la case est vide dans l’application PayPal, tapez {amount}</b>.</li>
        <li>Collez le numéro <b>{number}</b> dans le message (« Ajouter une note »), puis envoyez.</li>
      </ol>
      <a className="btn paypal" href={paypalLink(name, cents)} target="_blank" rel="noreferrer" onClick={() => copy(number, 'number')}>Payer {euros(cents)} sur PayPal</a>
      <p><small>Sans le numéro, nous ne pouvons pas retrouver votre paiement. Une commande non payée peut être annulée. Gardez une capture de cette page.</small></p>
      <p><Link className="link" to="/compte">Voir mes commandes</Link></p>
    </section>
  );
}

export function Thanks({ number, cash, paypal, cents }) {
  if (paypal && cents > 0 && /^AM-[0-9A-F]{10}$/.test(number)) return <PayPalSteps number={number} name={paypal} cents={cents} />;
  return (
    <section className="page narrow center">
      <h1>Merci pour votre commande</h1>
      {number && <p>Votre numéro de commande est <b>{number}</b>. Notez-le.</p>}
      {cash && <p>Vos articles sont réservés. Vous les réglez en espèces au retrait ; nous vous confirmons le créneau et le lieu.</p>}
      <p><Link className="link" to="/compte">Suivre mes commandes</Link></p>
      <p><Link className="btn" to="/">Retour à l’accueil</Link></p>
    </section>
  );
}
