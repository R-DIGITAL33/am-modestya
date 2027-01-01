import { useCallback, useEffect, useRef, useState } from 'react';
import { euros } from './data.js';
import { StockTab, StatsTab, Alerts, chaChing, unlockSound } from './AdminTabs.jsx';

// La connexion reste enregistrée sur l'appareil jusqu'à « Se déconnecter ».
const store = (v) => {
  try {
    if (v === undefined) return localStorage.getItem('am-admin') ?? '';
    localStorage.setItem('am-admin', v);
  } catch {
    // stockage indisponible : le mot de passe sera redemandé
  }
  return '';
};

const itemName = (i) => `${i.quantity} × ${i.product === 'tapis' ? 'Tapis' : 'Tote bag'} ${i.name}${i.gift_box ? ' (boîte cadeau)' : ''}`;
const MODES = { relay: 'Point relais', home: 'Domicile', pickup: 'Retrait à Bordeaux' };

export function Admin() {
  const [password, setPassword] = useState(() => store());
  const [typed, setTyped] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('orders');
  const newest = useRef(null);

  const call = useCallback(
    async (path, body) => {
      const r = await fetch(`/api/admin/${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: `Bearer ${password}` },
        body: body && JSON.stringify(body),
      });
      const result = await r.json();
      if (r.status === 401) {
        store('');
        setPassword('');
        setData(null);
      }
      if (!r.ok) throw new Error(result.error);
      return result;
    },
    [password]
  );

  const load = useCallback(
    () =>
      call('orders')
        .then((d) => {
          const last = Math.max(0, ...d.orders.map((o) => o.id));
          if (newest.current !== null && last > newest.current) chaChing();
          newest.current = last;
          setData(d);
          setError('');
          store(password);
        })
        .catch((e) => setError(e.message)),
    [call, password]
  );

  // Après un retour sur l'appli, le premier appui réactive le son.
  useEffect(() => {
    addEventListener('pointerdown', unlockSound);
    // Une notification reçue appli ouverte met la liste à jour tout de suite.
    const pushed = () => load();
    navigator.serviceWorker?.addEventListener('message', pushed);
    return () => {
      removeEventListener('pointerdown', unlockSound);
      navigator.serviceWorker?.removeEventListener('message', pushed);
    };
  }, [load]);

  useEffect(() => {
    if (!password) return;
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [password, load]);

  const act = async (path, number) => {
    setBusy(number);
    try {
      await call(path, { number });
      await load();
    } catch (e) {
      setError(e.message);
    }
    setBusy('');
  };

  const logout = () => {
    store('');
    setPassword('');
    setTyped('');
    setData(null);
    newest.current = null;
  };

  if (!data && password && !error) return <section className="page narrow center"><p role="status">Connexion…</p></section>;

  if (!data) {
    return (
      <section className="page narrow orders">
        <h1>Espace boutique</h1>
        <form onSubmit={(e) => { e.preventDefault(); setPassword(typed); if (typed === password) load(); }}>
          <input type="password" autoComplete="current-password" aria-label="Mot de passe" placeholder="Mot de passe" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <button className="btn">Entrer</button>
        </form>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }

  return (
    <section className="page narrow orders">
      <h1>Espace boutique</h1>
      <p className="live" role="status"><i />{data.live} {data.live > 1 ? 'personnes' : 'personne'} sur le site en ce moment</p>
      <Alerts call={call} />
      <div className="tabs" role="tablist">
        {[['orders', 'Commandes'], ['stock', 'Stock'], ['stats', 'Statistiques']].map(([id, name]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {tab === 'stock' && <StockTab call={call} />}
      {tab === 'stats' && <StatsTab call={call} />}
      {tab === 'orders' && (
        <>
      {!data.labels && <p>Les bordereaux automatiques attendent les identifiants Mondial Relay et l’adresse d’expédition dans Cloudflare.</p>}
      {data.orders.length === 0 && <p>Aucune commande payée pour le moment.</p>}
      {data.orders.map((o) => (
        <article key={o.number}>
          <h2>{o.customer_name || o.email}</h2>
          <p>{o.number}, {euros(o.total_cents)}, {MODES[o.delivery]}{o.status === 'shipped' ? ', expédiée' : ''}</p>
          <p>{o.items.map(itemName).join(', ')}</p>
          <p>{o.delivery === 'relay' ? o.relay_point : o.delivery === 'home' ? `${o.street}, ${o.postcode} ${o.city}` : ''}</p>
          <p>{[o.phone, o.email].filter(Boolean).join(', ')}</p>
          {o.tracking_number && <p>Suivi Mondial Relay : {o.tracking_number}</p>}
          {o.label_error && <p role="alert">Bordereau non créé : {o.label_error}</p>}
          <div className="actions">
            {o.label_url && <a className="btn" href={o.label_url} target="_blank" rel="noreferrer">Imprimer le bordereau</a>}
            {data.labels && o.delivery !== 'pickup' && !o.label_url && o.status === 'paid' && (
              <button className="btn" disabled={busy === o.number} onClick={() => act('label', o.number)}>Créer le bordereau</button>
            )}
            {o.status === 'paid' && (
              <button className="link" disabled={busy === o.number} onClick={() => act('shipped', o.number)}>
                {o.delivery === 'pickup' ? 'Marquer comme remise' : 'Marquer comme expédiée'}
              </button>
            )}
          </div>
        </article>
      ))}
        </>
      )}
      <p className="center"><button type="button" className="link" onClick={logout}>Se déconnecter</button></p>
    </section>
  );
}
