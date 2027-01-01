import { useCallback, useEffect, useState } from 'react';
import { euros, label } from './data.js';

// Petit son quand une vente arrive pendant que la page est ouverte.
let audio;
export function beep() {
  if (!audio) return;
  [880, 1175].forEach((f, i) => {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = f;
    g.gain.setValueAtTime(0.25, audio.currentTime + i * 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + i * 0.18 + 0.35);
    o.connect(g).connect(audio.destination);
    o.start(audio.currentTime + i * 0.18);
    o.stop(audio.currentTime + i * 0.18 + 0.36);
  });
}

const bytes = (b64) => Uint8Array.from(atob(b64.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export function Alerts({ call }) {
  const [message, setMessage] = useState('');

  // Permet d'installer l'appli sur l'écran d'accueil du téléphone.
  useEffect(() => {
    const added = [['manifest', '/admin.webmanifest'], ['apple-touch-icon', '/icon-192.png']].map(([rel, href]) => {
      const link = Object.assign(document.createElement('link'), { rel, href });
      document.head.append(link);
      return link;
    });
    return () => added.forEach((l) => l.remove());
  }, []);

  const enable = async () => {
    // Le son doit être autorisé par un appui sur un bouton.
    audio ??= new (window.AudioContext ?? window.webkitAudioContext)();
    await audio.resume();
    beep();
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setMessage('Le son est activé sur cette page. Sur iPhone, ajoutez d’abord la page à l’écran d’accueil (bouton Partager), ouvrez-la depuis l’icône, puis appuyez de nouveau ici.');
      return;
    }
    try {
      if ((await Notification.requestPermission()) !== 'granted') throw new Error('Les notifications sont refusées dans les réglages de l’appareil.');
      await navigator.serviceWorker.register('/sw.js');
      const worker = await navigator.serviceWorker.ready;
      const { key } = await call('push-key');
      const subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
      await call('subscribe', { endpoint: subscription.endpoint });
      const { sent } = await call('test-push', {});
      setMessage(sent ? 'Notifications activées : un essai vient de partir.' : 'Appareil enregistré, mais l’essai n’est pas parti.');
    } catch (e) {
      setMessage(e.message || 'Les notifications n’ont pas pu être activées.');
    }
  };

  return (
    <div className="alerts">
      <button type="button" className="btn ghost" onClick={enable}>Activer le son et les notifications</button>
      {message && <p role="status">{message}</p>}
    </div>
  );
}

// Charge une donnée de l'appli et permet de la relire.
function useLoad(call, path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => call(path).then(setData).catch((e) => setError(e.message)), [call, path]);
  useEffect(() => {
    load();
  }, [load]);
  return [data, load, error];
}

function Product({ product, call, reload }) {
  const [form, setForm] = useState({ stock: product.stock, price: product.price_cents / 100, weight: product.weight_grams, active: !!product.active });
  const [message, setMessage] = useState('');
  useEffect(() => setForm((f) => ({ ...f, stock: product.stock })), [product.stock]);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const number = (key, name, props) => (
    <label>
      {name}
      <input type="number" required min="0" inputMode="decimal" {...props} value={form[key]} onChange={set(key)} />
    </label>
  );

  const save = async (e) => {
    e.preventDefault();
    setMessage('');
    try {
      await call('product', {
        id: product.id, was: product.stock, stock: Number(form.stock), active: form.active,
        price_cents: Math.round(Number(form.price) * 100), weight_grams: Number(form.weight),
      });
      setMessage('Enregistré');
    } catch (err) {
      setMessage(err.message);
    }
    reload();
  };

  return (
    <article>
      <form onSubmit={save}>
        <h2>{label(product)}</h2>
        {product.stock <= 5 && <p><b>{product.stock === 0 ? 'Épuisé' : 'Stock bas'}</b></p>}
        <div className="fields">
          {number('stock', 'Stock', { step: 1 })}
          {number('price', 'Prix (€)', { step: '0.01' })}
          {number('weight', 'Poids (g)', { step: 1 })}
        </div>
        <label className="check"><input type="checkbox" checked={form.active} onChange={set('active')} />Visible sur le site</label>
        <div className="actions">
          <button className="btn">Enregistrer</button>
          <span role="status">{message}</span>
        </div>
      </form>
    </article>
  );
}

export function StockTab({ call }) {
  const [products, reload, error] = useLoad(call, 'products');
  if (!products) return <p role="status">{error || 'Chargement…'}</p>;
  return products.map((p) => <Product key={p.id} product={p} call={call} reload={reload} />);
}

// Barres d'une seule teinte, la valeur écrite à côté.
function Bars({ rows }) {
  const max = Math.max(1, ...rows.map(([, n]) => n));
  return (
    <ul className="bars">
      {rows.map(([name, n, note]) => (
        <li key={name}>
          <span>{name}</span>
          <b>{n}{note && <small> {note}</small>}</b>
          <i style={{ width: `${(100 * n) / max}%` }} />
        </li>
      ))}
    </ul>
  );
}

export function StatsTab({ call }) {
  const [stats, , error] = useLoad(call, 'stats');
  if (!stats) return <p role="status">{error || 'Chargement…'}</p>;
  const { total, month, funnel, best } = stats;
  const share = (n) => (funnel.visit ? `(${Math.round((100 * n) / funnel.visit)} % des visites)` : '');
  const tiles = [
    ['Ventes sur 30 jours', euros(month.cents)],
    ['Commandes sur 30 jours', month.orders],
    ['Ventes depuis le début', euros(total.cents)],
    ['Clientes', total.clients],
  ];
  return (
    <>
      <dl className="tiles">{tiles.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <p><small>Montants hors frais d’envoi.</small></p>
      <h2>Tunnel d’achat, 30 derniers jours</h2>
      <Bars rows={[['Visites', funnel.visit], ['Ajouts au panier', funnel.cart, share(funnel.cart)], ['Paiements commencés', funnel.checkout, share(funnel.checkout)], ['Commandes payées', funnel.paid, share(funnel.paid)]]} />
      <h2>Articles les plus vendus</h2>
      {best.length ? <Bars rows={best.map((b) => [label(b), b.n])} /> : <p>Aucune vente pour le moment.</p>}
    </>
  );
}
