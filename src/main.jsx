import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/cormorant-garamond/400.css';
import '@fontsource/cormorant-garamond/500.css';
import '@fontsource/jost/300.css';
import '@fontsource/jost/400.css';
import '@fontsource/jost/500.css';
import { add, fitToStock } from './cart.js';
import { CartPage } from './CartPage.jsx';
import { Admin } from './Admin.jsx';
import { CartIcon, HeartIcon, UserIcon } from './Icons.jsx';
import { useFavorites } from './favorites.js';
import { Footer } from './Footer.jsx';
import { Account, loadAccount } from './Account.jsx';
import { CookieBanner, Welcome, useConsent } from './Popups.jsx';
import { Home, Catalogue, Favorites, About, Faq, Thanks } from './pages.jsx';
import { Link, go, usePath } from './router.jsx';
import './style.css';

const PAGES = [['/', 'Accueil'], ['/catalogue', 'Catalogue'], ['/qui-sommes-nous', 'Qui sommes-nous'], ['/faq', 'FAQ']];

// Panier gardé sur l'appareil.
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

// Compteur anonyme, une fois par visite.
function track(type) {
  try {
    if (location.pathname === '/admin' || sessionStorage.getItem(`am-${type}`)) return;
    sessionStorage.setItem(`am-${type}`, '1');
    fetch('/api/event', { method: 'POST', body: type }).catch(() => {});
  } catch {
    // stockage indisponible : pas de comptage
  }
}

const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));

// Paiement abandonné (bouton retour, page rechargée) : on rend les articles avant d'en réserver d'autres.
async function releasePending() {
  try {
    const number = sessionStorage.getItem('am-pending') ?? new URLSearchParams(location.search).get('annule');
    sessionStorage.removeItem('am-pending');
    if (!number || location.pathname === '/merci') return;
    await fetch('/api/cancel', { method: 'POST', body: JSON.stringify({ number }) });
  } catch {
    // la réservation expirera seule au bout d'une demi-heure
  }
}

function App() {
  const path = usePath();
  const [products, setProducts] = useState([]);
  const [config, setConfig] = useState({ payments: false, shipping_grid: null, packaging_grams: 0 });
  const [color, setColor] = useState('tapis-rose');
  const [menu, setMenu] = useState(false);
  const [cart, setCart] = useSaved('am-cart');
  const [consent, setConsent] = useConsent();
  const favs = useFavorites();
  // Cliente connectée : ses favoris viennent de son compte.
  const { sync } = favs;
  useEffect(() => {
    if (favs.linked()) loadAccount().then((d) => sync(d.customer)).catch(() => {});
  }, [sync]);
  // Les visites ne sont comptées qu'avec l'accord donné dans le bandeau.
  useEffect(() => { if (consent === 'yes') track('visit'); }, [consent]);

  // Signale la visite en cours tant que la page est affichée (identifiant au hasard, sans cookie).
  useEffect(() => {
    if (path === '/admin' || consent !== 'yes') return;
    const beat = () => {
      if (document.visibilityState !== 'visible') return;
      try {
        let id = sessionStorage.getItem('am-live');
        if (!id) sessionStorage.setItem('am-live', (id = crypto.randomUUID()));
        fetch('/api/ping', { method: 'POST', body: id }).catch(() => {});
      } catch {
        // stockage indisponible : pas de comptage
      }
    };
    beat();
    const timer = setInterval(beat, 30000);
    document.addEventListener('visibilitychange', beat);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', beat);
    };
  }, [path === '/admin', consent]);
  const params = new URLSearchParams(location.search);

  // Le stock est relu toutes les 30 secondes.
  useEffect(() => {
    const load = () =>
      getJson('/api/products')
        .then((list) => {
          setProducts(list);
          setCart((c) => fitToStock(c, list));
        })
        .catch(() => {});
    getJson('/api/config').then(setConfig).catch(() => {});
    const restart = () => releasePending().then(load);
    // « Retour » depuis Stripe peut réafficher la page telle quelle, sans la recharger.
    const shown = (e) => e.persisted && restart();
    restart();
    addEventListener('pageshow', shown);
    const timer = setInterval(load, 30000);
    return () => {
      clearInterval(timer);
      removeEventListener('pageshow', shown);
    };
  }, [setCart]);

  useEffect(() => {
    if (new URLSearchParams(location.search).has('annule')) history.replaceState(null, '', location.pathname);
  }, []);

  useEffect(() => {
    if (path === '/merci') setCart([]);
    document.title = `${PAGES.find(([p]) => p === path)?.[1] ?? { '/panier': 'Panier', '/compte': 'Mon compte', '/favoris': 'Mes favoris' }[path] ?? 'Commande'} - AM Modestya`;
  }, [path, setCart]);

  const find = (id) => products.find((p) => p.id === id);
  const count = cart.reduce((n, l) => n + l.qty, 0);
  // Le chariot bouge à chaque article ajouté (pas au chargement ni au retrait).
  const [bumps, setBumps] = useState(0);
  const before = useRef(count);
  useEffect(() => {
    if (count > before.current) setBumps((n) => n + 1);
    before.current = count;
  }, [count]);
  const shop = {
    find,
    products,
    favs,
    cart,
    color,
    setColor,
    grid: config.shipping_grid,
    payments: config.payments,
    loaded: products.length > 0,
    add: (p, gift) => {
      if (consent === 'yes') track('cart');
      setCart((c) => add(c, p, gift));
    },
    buy: (p, gift) => {
      if (consent === 'yes') track('cart');
      setCart((c) => add(c, p, gift));
      go('/panier');
    },
  };

  const page = {
    '/catalogue': <Catalogue shop={shop} />,
    '/favoris': <Favorites shop={shop} />,
    '/qui-sommes-nous': <About />,
    '/faq': <Faq shop={shop} />,
    '/panier': <CartPage cart={cart} setCart={setCart} find={find} products={products} config={config} />,
    '/merci': <Thanks number={params.get('commande')} cash={params.has('especes')} paypal={config.paypal} cents={Number(params.get('paypal'))} />,
    '/compte': <Account favs={favs} />,
    '/admin': <Admin />,
  }[path] ?? <Home shop={shop} />;

  return (
    <>
      <header>
        <Link className="logo" to="/" onClick={() => setMenu(false)} aria-label="AM Modestya, accueil"><b>AM</b><span>Modestya</span></Link>
        <nav id="menu" className={menu ? 'open' : ''}>
          {PAGES.map(([to, name]) => (
            <Link key={to} to={to} aria-current={to === path ? 'page' : undefined} onClick={() => setMenu(false)}>{name}</Link>
          ))}
        </nav>
        <div className="icons">
          <Link to="/favoris" onClick={() => setMenu(false)} aria-current={path === '/favoris' ? 'page' : undefined} aria-label={`Mes favoris, ${favs.ids.length} article${favs.ids.length > 1 ? 's' : ''}`}><HeartIcon /></Link>
          <Link to="/compte" onClick={() => setMenu(false)} aria-current={path === '/compte' ? 'page' : undefined} aria-label="Mon compte"><UserIcon /></Link>
          <Link to="/panier" onClick={() => setMenu(false)} aria-current={path === '/panier' ? 'page' : undefined} aria-label={`Panier, ${count} article${count > 1 ? 's' : ''}`}>
            <span key={bumps} className={bumps ? 'trolley bump' : 'trolley'}>
              <CartIcon />
              {count > 0 && <i>{count}</i>}
              {bumps > 0 && <em aria-hidden="true">+1</em>}
            </span>
          </Link>
        </div>
        <button className="burger" aria-expanded={menu} aria-controls="menu" aria-label="Menu" onClick={() => setMenu(!menu)}><span /></button>
      </header>

      <main>{page}</main>

      <Footer />

      {path !== '/admin' && consent === null && <CookieBanner onChoose={setConsent} />}
      {consent !== null && ['/', '/catalogue', '/qui-sommes-nous', '/faq'].includes(path) && <Welcome />}

    </>
  );
}

// Fondu en arrivant du compte à rebours.
try {
  if (sessionStorage.getItem('am-arrivee')) {
    sessionStorage.removeItem('am-arrivee');
    document.body.classList.add('arrivee');
    setTimeout(() => document.body.classList.remove('arrivee'), 1800);
  }
} catch { /* stockage refusé : pas de fondu */ }

createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);
