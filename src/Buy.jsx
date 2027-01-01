import { useEffect, useState } from 'react';
import { GIFT_CENTS, canAdd } from './cart.js';
import { euros, stockText } from './data.js';
import { HeartIcon } from './Icons.jsx';

export function AddButton({ product, cart, onAdd }) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(false), 1600);
    return () => clearTimeout(t);
  }, [done]);
  return (
    <button className={done ? 'btn ghost done' : 'btn ghost'} disabled={!product || !canAdd(cart, product)} onClick={() => { onAdd(); setDone(true); }}>
      <span aria-live="polite">{done ? '✓ Ajouté' : 'Ajouter au panier'}</span>
    </button>
  );
}

// La vraie photo de la boîte ; à défaut, une icône avec la couleur du ruban.
export function GiftToggle({ on, onChange, rug }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="gift" onClick={() => onChange(!on)}>
      {rug.box
        ? <img src={rug.box[0]} alt="" />
        : <em className="boxicon" style={{ '--ribbon': rug.ribbon }} aria-hidden="true" />}
      <span><b>Offrir dans sa boîte cadeau</b>+ {euros(GIFT_CENTS)}, avec son ruban assorti<small>Boîte de 30 × 30 × 10 cm</small></span>
      <i aria-hidden="true" />
    </button>
  );
}

export function Swatches({ rugs, value, onChange }) {
  return (
    <div className="swatches" role="group" aria-label="Couleur">
      {rugs.map((r) => (
        <button key={r.id} aria-pressed={r.id === value} onClick={() => onChange(r.id)}>
          <i style={{ background: r.dot }} />
          {r.name}
        </button>
      ))}
    </div>
  );
}

export function Heart({ id, name, favs }) {
  const on = favs.has(id);
  return (
    <button type="button" className="heart" aria-pressed={on} aria-label={on ? `Retirer ${name} des favoris` : `Ajouter ${name} aux favoris`} onClick={() => favs.toggle(id)}>
      <HeartIcon />
    </button>
  );
}

// Article épuisé : la boutique garde l'adresse et écrit elle-même à son retour.
export function Restock({ id }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState(null);
  const send = async (e) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      const r = await fetch('/api/alerts', { method: 'POST', body: JSON.stringify({ id, email }) });
      if (!r.ok) throw new Error((await r.json()).error);
      setState({ done: true });
    } catch (err) {
      setState({ error: err.message || 'Réessayez dans un instant.' });
    }
  };
  if (state?.done) return <p className="restock" role="status"><b>C’est noté.</b> Nous vous écrirons dès son retour.</p>;
  return (
    <form className="restock" onSubmit={send}>
      <p><b>Prévenez-moi à son retour</b></p>
      <div>
        <input type="email" required autoComplete="email" placeholder="Votre e-mail" aria-label="Votre e-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className="btn" disabled={state?.busy}>Me prévenir</button>
      </div>
      {state?.error && <p role="alert">{state.error}</p>}
      <small>Votre adresse sert seulement à vous prévenir pour cet article.</small>
    </form>
  );
}

export function BuyActions({ product, cart, onAdd, onBuy }) {
  return (
    <>
      <p className="price"><span>{product ? euros(product.price_cents) : '29 €'}</span><em>{stockText(product)}</em></p>
      {product?.stock === 0 ? <Restock key={product.id} id={product.id} /> : (
        <div className="actions">
          <button className="btn" disabled={!product || !canAdd(cart, product)} onClick={onBuy}>Acheter maintenant</button>
          <AddButton product={product} cart={cart} onAdd={onAdd} />
        </div>
      )}
    </>
  );
}
