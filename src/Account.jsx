import { useCallback, useEffect, useState } from 'react';
import { euros, slotText } from './data.js';
import { Link } from './router.jsx';

const itemName = (i) => `${i.quantity} × ${i.product === 'tapis' ? 'Tapis' : 'Tote bag'} ${i.name}${i.gift_box === 1 ? ' (boîte cadeau)' : i.gift_box === 2 ? ' (offert)' : ''}`;

const step = (o) => {
  if (o.status === 'completed') return o.delivery === 'pickup' ? 'Remise' : 'Livrée';
  if (o.status === 'shipped') return 'Expédiée';
  if (o.prepared_at) return o.delivery === 'pickup' ? 'Prête à retirer' : 'Préparée, bientôt expédiée';
  return o.status === 'to_collect' ? 'Réservée, à payer au retrait' : 'Payée, en préparation';
};

export const loadAccount = () => fetch('/api/account').then((r) => (r.ok ? r.json() : { customer: null }));

export function Account() {
  const [data, setData] = useState(null);
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => loadAccount().then(setData).catch(() => setData({ customer: null })), []);
  useEffect(() => { load(); }, [load]);

  const post = async (path, body) => {
    setBusy(true);
    setError('');
    try {
      const r = await fetch(`/api/account/${path}`, { method: 'POST', body: JSON.stringify(body ?? {}) });
      if (!r.ok) throw new Error((await r.json()).error);
      setForm({ email: '', password: '' });
      await load();
    } catch (e) {
      setError(e.message || 'Réessayez dans un instant.');
    }
    setBusy(false);
  };

  if (!data) return <section className="page narrow center"><p role="status">Chargement…</p></section>;

  if (!data.customer) {
    const signup = mode === 'signup';
    return (
      <section className="page narrow account">
        <h1>{signup ? 'Créer un compte' : 'Se connecter'}</h1>
        <form className="card-box" onSubmit={(e) => { e.preventDefault(); post(mode, form); }}>
          <label>E-mail<input type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
          <label>Mot de passe{signup && ' (8 caractères minimum)'}<input type="password" required minLength={signup ? 8 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
          {error && <p role="alert">{error}</p>}
          <button className="btn" disabled={busy}>{signup ? 'Créer mon compte' : 'Me connecter'}</button>
          <button type="button" className="link" onClick={() => { setMode(signup ? 'login' : 'signup'); setError(''); }}>{signup ? 'J’ai déjà un compte' : 'Créer un compte'}</button>
          {!signup && <small>Mot de passe oublié ? Écrivez-nous sur Instagram.</small>}
        </form>
      </section>
    );
  }

  return (
    <section className="page narrow account">
      <h1>Mes commandes</h1>
      <p className="center">{data.customer.email}</p>
      {data.orders.length === 0 && <p className="center">Les commandes passées en étant connectée s’affichent ici. <Link to="/catalogue">Voir le catalogue</Link></p>}
      {data.orders.map((o) => (
        <article className="card-box" key={o.number}>
          <p><span className="step">{step(o)}</span></p>
          <p><b>{o.number}</b>, {new Date(`${o.created_at.replace(' ', 'T')}Z`).toLocaleDateString('fr-FR')}, {euros(o.total_cents)}</p>
          <p>{o.items.map(itemName).join(', ')}</p>
          {o.starts_at && <p>Retrait {slotText(o.starts_at)}</p>}
          {o.delivery === 'relay' && o.relay_point && <p>{o.relay_point}</p>}
          {o.tracking_number && (
            <p>Suivi Mondial Relay : <a href={`https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=${encodeURIComponent(o.tracking_number)}&codePostal=${encodeURIComponent(o.postcode ?? '')}`} target="_blank" rel="noreferrer">{o.tracking_number}</a></p>
          )}
        </article>
      ))}
      {error && <p role="alert">{error}</p>}
      <p className="center"><button className="link" disabled={busy} onClick={() => post('logout')}>Se déconnecter</button></p>
      <p className="center"><button className="link" disabled={busy} onClick={() => confirm('Supprimer votre compte ? Cette action est définitive.') && post('delete')}>Supprimer mon compte</button></p>
    </section>
  );
}
