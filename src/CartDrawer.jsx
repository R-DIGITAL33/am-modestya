import { useEffect, useState } from 'react';
import { add, canAdd, removeOne, totalCents } from './cart.js';
import { euros, label } from './data.js';

export function CartDrawer({ cart, setCart, find, products, config, onClose }) {
  const [delivery, setDelivery] = useState('relay');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const close = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', close);
    return () => removeEventListener('keydown', close);
  }, [onClose]);

  const shipping = delivery === 'relay' ? config.shipping_cents : 0;
  const ready = config.payments && shipping !== null;

  const pay = async () => {
    setSending(true);
    setError('');
    try {
      const r = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify({ delivery, items: cart }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      location.assign(data.url);
    } catch (e) {
      setError(e.message || 'Le paiement n’a pas pu démarrer. Réessayez.');
      setSending(false);
    }
  };

  return (
    <div className="veil" onClick={onClose}>
      <aside role="dialog" aria-label="Votre panier" onClick={(e) => e.stopPropagation()}>
        <button className="link close" autoFocus onClick={onClose}>Fermer</button>
        <h2>Votre panier</h2>
        {cart.length === 0 && <p>Votre panier est vide.</p>}
        {cart.map((l) => {
          const p = find(l.id);
          if (!p) return null;
          return (
            <div className="line" key={`${l.id}-${l.gift}`}>
              <span>{label(p)}{l.gift && <small>avec boîte cadeau</small>}</span>
              <span className="qty">
                <button onClick={() => setCart(removeOne(cart, l.id, l.gift))} aria-label={`Retirer un ${label(p)}`}>−</button>
                {l.qty}
                <button onClick={() => setCart(add(cart, p, l.gift))} disabled={!canAdd(cart, p)} aria-label={`Ajouter un ${label(p)}`}>+</button>
              </span>
            </div>
          );
        })}
        {cart.length > 0 && (
          <>
            <fieldset>
              <legend>Réception</legend>
              <label><input type="radio" name="delivery" checked={delivery === 'relay'} onChange={() => setDelivery('relay')} />
                <span>Point relais Mondial Relay<small>{config.shipping_cents === null ? 'Frais d’envoi bientôt affichés' : euros(config.shipping_cents)}</small></span></label>
              <label><input type="radio" name="delivery" checked={delivery === 'pickup'} onChange={() => setDelivery('pickup')} />
                <span>Retrait à Bordeaux<small>Gratuit, créneau convenu après la commande</small></span></label>
            </fieldset>
            <p className="price"><span>{euros(totalCents(cart, products) + (shipping ?? 0))}</span><em>Total</em></p>
            <button className="btn" disabled={!ready || sending} onClick={pay}>
              {!ready ? 'Paiement bientôt disponible' : sending ? 'Ouverture du paiement…' : 'Payer avec Apple Pay ou carte'}
            </button>
            {error && <p role="alert">{error}</p>}
          </>
        )}
      </aside>
    </div>
  );
}
