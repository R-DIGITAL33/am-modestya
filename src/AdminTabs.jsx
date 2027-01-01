import { useCallback, useEffect, useState, useRef } from 'react';
import { euros, label, slotText } from './data.js';

// Son de caisse « cha-ching », joué quand une vente arrive pendant que l'appli est ouverte.
let audio;
export function unlockSound() {
  // Le navigateur n'autorise le son qu'après un appui sur l'écran.
  audio ??= new (window.AudioContext ?? window.webkitAudioContext)();
  if (audio.state !== 'running') audio.resume();
}

function ring(at, frequency, length, volume) {
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.frequency.value = frequency;
  g.gain.setValueAtTime(volume, at);
  g.gain.exponentialRampToValueAtTime(0.001, at + length);
  o.connect(g).connect(audio.destination);
  o.start(at);
  o.stop(at + length);
}

export function chaChing() {
  if (!audio) return;
  const now = audio.currentTime;
  // « cha » : le tiroir-caisse, un court souffle métallique
  const noise = audio.createBuffer(1, audio.sampleRate * 0.09, audio.sampleRate);
  noise.getChannelData(0).forEach((_, i, d) => (d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)));
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 3500;
  source.buffer = noise;
  source.connect(filter).connect(audio.destination);
  source.start(now);
  // « ching » : deux notes de clochette qui résonnent
  [[0.1, 1976], [0.17, 2637]].forEach(([delay, f]) => {
    ring(now + delay, f, 0.9, 0.22);
    ring(now + delay, f * 2.76, 0.35, 0.07);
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
    unlockSound();
    chaChing();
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
      await call('subscribe', subscription.toJSON());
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

export function SlotsTab({ call }) {
  const [slots, reload, loadError] = useLoad(call, 'slots');
  const [form, setForm] = useState({ starts_at: '', capacity: 1 });
  const [error, setError] = useState('');

  const send = async (path, body) => {
    setError('');
    try {
      await call(path, body);
    } catch (e) {
      setError(e.message);
    }
    reload();
  };

  return (
    <>
      <form className="fields newslot" onSubmit={(e) => { e.preventDefault(); send('slot', { starts_at: form.starts_at, capacity: Number(form.capacity) }); }}>
        <label>Date et heure<input type="datetime-local" required value={form.starts_at} onChange={(e) => setForm({ ...form, starts_at: e.target.value })} /></label>
        <label>Places<input type="number" required min="1" max="100" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} /></label>
        <button className="btn">Ajouter le créneau</button>
      </form>
      {(error || loadError) && <p role="alert">{error || loadError}</p>}
      {slots?.length === 0 && <p>Aucun créneau à venir. Tant qu’il n’y en a pas, le paiement en espèces n’est pas proposé.</p>}
      {slots?.map((s) => (
        <article key={s.id}>
          <p><b>{slotText(s.starts_at)}</b></p>
          <p>{s.taken} réservé{s.taken > 1 ? 's' : ''} sur {s.capacity}</p>
          <button type="button" className="link" onClick={() => confirm('Fermer ce créneau ? Les commandes déjà prises restent.') && send('slot-close', { id: s.id })}>Fermer ce créneau</button>
        </article>
      ))}
    </>
  );
}

export function Settings({ call }) {
  const [lines, setLines] = useState(null);
  const [message, setMessage] = useState('');
  const run = async () => {
    setMessage('Vérification…');
    try {
      setLines(await call('check'));
      setMessage('');
    } catch (e) {
      setMessage(e.message);
    }
  };
  return (
    <div className="settings">
      <button type="button" className="btn ghost" onClick={run}>Vérifier les réglages</button>
      {message && <p role="status">{message}</p>}
      {lines?.map((l) => (
        <p key={l.name}><b>{l.ok ? '✅' : '❌'} {l.name}</b><br />{l.detail}</p>
      ))}
    </div>
  );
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

// Dernière vérification avant une suppression.
export function ConfirmDialog({ title, children, onCancel, onConfirm }) {
  const dialog = useRef(null);
  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); }, []);
  return (
    <dialog className="welcome sure" ref={dialog} onClose={onCancel} aria-label={title}>
      <h2>{title}</h2>
      {children}
      <button type="button" className="btn ghost" onClick={onCancel}>Garder</button>
      <button type="button" className="btn danger" onClick={onConfirm}>Supprimer définitivement</button>
    </dialog>
  );
}

// « 14 mars », avec le nombre de jours avant le prochain anniversaire.
const birthday = (birth) => {
  const [, m, d] = birth.split('-').map(Number);
  const today = new Date(new Date().toDateString());
  let next = new Date(today.getFullYear(), m - 1, d);
  if (next < today) next = new Date(today.getFullYear() + 1, m - 1, d);
  return { text: next.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }), days: Math.round((next - today) / 86400_000) };
};

export function PromosTab({ call }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ code: '', percent: '', once: true });
  const [error, setError] = useState('');
  const [doomed, setDoomed] = useState(null);
  const load = useCallback(() => call('promos').then(setList).catch((e) => setError(e.message)), [call]);
  useEffect(() => { load(); }, [load]);
  const send = (path, body, after) => {
    setError('');
    call(path, body).then(() => { after?.(); return load(); }).catch((e) => setError(e.message));
  };
  return (
    <>
      <form className="promoform" onSubmit={(e) => { e.preventDefault(); send('promo', { ...form, percent: Number(form.percent) }, () => setForm({ code: '', percent: '', once: true })); }}>
        <input aria-label="Nouveau code" placeholder="Code (ex : EID10)" required maxLength={20} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
        <input aria-label="Réduction en pour cent" placeholder="Réduction en %" type="number" required min="1" max="90" step="1" value={form.percent} onChange={(e) => setForm({ ...form, percent: e.target.value })} />
        <label className="check"><input type="checkbox" checked={form.once} onChange={(e) => setForm({ ...form, once: e.target.checked })} />Une seule fois par cliente</label>
        <button className="btn">Ajouter le code</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {!list && !error && <p role="status">Chargement…</p>}
      {list?.length === 0 && <p>Aucun code promo pour le moment.</p>}
      {list?.map((p) => (
        <article key={p.code}>
          <h2>{p.code}</h2>
          <p>−{p.percent} % sur les articles, {p.once ? 'une fois par cliente' : 'sans limite'}. Utilisé sur {p.uses} commande{p.uses > 1 ? 's' : ''} payée{p.uses > 1 ? 's' : ''}.</p>
          <div className="actions"><button className="link danger" onClick={() => setDoomed(p.code)}>Supprimer</button></div>
        </article>
      ))}
      {doomed && (
        <ConfirmDialog title={`Supprimer le code ${doomed} ?`} onCancel={() => setDoomed(null)} onConfirm={() => { send('promo-delete', { code: doomed }); setDoomed(null); }}>
          <p>Il ne sera plus accepté dans le panier. Les commandes déjà passées ne changent pas.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

export function ClientsTab({ call }) {
  const [doomed, setDoomed] = useState(null);
  const [failed, setFailed] = useState('');
  const [soon, setSoon] = useState(false);
  const [list, setList] = useState(null);
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState('');
  useEffect(() => {
    call('clients').then(setList).catch(() => setList([]));
  }, [call]);
  if (!list) return <p role="status">Chargement…</p>;
  const news = list.filter((c) => c.newsletter).map((c) => c.email);
  const copy = () => navigator.clipboard.writeText(news.join(', ')).then(() => setCopied('Adresses copiées.'), () => setCopied(news.join(', ')));
  const q = search.trim().toLowerCase();
  return (
    <>
      <p>Clientes ayant commandé : {list.filter((c) => c.orders).length}. Inscrites à la newsletter : {news.length}.</p>
      {news.length > 0 && <p><button className="btn" onClick={copy}>Copier les e-mails de la newsletter</button></p>}
      {copied && <p role="status">{copied}</p>}
      <label className="check"><input type="checkbox" checked={soon} onChange={(e) => setSoon(e.target.checked)} />Seulement les anniversaires des 30 prochains jours</label>
      {failed && <p role="alert">{failed}</p>}
      <input type="search" aria-label="Chercher une cliente" placeholder="Nom, e-mail, téléphone ou ville" value={search} onChange={(e) => setSearch(e.target.value)} />
      {list.filter((c) => `${c.name} ${c.email} ${c.phone} ${c.city}`.toLowerCase().includes(q)).filter((c) => !soon || (c.birth && birthday(c.birth).days <= 30)).map((c) => (
        <article key={c.email}>
          <h2>{c.name || c.email}</h2>
          <p><a href={`mailto:${c.email}`}>{c.email}</a>{c.phone && <>, <a href={`tel:${c.phone}`}>{c.phone}</a></>}</p>
          {c.street ? <p>{c.street}, {c.postcode} {c.city}</p> : c.relay_point && <p>{c.relay_point}</p>}
          <p>{c.orders ? `${c.orders} commande${c.orders > 1 ? 's' : ''}, ${euros(c.cents)}` : 'Pas encore de commande'}{c.account ? ', a un compte' : ''}{c.newsletter ? ', newsletter' : ''}</p>
          {c.birth && <p>Anniversaire le {birthday(c.birth).text}{birthday(c.birth).days === 0 ? ' : c’est aujourd’hui !' : `, dans ${birthday(c.birth).days} jours`}</p>}
          <div className="actions">
            {!!c.newsletter && <button className="link danger" onClick={() => setDoomed({ email: c.email, what: 'newsletter' })}>Retirer de la newsletter</button>}
            {!!c.account && <button className="link danger" onClick={() => setDoomed({ email: c.email, what: 'account' })}>Supprimer le compte</button>}
          </div>
        </article>
      ))}
      {doomed && (
        <ConfirmDialog
          title={doomed.what === 'account' ? 'Supprimer ce compte ?' : 'Retirer de la newsletter ?'}
          onCancel={() => setDoomed(null)}
          onConfirm={() => {
            setDoomed(null);
            setFailed('');
            call('client-delete', doomed).then(() => call('clients')).then(setList).catch((e) => setFailed(e.message));
          }}
        >
          <p>{doomed.email}</p>
          <p>{doomed.what === 'account' ? 'Le compte, son profil et son inscription à la newsletter seront effacés. Ses commandes restent dans l’onglet Commandes.' : 'Cette adresse ne sera plus dans la liste de la newsletter.'}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
