import { useCallback, useEffect, useRef, useState } from 'react';
import { euros } from './data.js';
import { ClientsTab, PromosTab, ConfirmDialog, StockTab, StatsTab, SlotsTab, Settings, Alerts, chaChing, unlockSound } from './AdminTabs.jsx';
import { slotText } from './data.js';
import { productName } from './cart.js';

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

const itemName = (i) => `${i.quantity} × ${productName(i)}${i.gift_box === 1 ? ' (boîte cadeau)' : i.gift_box === 2 ? ' (offert)' : ''}`;
const open = (o) => o.status === 'paid' || o.status === 'to_collect';
const waiting = (o) => !!o.paypal && o.status === 'reserved';
const FILTERS = [
  ['all', 'Toutes', () => true],
  ['paypal', 'PayPal à vérifier', waiting],
  ['todo', 'À préparer', (o) => open(o) && !o.prepared_at],
  ['nolabel', 'Sans bordereau', (o) => o.status === 'paid' && o.delivery !== 'pickup' && !o.label_url && !o.tracking_number],
  ['ready', 'Préparées', (o) => open(o) && !!o.prepared_at],
  ['sent', 'Expédiées', (o) => o.status === 'shipped'],
  ['done', 'Livrées', (o) => o.status === 'completed'],
];
// Où en est la commande, en un mot.
const step = (o) => {
  if (waiting(o)) return 'En attente du paiement PayPal';
  if (o.status === 'completed') return o.delivery === 'pickup' ? 'Remise' : 'Livrée';
  if (o.status === 'shipped') return 'Expédiée';
  if (o.prepared_at) return 'Préparée';
  return o.status === 'to_collect' ? 'À préparer, à encaisser en espèces' : 'Payée, à préparer';
};
const MODES = { relay: 'Point relais', home: 'Domicile', pickup: 'Retrait à Bordeaux' };

export function Admin() {
  const [password, setPassword] = useState(() => store());
  const [typed, setTyped] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('orders');
  const newest = useRef(null);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [doomed, setDoomed] = useState(null);
  const [restock, setRestock] = useState(true);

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

  const act = async (path, number, extra) => {
    setBusy(number);
    try {
      await call(path, { number, ...extra });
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
      <div className="live" role="status">
        {[['site', 'sur la boutique'], ['rebours', 'sur le compte à rebours']].map(([place, where]) => (
          // La clé change avec le nombre : la carte rebondit à chaque arrivée ou départ.
          <p key={`${place}${data.live[place]}`} className={`${place}${data.live[place] ? ' on' : ''}`}><b>{data.live[place]}</b> <span><i />{data.live[place] > 1 ? 'personnes' : 'personne'} {where}</span></p>
        ))}
      </div>
      <Alerts call={call} />
      <div className="tabs" role="tablist">
        {[['orders', 'Commandes'], ['clients', 'Clients'], ['promos', 'Promos'], ['slots', 'Créneaux'], ['stock', 'Stock'], ['stats', 'Stats']].map(([id, name]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {tab === 'clients' && <ClientsTab call={call} />}
      {tab === 'promos' && <PromosTab call={call} />}
      {tab === 'slots' && <SlotsTab call={call} />}
      {tab === 'stock' && <StockTab call={call} />}
      {tab === 'stats' && <StatsTab call={call} />}
      {tab === 'orders' && (
        <>
      {!data.labels && <p>Les bordereaux automatiques attendent les identifiants Mondial Relay et l’adresse d’expédition dans Cloudflare.</p>}
      <div className="filters">
        {FILTERS.map(([id, name, match]) => (
          <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{name} <b>{data.orders.filter(match).length}</b></button>
        ))}
      </div>
      <input type="search" aria-label="Chercher une commande" placeholder="Nom, numéro ou e-mail" value={search} onChange={(e) => setSearch(e.target.value)} />
      {data.orders.length === 0 && <p>Aucune commande payée pour le moment.</p>}
      {data.orders.filter(FILTERS.find(([id]) => id === filter)[2]).filter((o) => `${o.customer_name} ${o.number} ${o.email}`.toLowerCase().includes(search.trim().toLowerCase())).map((o) => (
        <article key={o.number}>
          <h2>{o.customer_name || o.email}</h2>
          <p><span className="step">{step(o)}</span></p>
          <p>{o.number}, {new Date(`${o.created_at.replace(' ', 'T')}Z`).toLocaleDateString('fr-FR')}, {euros(o.total_cents)}, {MODES[o.delivery]}{o.promo ? `, code ${o.promo}` : ''}</p>
          {o.starts_at && <p><b>Retrait {slotText(o.starts_at, o.ends_at)}</b>, {o.slot_status === 'confirmed' ? 'créneau validé' : 'à valider'}</p>}
          <p>{o.items.map(itemName).join(', ')}</p>
          <p>{o.delivery === 'relay' ? o.relay_point : o.delivery === 'home' ? `${o.street}, ${o.postcode} ${o.city}` : ''}</p>
          <p>{[o.phone, o.email].filter(Boolean).join(', ')}</p>
          {o.tracking_number && <p>Suivi Mondial Relay : {o.tracking_number}</p>}
          {o.label_error && <p role="alert">Bordereau non créé : {o.label_error}</p>}
          <div className="actions">
            {waiting(o) && (
              <>
                <button className="btn" disabled={busy === o.number} onClick={() => confirm(`Avez-vous bien reçu ${euros(o.total_cents)} sur PayPal avec le numéro ${o.number} ?`) && act('paypal-paid', o.number)}>Paiement PayPal reçu</button>
                <button className="link" disabled={busy === o.number} onClick={() => confirm('Pas de paiement : annuler la commande et remettre les articles en stock ?') && act('cancel', o.number)}>Annuler</button>
              </>
            )}
            {open(o) && (
              <button className={o.prepared_at ? 'link' : 'btn'} disabled={busy === o.number} onClick={() => act('prepared', o.number, { done: !o.prepared_at })}>
                {o.prepared_at ? 'Remettre à préparer' : 'Marquer préparée'}
              </button>
            )}
            {o.status === 'shipped' && <button className="btn" disabled={busy === o.number} onClick={() => act('delivered', o.number)}>Marquer livrée et reçue</button>}
            {o.label_url && <a className="btn" href={o.label_url} target="_blank" rel="noreferrer">Imprimer le bordereau</a>}
            {data.labels && o.delivery !== 'pickup' && !o.label_url && o.status === 'paid' && (
              <button className="btn" disabled={busy === o.number} onClick={() => act('label', o.number)}>Créer le bordereau</button>
            )}
            {o.slot_status === 'pending' && ['paid', 'to_collect'].includes(o.status) && (
              <button className="btn" disabled={busy === o.number} onClick={() => act('confirm', o.number)}>Valider le créneau</button>
            )}
            {o.delivery === 'pickup' && ['paid', 'to_collect'].includes(o.status) && (
              <button className="link" disabled={busy === o.number} onClick={() => act('collected', o.number)}>
                {o.status === 'to_collect' ? 'Payée et remise' : 'Marquer comme remise'}
              </button>
            )}
            {o.delivery !== 'pickup' && o.status === 'paid' && (
              <button className="link" disabled={busy === o.number} onClick={() => {
                const tracking = o.tracking_number ? '' : prompt('Numéro de suivi Mondial Relay (facultatif)');
                if (tracking !== null) act('shipped', o.number, { tracking });
              }}>Marquer comme expédiée</button>
            )}
            {o.status === 'to_collect' && (
              <button className="link" disabled={busy === o.number} onClick={() => confirm('Annuler cette réservation et remettre les articles en stock ?') && act('cancel', o.number)}>Annuler</button>
            )}
            <button className="link danger" disabled={busy === o.number} onClick={() => { setRestock(!['shipped', 'completed'].includes(o.status)); setDoomed(o); }}>Supprimer</button>
          </div>
        </article>
      ))}
        </>
      )}
      {doomed && (
        <ConfirmDialog title={`Supprimer la commande ${doomed.number} ?`} onCancel={() => setDoomed(null)} onConfirm={() => { act('delete', doomed.number, { restock }); setDoomed(null); }}>
          <p>{doomed.customer_name || doomed.email}, {euros(doomed.total_cents)} : {doomed.items.map(itemName).join(', ')}</p>
          <p>La suppression est définitive.{['paid', 'shipped', 'completed'].includes(doomed.status) && ' Cette commande est payée : le client n’est pas remboursé automatiquement, et une vente réelle doit rester dans votre comptabilité.'}</p>
          <label className="check"><input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />Remettre les articles en stock</label>
        </ConfirmDialog>
      )}
      <Settings call={call} />
      <p className="center"><button type="button" className="link" onClick={logout}>Se déconnecter</button></p>
    </section>
  );
}
