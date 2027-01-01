import { useEffect, useState } from 'react';
import { add, canAdd, cartGrams, removeOne, shippingFor, totalCents } from './cart.js';
import { euros, label } from './data.js';

function RelayPicker({ grams, chosen, onChoose }) {
  const [postcode, setPostcode] = useState('');
  const [list, setList] = useState(null);
  const [message, setMessage] = useState('');

  const search = async (e) => {
    e.preventDefault();
    setMessage('Recherche…');
    onChoose(null);
    try {
      const r = await fetch(`/api/relays?cp=${encodeURIComponent(postcode)}&g=${grams}`);
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setList(data);
      setMessage(data.length ? '' : 'Aucun point relais près de ce code postal.');
    } catch (err) {
      setList(null);
      setMessage(err.message || 'La recherche ne répond pas. Réessayez.');
    }
  };

  return (
    <div className="relays">
      <form onSubmit={search}>
        <input inputMode="numeric" autoComplete="postal-code" maxLength={5} placeholder="Code postal" aria-label="Code postal" value={postcode} onChange={(e) => setPostcode(e.target.value.trim())} />
        <button type="submit">Chercher</button>
      </form>
      {message && <p role="status">{message}</p>}
      {list?.map((p) => (
        <label key={p.id}>
          <input type="radio" name="relay" checked={chosen?.id === p.id} onChange={() => onChoose(p)} />
          <span>{p.name}<small>{p.address}</small></span>
        </label>
      ))}
    </div>
  );
}

export function CartDrawer({ cart, setCart, find, products, config, onClose }) {
  const [delivery, setDelivery] = useState('relay');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [relay, setRelay] = useState(null);

  useEffect(() => {
    const close = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', close);
    return () => removeEventListener('keydown', close);
  }, [onClose]);

  const grams = cartGrams(cart, products) + (config.packaging_grams ?? 0);
  const relayCents = shippingFor(grams, config.shipping_grid);
  const homeCents = shippingFor(grams, config.home_grid);
  const costs = { relay: relayCents, home: homeCents, pickup: 0 };
  const shipping = costs[delivery];
  const needRelay = delivery === 'relay' && config.relay_search && !relay;
  const ready = config.payments && shipping !== null;
  const kilos = `${(grams / 1000).toFixed(1).replace('.', ',')} kg`;
  const note = (cents, grid) =>
    !grid ? 'Frais d’envoi bientôt affichés' : cents === null ? `Colis trop lourd pour l’envoi (${kilos})` : `${euros(cents)} pour ${kilos}`;

  // Colis hors grille : on bascule sur le retrait, toujours possible.
  useEffect(() => {
    const grid = { relay: config.shipping_grid, home: config.home_grid }[delivery];
    if (grid && shipping === null) setDelivery('pickup');
  }, [shipping, delivery, config.shipping_grid, config.home_grid]);

  const pay = async () => {
    setSending(true);
    setError('');
    try {
      const r = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify({ delivery, items: cart, relay: delivery === 'relay' ? relay : undefined }) });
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
              <label><input type="radio" name="delivery" checked={delivery === 'relay'} disabled={relayCents === null && !!config.shipping_grid} onChange={() => setDelivery('relay')} />
                <span>Point relais Mondial Relay<small>{note(relayCents, config.shipping_grid)}</small></span></label>
              {delivery === 'relay' && config.relay_search && <RelayPicker grams={grams} chosen={relay} onChoose={setRelay} />}
              <label><input type="radio" name="delivery" checked={delivery === 'home'} disabled={homeCents === null && !!config.home_grid} onChange={() => setDelivery('home')} />
                <span>Chez moi avec Mondial Relay<small>{note(homeCents, config.home_grid)}</small></span></label>
              <label><input type="radio" name="delivery" checked={delivery === 'pickup'} onChange={() => setDelivery('pickup')} />
                <span>Retrait à Bordeaux<small>Gratuit, créneau convenu après la commande</small></span></label>
            </fieldset>
            <p className="price"><span>{euros(totalCents(cart, products) + (shipping ?? 0))}</span><em>Total{delivery !== 'pickup' && shipping !== null && <small>dont {euros(shipping)} d’envoi</small>}</em></p>
            <button className="btn" disabled={!ready || needRelay || sending} onClick={pay}>
              {!ready ? 'Paiement bientôt disponible' : needRelay ? 'Choisissez un point relais' : sending ? 'Ouverture du paiement…' : 'Payer avec Apple Pay ou carte'}
            </button>
            {error && <p role="alert">{error}</p>}
          </>
        )}
      </aside>
    </div>
  );
}
