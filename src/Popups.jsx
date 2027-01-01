import { useEffect, useRef, useState } from 'react';

const read = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
export const write = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // stockage indisponible : la question sera reposée
  }
};

// Choix des cookies : « yes », « no », ou null tant que rien n'est choisi.
export function useConsent() {
  const [consent, set] = useState(() => read('am-consent'));
  return [consent, (v) => { write('am-consent', v); set(v); }];
}

export function CookieBanner({ onChoose }) {
  return (
    <div className="cookies" role="region" aria-label="Cookies">
      <p>Nous gardons votre panier sur cet appareil. Avec votre accord, nous comptons aussi les visites, sans publicité ni revente.</p>
      <div>
        <button className="btn ghost" onClick={() => onChoose('no')}>Refuser</button>
        <button className="btn" onClick={() => onChoose('yes')}>Accepter</button>
      </div>
    </div>
  );
}

// Première visite : inscription à la newsletter contre le code de bienvenue.
export function Welcome() {
  const dialog = useRef(null);
  const [email, setEmail] = useState('');
  const [state, setState] = useState('ask');
  const [error, setError] = useState('');

  useEffect(() => {
    if (read('am-welcome')) return;
    const t = setTimeout(() => {
      write('am-welcome', '1');
      dialog.current?.showModal();
    }, 2500);
    return () => clearTimeout(t);
  }, []);

  const send = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const r = await fetch('/api/newsletter', { method: 'POST', body: JSON.stringify({ email }) });
      if (!r.ok) throw new Error((await r.json()).error);
      write('am-promo', 'BIENVENUE');
      setState('done');
    } catch (err) {
      setError(err.message || 'Inscription impossible pour le moment.');
    }
  };
  const close = () => dialog.current.close();

  return (
    <dialog className="welcome" ref={dialog} aria-labelledby="welcome-title">
      {state === 'ask' ? (
        <form onSubmit={send}>
          <h2 id="welcome-title">5 % sur votre première commande</h2>
          <p>Inscrivez-vous à la newsletter pour recevoir le code de bienvenue.</p>
          <input type="email" required autoComplete="email" aria-label="Votre e-mail" placeholder="Votre e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <p role="alert">{error}</p>}
          <button className="btn">Recevoir mon code</button>
          <button type="button" className="link" onClick={close}>Non merci</button>
          <small>Pour vous désinscrire, écrivez-nous sur Instagram.</small>
        </form>
      ) : (
        <div>
          <h2 id="welcome-title">Bienvenue</h2>
          <p>Votre code : <b>BIENVENUE</b>, 5 % sur les articles. Il vous attend dans le panier.</p>
          <button className="btn" onClick={close}>Continuer</button>
        </div>
      )}
    </dialog>
  );
}
