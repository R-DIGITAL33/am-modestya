import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GIFT_CENTS, add, canAdd, removeOne, fitToStock, totalCents } from './cart.js';
import './style.css';

const euros = (cents) => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

// Couleur de la pastille, fond de section et photo. Pas encore de photo pour le violet.
const LOOK = {
  'tapis-rose': { dot: '#ffc4c4', bg: '#ffe6e6', img: '/img/rose.jpg' },
  'tapis-vert': { dot: '#d9f3cc', bg: '#eefae8', img: '/img/vert.jpg' },
  'tapis-creme': { dot: '#f7efd2', bg: '#fffbe0', img: '/img/creme.jpg' },
  'tapis-bleu': { dot: '#c9f3f8', bg: '#e8fafc', img: '/img/bleu.jpg' },
  'tapis-violet': { dot: '#d9c6f2', bg: '#f1eafb', img: null },
};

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

function Stock({ product }) {
  if (product.stock === 0) return <p className="stock">Épuisé</p>;
  return <p className="stock">{product.stock <= 10 ? `Plus que ${product.stock} en stock` : 'En stock'}</p>;
}

function App() {
  const [products, setProducts] = useState(null);
  const [error, setError] = useState(false);
  const [color, setColor] = useState('tapis-rose');
  const [gift, setGift] = useState(false);
  const [open, setOpen] = useState(false);
  const [cart, setCart] = useSaved('am-cart');
  const [favs, setFavs] = useSaved('am-favs');

  // Le stock est relu toutes les 30 secondes.
  useEffect(() => {
    const load = () =>
      fetch('/api/products')
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((list) => {
          setProducts(list);
          setError(false);
          setCart((c) => fitToStock(c, list));
        })
        .catch(() => setError(true));
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, [setCart]);

  if (!products) return <p className="wait">{error ? 'Impossible de charger la boutique.' : 'Chargement…'}</p>;

  const rugs = products.filter((p) => p.product === 'tapis');
  const rug = rugs.find((p) => p.id === color) ?? rugs[0];
  const tote = products.find((p) => p.product === 'tote');
  const look = LOOK[rug?.id] ?? {};
  const count = cart.reduce((n, l) => n + l.qty, 0);
  const isFav = favs.includes(rug?.id);

  return (
    <>
      <header>
        <a className="logo" href="#top"><b>AM</b><span>MODESTYA</span></a>
        <nav>
          <a href="#tapis">Tapis</a>
          <a href="#tote">Tote bag</a>
          <button className="btn" onClick={() => setOpen(!open)} aria-expanded={open}>
            Panier ({count})
          </button>
        </nav>
      </header>

      {open && (
        <aside aria-label="Panier">
          <h2>Mon panier</h2>
          {cart.length === 0 && <p>Ton panier est vide.</p>}
          {cart.map((l) => {
            const p = products.find((x) => x.id === l.id);
            return (
              <div className="line" key={`${l.id}-${l.gift}`}>
                <span>{label(p)}{l.gift && ' + boîte cadeau'}</span>
                <span className="qty">
                  <button onClick={() => setCart(removeOne(cart, l.id, l.gift))} aria-label={`Retirer un ${label(p)}`}>−</button>
                  {l.qty}
                  <button onClick={() => setCart(add(cart, p, l.gift))} disabled={!canAdd(cart, p)} aria-label={`Ajouter un ${label(p)}`}>+</button>
                </span>
              </div>
            );
          })}
          <p className="total">Total : {euros(totalCents(cart, products))}</p>
          <button className="btn" disabled>Paiement bientôt disponible</button>
        </aside>
      )}

      <section className="hero" id="top">
        <h1>AM MODESTYA</h1>
        <p>Là où la mode rencontre la foi</p>
      </section>

      {rug && (
        <section className="product" id="tapis" style={{ background: look.bg }}>
          <div className="photo">
            {look.img
              ? <img key={rug.id} className="rug" src={look.img} alt={label(rug)} />
              : <div className="soon">Photo du tapis {rug.name.toLowerCase()} bientôt</div>}
          </div>
          <div className="info">
            <h2>Nos tapis</h2>
            <p className="price">{euros(rug.price_cents)}</p>
            <p>Tapis de prière floral, brodé, avec une couche épaisse et douce pour un confort optimal pendant la prière.</p>
            <div className="dots">
              {rugs.map((p) => (
                <button key={p.id} className="dot" style={{ background: LOOK[p.id]?.dot }} aria-label={p.name} aria-pressed={p.id === rug.id} onClick={() => setColor(p.id)} />
              ))}
              <span>{rug.name}</span>
            </div>
            <Stock product={rug} />
            <label><input type="checkbox" checked={gift} onChange={(e) => setGift(e.target.checked)} /> Ajouter la boîte cadeau (+{euros(GIFT_CENTS)})</label>
            <div className="actions">
              <button className="btn" disabled={!canAdd(cart, rug)} onClick={() => setCart(add(cart, rug, gift))}>
                Ajouter au panier · {euros(rug.price_cents + (gift ? GIFT_CENTS : 0))}
              </button>
              <button className="btn outline" aria-pressed={isFav} onClick={() => setFavs(isFav ? favs.filter((f) => f !== rug.id) : [...favs, rug.id])}>
                {isFav ? '♥ Dans les favoris' : '♡ Favori'}
              </button>
            </div>
            {favs.length > 0 && (
              <p className="favs">Mes favoris : {rugs.filter((p) => favs.includes(p.id)).map((p) => (
                <button key={p.id} onClick={() => setColor(p.id)}>{p.name}</button>
              ))}</p>
            )}
          </div>
        </section>
      )}

      {tote && (
        <section className="product" id="tote">
          <div className="photo"><img src="/img/tote.jpg" alt="Tote bag rose Pray about it" /></div>
          <div className="info">
            <h2>Tote bag Pray about it</h2>
            <p className="price">{euros(tote.price_cents)}</p>
            <p>Un sac spacieux de 54 × 35 cm, en tissu résistant aux finitions soignées, pour tes essentiels du quotidien.</p>
            <Stock product={tote} />
            <div className="actions">
              <button className="btn" disabled={!canAdd(cart, tote)} onClick={() => setCart(add(cart, tote))}>Ajouter au panier</button>
            </div>
          </div>
        </section>
      )}

      <footer>Envoi par Mondial Relay ou retrait à Bordeaux.</footer>
    </>
  );
}

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
