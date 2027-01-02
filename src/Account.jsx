import { useCallback, useEffect, useState } from 'react';
import { RUGS, TOTE_PHOTOS, euros, slotText } from './data.js';
import { productName } from './cart.js';
import { Link } from './router.jsx';
import { paypalLink } from './paypal.js';

const itemName = (i) => `${i.quantity} × ${productName(i)}${i.gift_box === 1 ? ' (boîte cadeau)' : i.gift_box === 2 ? ' (offert)' : ''}`;
const thumb = (i) => (i.product === 'autre' ? i.image && `/api/image/${i.image}` : i.product === 'tote' ? TOTE_PHOTOS[0][0] : RUGS.find((r) => r.id === i.variant_id)?.photos[0][0]);
const waiting = (o) => o.paypal && o.status === 'reserved';
const day = (text) => new Date(`${text.replace(' ', 'T')}Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// Étapes affichées sous chaque commande, et celle où elle se trouve.
const steps = (o) =>
  o.delivery === 'pickup'
    ? ['Commande reçue', o.status === 'to_collect' ? 'À payer au retrait' : 'Payée', 'Prête', 'Remise']
    : ['Commande reçue', 'Payée', 'Préparée', 'Expédiée', 'Livrée'];
const reached = (o) => {
  if (waiting(o)) return 0;
  if (o.status === 'completed') return steps(o).length - 1;
  if (o.status === 'shipped') return 3;
  return o.prepared_at ? 2 : 1;
};

export const loadAccount = () => fetch('/api/account').then((r) => (r.ok ? r.json() : { customer: null }));

// Envoie un formulaire à l'espace client et garde le message à afficher.
function useSend(after) {
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const send = async (path, body, done) => {
    setBusy(true);
    setMessage(null);
    try {
      const r = await fetch(`/api/account/${path}`, { method: 'POST', body: JSON.stringify(body ?? {}) });
      if (!r.ok) throw new Error((await r.json()).error);
      await after();
      if (done) setMessage({ ok: true, text: done });
    } catch (e) {
      setMessage({ ok: false, text: e.message || 'Réessayez dans un instant.' });
    }
    setBusy(false);
  };
  const note = message && <p className={message.ok ? 'saved' : undefined} role={message.ok ? 'status' : 'alert'}>{message.text}</p>;
  return { send, busy, note, clear: () => setMessage(null) };
}

// Les champs d'un formulaire : [clé, libellé, attributs].
function useFields(initial) {
  const [form, setForm] = useState(initial);
  const field = (key, name, props) => (
    <label key={key} className={`f-${key}`}>
      {name}
      <input value={form[key] ?? ''} onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))} {...props} />
    </label>
  );
  return [form, setForm, field];
}

const birthProps = { type: 'date', autoComplete: 'bday', min: '1900-01-01', max: new Date().toISOString().slice(0, 10) };

function Password({ label, value, onChange, ...props }) {
  const [shown, setShown] = useState(false);
  return (
    <label>
      {label}
      <span className="secret">
        <input type={shown ? 'text' : 'password'} required value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...props} />
        <button type="button" onClick={() => setShown(!shown)}>{shown ? 'Masquer' : 'Afficher'}</button>
      </span>
    </label>
  );
}

// Lien reçu par e-mail : choisir un nouveau mot de passe.
function Reset({ token, reload }) {
  const [password, setPassword] = useState('');
  const { send, busy, note } = useSend(async () => { history.replaceState(null, '', '/compte'); await reload(); });
  return (
    <section className="page narrow account">
      <h1>Nouveau mot de passe</h1>
      <form className="card-box" onSubmit={(e) => { e.preventDefault(); send('reset', { token, password }); }}>
        <Password label="Nouveau mot de passe (8 caractères minimum)" value={password} minLength={8} autoComplete="new-password" onChange={setPassword} />
        {note}
        <button className="btn" disabled={busy}>Enregistrer et me connecter</button>
      </form>
    </section>
  );
}

function Welcome({ reload, mail }) {
  const [mode, setMode] = useState('login');
  const [form, setForm, field] = useFields({});
  const { send, busy, note, clear } = useSend(reload);
  const signup = mode === 'signup';
  const pick = (m) => { setMode(m); clear(); };
  const forgot = useSend(async () => {});

  if (mode === 'forgot') {
    return (
      <section className="page narrow account">
        <h1>Mot de passe oublié</h1>
        <form className="card-box" onSubmit={(e) => { e.preventDefault(); forgot.send('forgot', { email: form.email }, 'Si un compte existe avec cette adresse, un e-mail vient de partir. Pensez à regarder dans les indésirables.'); }}>
          {field('email', 'E-mail', { type: 'email', required: true, autoComplete: 'email' })}
          {forgot.note}
          <button className="btn" disabled={forgot.busy}>Recevoir le lien</button>
          <button type="button" className="link" onClick={() => pick('login')}>Revenir à la connexion</button>
        </form>
      </section>
    );
  }

  return (
    <section className="page account">
      <h1>Mon compte</h1>
      <div className="entry">
        <div className="card-box">
          <div className="tabs" role="tablist">
            <button role="tab" aria-selected={!signup} onClick={() => pick('login')}>Se connecter</button>
            <button role="tab" aria-selected={signup} onClick={() => pick('signup')}>Créer un compte</button>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(mode, form); }}>
            {signup && (
              <div className="pair">
                {field('first', 'Prénom', { required: true, autoComplete: 'given-name' })}
                {field('last', 'Nom', { required: true, autoComplete: 'family-name' })}
              </div>
            )}
            {field('email', 'E-mail', { type: 'email', required: true, autoComplete: 'email' })}
            {signup && field('phone', 'Téléphone', { type: 'tel', required: true, autoComplete: 'tel' })}
            {signup && field('birth', 'Date de naissance (facultatif, pour l’offre anniversaire)', birthProps)}
            <Password label={signup ? 'Mot de passe (8 caractères minimum)' : 'Mot de passe'} value={form.password} minLength={signup ? 8 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} onChange={(password) => setForm((f) => ({ ...f, password }))} />
            {signup && <label className="check"><input type="checkbox" checked={!!form.newsletter} onChange={(e) => setForm((f) => ({ ...f, newsletter: e.target.checked }))} />Recevoir la newsletter</label>}
            {note}
            <button className="btn" disabled={busy}>{signup ? 'Créer mon compte' : 'Me connecter'}</button>
            {!signup && (mail
              ? <button type="button" className="link" onClick={() => { forgot.clear(); pick('forgot'); }}>Mot de passe oublié ?</button>
              : <small>Mot de passe oublié ? Écrivez-nous sur Instagram.</small>)}
          </form>
        </div>
        <ul className="perks">
          <li><b>Suivez vos colis</b>L’état de chaque commande et son numéro de suivi.</li>
          <li><b>Commandez plus vite</b>Vos coordonnées sont déjà remplies dans le panier.</li>
          <li><b>Gardez votre historique</b>Toutes les commandes passées avec votre compte.</li>
        </ul>
      </div>
    </section>
  );
}

function Order({ o, paypal }) {
  const at = reached(o);
  return (
    <article className="card-box order">
      <header>
        <div><b>{o.number}</b><span>{day(o.created_at)}</span></div>
        <b>{euros(o.total_cents)}</b>
      </header>
      <ol className="track">
        {steps(o).map((name, i) => <li key={name} className={i <= at ? 'done' : undefined} aria-current={i === at ? 'step' : undefined}>{name}</li>)}
      </ol>
      <ul className="lines">
        {o.items.map((i) => <li key={`${i.variant_id}-${i.gift_box}`}><img src={thumb(i)} alt="" />{itemName(i)}</li>)}
      </ul>
      {o.starts_at && <p>Retrait {slotText(o.starts_at, o.ends_at)}</p>}
      {o.delivery === 'relay' && o.relay_point && <p>Point relais : {o.relay_point}</p>}
      {waiting(o) && paypal && (
        <>
          <p>En attente de votre paiement PayPal. Écrivez <b>{o.number}</b> dans le message du paiement. Si PayPal n’affiche pas le montant, tapez <b>{euros(o.total_cents)}</b>.</p>
          <a className="btn paypal" href={paypalLink(paypal, o.total_cents)} target="_blank" rel="noreferrer">Payer {euros(o.total_cents)} sur PayPal</a>
        </>
      )}
      {o.tracking_number && (
        <a className="btn ghost" href={`https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=${encodeURIComponent(o.tracking_number)}&codePostal=${encodeURIComponent(o.postcode ?? '')}`} target="_blank" rel="noreferrer">Suivre mon colis {o.tracking_number}</a>
      )}
    </article>
  );
}

// Rattache une commande passée sans compte avec le même e-mail.
function Claim({ reload }) {
  const [form, setForm, field] = useFields({});
  const { send, busy, note } = useSend(async () => { setForm({}); await reload(); });
  return (
    <form className="card-box" onSubmit={(e) => { e.preventDefault(); send('claim', form, 'Commande ajoutée.'); }}>
      <h2>Une commande passée sans compte ?</h2>
      {field('number', 'Son numéro (AM-…), si elle a été passée avec le même e-mail', { required: true, autoCapitalize: 'characters' })}
      {note}
      <button className="btn ghost" disabled={busy}>Ajouter à mon compte</button>
    </form>
  );
}

function Profile({ customer, reload }) {
  const [form, setForm, field] = useFields({ ...customer.profile, newsletter: customer.newsletter });
  const { send, busy, note } = useSend(reload);
  return (
    <form className="card-box" onSubmit={(e) => { e.preventDefault(); send('profile', form, 'Profil enregistré.'); }}>
      <h2>Mes informations</h2>
      <div className="pair">
        {field('first', 'Prénom', { autoComplete: 'given-name' })}
        {field('last', 'Nom', { autoComplete: 'family-name' })}
        {field('phone', 'Téléphone', { type: 'tel', autoComplete: 'tel' })}
        {field('birth', 'Date de naissance', birthProps)}
      </div>
      <h2>Mon adresse</h2>
      {field('street', 'Numéro et rue', { autoComplete: 'street-address' })}
      <div className="pair">
        {field('postcode', 'Code postal', { inputMode: 'numeric', maxLength: 5, autoComplete: 'postal-code' })}
        {field('city', 'Ville', { autoComplete: 'address-level2' })}
      </div>
      <label className="check"><input type="checkbox" checked={!!form.newsletter} onChange={(e) => setForm((f) => ({ ...f, newsletter: e.target.checked }))} />Recevoir la newsletter</label>
      {note}
      <button className="btn" disabled={busy}>Enregistrer</button>
    </form>
  );
}

function Security({ customer, reload }) {
  const [mail, setMail, mailField] = useFields({ email: customer.email });
  const [pass, setPass] = useState({});
  const emailSend = useSend(reload);
  const passSend = useSend(async () => { setPass({}); await reload(); });
  const remove = useSend(reload);
  return (
    <>
      <form className="card-box" onSubmit={(e) => { e.preventDefault(); emailSend.send('email', mail, 'E-mail modifié.'); }}>
        <h2>Mon e-mail</h2>
        {mailField('email', 'E-mail', { type: 'email', required: true, autoComplete: 'email' })}
        <Password label="Mot de passe actuel" value={mail.password} autoComplete="current-password" onChange={(password) => setMail((f) => ({ ...f, password }))} />
        {emailSend.note}
        <button className="btn" disabled={emailSend.busy}>Changer mon e-mail</button>
      </form>
      <form className="card-box" onSubmit={(e) => { e.preventDefault(); passSend.send('password', pass, 'Mot de passe modifié.'); }}>
        <h2>Mon mot de passe</h2>
        <Password label="Mot de passe actuel" value={pass.password} autoComplete="current-password" onChange={(password) => setPass((f) => ({ ...f, password }))} />
        <Password label="Nouveau mot de passe (8 caractères minimum)" value={pass.next} minLength={8} autoComplete="new-password" onChange={(next) => setPass((f) => ({ ...f, next }))} />
        {passSend.note}
        <button className="btn" disabled={passSend.busy}>Changer mon mot de passe</button>
      </form>
      <p className="center"><button type="button" className="link" disabled={remove.busy} onClick={() => confirm('Supprimer votre compte ? Cette action est définitive.') && remove.send('delete')}>Supprimer mon compte</button></p>
      {remove.note}
    </>
  );
}

export function Account({ mail, favs }) {
  const [data, setData] = useState(null);
  const token = location.hash.match(/^#reset=([0-9a-f]{64})$/)?.[1];
  const [tab, setTab] = useState('orders');
  const load = useCallback(() => loadAccount().then(setData).catch(() => setData({ customer: null })), []);
  useEffect(() => { load(); }, [load]);
  const out = useSend(async () => { setTab('orders'); favs.clear(); await load(); });
  const { sync } = favs;
  useEffect(() => sync(data?.customer), [data, sync]);

  if (token) return <Reset token={token} reload={load} />;
  if (!data) return <section className="page narrow center"><p role="status">Chargement…</p></section>;
  if (!data.customer) return <Welcome reload={load} mail={mail} />;
  const { customer, orders } = data;
  const current = orders.filter((o) => o.status !== 'completed').length;
  const missing = ['first', 'last', 'phone', 'birth', 'street', 'postcode', 'city'].filter((k) => !customer.profile[k]).length;

  return (
    <section className="page narrow account">
      <div className="hello">
        <span className="avatar" aria-hidden="true">{(customer.profile.first ?? customer.email)[0].toUpperCase()}</span>
        <div>
          <h1>Bonjour{customer.profile.first ? ` ${customer.profile.first}` : ''}</h1>
          <p>{customer.email}</p>
        </div>
        <button type="button" className="link" disabled={out.busy} onClick={() => out.send('logout')}>Se déconnecter</button>
      </div>
      <dl className="tiles">
        <div><dt>Commandes</dt><dd>{orders.length}</dd></div>
        <div><dt>En cours</dt><dd>{current}</dd></div>
      </dl>
      {missing > 0 && tab !== 'profile' && <p className="complete">Il manque des informations à votre profil. <button type="button" className="link" onClick={() => setTab('profile')}>Le compléter</button></p>}
      <div className="tabs" role="tablist">
        {[['orders', 'Mes commandes'], ['profile', 'Mon profil'], ['security', 'Connexion']].map(([id, name]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{name}</button>
        ))}
      </div>
      {out.note}
      {tab === 'orders' && (orders.length === 0 ? (
        <div className="card-box center">
          <h2>Pas encore de commande</h2>
          <p>Vos commandes passées avec ce compte apparaîtront ici.</p>
          <Link className="btn" to="/catalogue">Voir le catalogue</Link>
        </div>
      ) : orders.map((o) => <Order key={o.number} o={o} paypal={data.paypal} />))}
      {tab === 'orders' && <Claim reload={load} />}
      {tab === 'profile' && <Profile customer={customer} reload={load} />}
      {tab === 'security' && <Security customer={customer} reload={async () => { const d = await loadAccount(); if (!d.customer) favs.clear(); setData(d); }} />}
    </section>
  );
}
