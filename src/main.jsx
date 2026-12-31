import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cormorant-garamond/300.css';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/300-italic.css';
import '@fontsource/jost/300.css';
import '@fontsource/jost/400.css';
import { GIFT_CENTS, add, canAdd, removeOne, fitToStock, totalCents } from './cart.js';
import { Hero, Story, Details } from './Story.jsx';
import { useScrollProgress } from './scroll.js';
import './style.css';

const euros = (cents) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 });

const RUGS = [
  { id: 'tapis-rose', name: 'Rose', dot: '#f2bcc4', stage: '#f6dcdd', img: '/img/rose.webp' },
  { id: 'tapis-vert', name: 'Vert', dot: '#bcd3b4', stage: '#dfe8d8', img: '/img/vert.webp' },
  { id: 'tapis-creme', name: 'Crème', dot: '#f1e6c4', stage: '#f5edd2', img: '/img/creme.webp' },
  { id: 'tapis-bleu', name: 'Bleu', dot: '#b5d3e0', stage: '#d9e8ee', img: '/img/bleu.webp' },
  { id: 'tapis-violet', name: 'Violet', dot: '#c9b6e0', stage: '#e5dcef', img: null },
];

// Panier et favoris gardés sur l'appareil.
function useSaved(key) {
  const [value, setValue] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // stockage indisponible : le site reste utilisable
    }
  }, [key, value]);
  return [value, setValue];
}

const label = (p) => (p.product === 'tapis' ? `Tapis ${p.name.toLowerCase()}` : `Tote bag ${p.name}`);

const stockText = (p) => {
  if (!p) return 'Disponibilité momentanément indisponible';
  if (p.stock === 0) return 'Épuisé';
  return p.stock <= 10 ? `Plus que ${p.stock} pièces` : 'En stock';
};

function Tote({ product, onAdd, disabled }) {
  const ref = useScrollProgress();
  return (
    <section className="tote" id="tote" ref={ref}>
      <p className="script" aria-hidden="true">Pray about it</p>
      <img src="/img/tote.webp" alt="Tote bag rose brodé des mots Pray about it" />
      <div className="sheet">
        <h2>Le tote bag</h2>
        <p>Un grand format pour vos essentiels, dans un tissu résistant aux finitions soignées.</p>
        <dl>
          <div><dt>Largeur</dt><dd>54 cm</dd></div>
          <div><dt>Hauteur</dt><dd>35 cm</dd></div>
          <div><dt>Anses</dt><dd>30 cm</dd></div>
        </dl>
        <p className="meta"><span>{product ? euros(product.price_cents) : '16 €'}</span><em>{stockText(product)}</em></p>
        <button className="btn" disabled={disabled} onClick={onAdd}>Ajouter au panier</button>
      </div>
    </section>
  );
}

function App() {
  const [products, setProducts] = useState([]);
  const [color, setColor] = useState('tapis-rose');
  const [gift, setGift] = useState(false);
  const [open, setOpen] = useState(false);
  const [cart, setCart] = useSaved('am-cart');
  const [favs, setFavs] = useSaved('am-favs');

  // Le stock est relu toutes les 30 secondes. L'histoire s'affiche même si cette lecture échoue.
  useEffect(() => {
    const load = () =>
      fetch('/api/products')
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((list) => {
          setProducts(list);
          setCart((c) => fitToStock(c, list));
        })
        .catch(() => {});
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [setCart]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => e.key === 'Escape' && setOpen(false);
    addEventListener('keydown', close);
    return () => removeEventListener('keydown', close);
  }, [open]);

  const find = (id) => products.find((p) => p.id === id);
  const look = RUGS.find((r) => r.id === color);
  const rug = find(color);
  const tote = find('tote');
  const count = cart.reduce((n, l) => n + l.qty, 0);
  const isFav = favs.includes(color);
  const addToCart = (p, withGift) => {
    setCart(add(cart, p, withGift));
    setOpen(true);
  };

  return (
    <>
      <header>
        <a href="#histoire">Notre histoire</a>
        <a className="logo" href="#top" aria-label="AM Modestya, haut de page"><b>AM</b><span>Modestya</span></a>
        <button className="link" onClick={() => setOpen(true)}>Panier ({count})</button>
      </header>

      <main>
        <Hero />
        <Story />
        <Details />

        <section className="collection" id="tapis" style={{ backgroundColor: look.stage }}>
          <h2>La collection</h2>
          <div className="stage">
            {look.img
              ? <img key={color} src={look.img} alt={`Tapis de prière ${look.name.toLowerCase()}`} />
              : <div className="soon">Le violet se dévoile bientôt</div>}
          </div>
          <div className="buy">
            <div className="swatches" role="group" aria-label="Couleur">
              {RUGS.map((r) => (
                <button key={r.id} aria-pressed={r.id === color} onClick={() => setColor(r.id)}>
                  <i style={{ background: r.dot }} />
                  {r.name}
                </button>
              ))}
            </div>
            <p className="meta"><span>{rug ? euros(rug.price_cents) : '29 €'}</span><em>{stockText(rug)}</em></p>
            <label><input type="checkbox" checked={gift} onChange={(e) => setGift(e.target.checked)} /> Avec sa boîte cadeau, {euros(GIFT_CENTS)}</label>
            <button className="btn" disabled={!rug || !canAdd(cart, rug)} onClick={() => addToCart(rug, gift)}>Ajouter au panier</button>
            <button className="link" aria-pressed={isFav} onClick={() => setFavs(isFav ? favs.filter((f) => f !== color) : [...favs, color])}>
              {isFav ? '♥ Dans vos favoris' : '♡ Garder en favori'}
            </button>
          </div>
        </section>

        <Tote product={tote} disabled={!tote || !canAdd(cart, tote)} onAdd={() => addToCart(tote, false)} />

        <section className="delivery">
          <div>
            <h3>Chez vous</h3>
            <p>Envoi en point relais avec Mondial Relay, partout en France et en Europe.</p>
          </div>
          <div>
            <h3>À Bordeaux</h3>
            <p>Retrait en main propre sur un créneau de votre choix, sans frais d’envoi.</p>
          </div>
        </section>
      </main>

      <footer>
        <p>Merci d’être de plus en plus nombreuses à faire partie de cette aventure.</p>
        <a href="https://www.instagram.com/am.modestya/" target="_blank" rel="noreferrer">@am.modestya</a>
      </footer>

      {open && (
        <div className="veil" onClick={() => setOpen(false)}>
          <aside role="dialog" aria-label="Votre panier" onClick={(e) => e.stopPropagation()}>
            <button className="link close" autoFocus onClick={() => setOpen(false)}>Fermer</button>
            <h2>Votre panier</h2>
            {cart.length === 0 && <p>Votre panier est vide.</p>}
            {cart.map((l) => {
              const p = find(l.id);
              if (!p) return null;
              return (
                <div className="line" key={`${l.id}-${l.gift}`}>
                  <span>{label(p)}{l.gift && <small>avec boîte cadeau</small>}</span>
                  <span className="qty">
                    <button onClick={() => setCart(removeOne(cart, l.id, l.gift))} aria-label={`Retirer un ${label(p)}`}>−</button>
                    {l.qty}
                    <button onClick={() => setCart(add(cart, p, l.gift))} disabled={!canAdd(cart, p)} aria-label={`Ajouter un ${label(p)}`}>+</button>
                  </span>
                </div>
              );
            })}
            <p className="meta"><span>Total</span><span>{euros(totalCents(cart, products))}</span></p>
            <button className="btn" disabled>Paiement bientôt disponible</button>
          </aside>
        </div>
      )}
    </>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
