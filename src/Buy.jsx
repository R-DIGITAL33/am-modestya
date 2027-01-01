import { useEffect, useState } from 'react';
import { GIFT_CENTS, canAdd } from './cart.js';
import { euros, stockText } from './data.js';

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

export function BuyActions({ product, cart, onAdd, onBuy }) {
  return (
    <>
      <p className="price"><span>{product ? euros(product.price_cents) : '29 €'}</span><em>{stockText(product)}</em></p>
      <div className="actions">
        <button className="btn" disabled={!product || !canAdd(cart, product)} onClick={onBuy}>Acheter maintenant</button>
        <AddButton product={product} cart={cart} onAdd={onAdd} />
      </div>
    </>
  );
}
