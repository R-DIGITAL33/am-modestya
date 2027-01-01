import { useEffect, useState } from 'react';
import { add, canAdd, cartGrams, removeOne, shippingFor, totalCents } from './cart.js';
import { euros, label } from './data.js';

const FIELDS = [
  ['first', 'Prénom', 'given-name'],
  ['last', 'Nom', 'family-name'],
  ['email', 'E-mail', 'email', { type: 'email' }],
  ['phone', 'Téléphone', 'tel', { type: 'tel' }],
];
const ADDRESS = [
  ['street', 'Numéro et rue', 'street-address'],
  ['postcode', 'Code postal', 'postal-code', { inputMode: 'numeric', pattern: '[0-9]{5}', maxLength: 5 }],
  ['city', 'Ville', 'address-level2'],
];
// Gardé tant que le site est ouvert, pour ne pas retaper après avoir fermé le panier.
let remembered = {};

// Les points relais les plus proches du code postal de la cliente.
function RelayPicker({ postcode, grams, chosen, onChoose }) {
  const [list, setList] = useState([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setList([]);
    onChoose(null);
    if (!/^\d{5}$/.test(postcode)) {
      setMessage('Saisissez votre code postal pour voir les points relais les plus proches.');
      return;
    }
    const stop = new AbortController();
    setMessage('Recherche des points relais…');
    fetch(`/api/relays?cp=${postcode}&g=${grams}`, { signal: stop.signal })
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) throw new Error(data.error);
        setList(data);
        setMessage(data.length ? 'Choisissez votre point relais.' : 'Aucun point relais près de ce code postal.');
      })
      .catch((e) => e.name !== 'AbortError' && setMessage(e.message || 'La recherche ne répond pas. Réessayez.'));
    return () => stop.abort();
  }, [postcode, grams, onChoose]);

  return (
    <div className="relays">
      <p role="status">{message}</p>
      {list.map((p) => (
        <label key={p.id}>
          <input type="radio" name="relay" checked={chosen?.id === p.id} onChange={() => onChoose(p)} />
          <span>{p.name}<small>{p.address}{p.meters ? `, à ${p.meters < 1000 ? `${p.meters} m` : `${(p.meters / 1000).toFixed(1).replace('.', ',')} km`}` : ''}</small></span>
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
  const [customer, setCustomer] = useState(remembered);
  const field = ([key, name, autoComplete, props]) => (
    <input key={key} className={key} required placeholder={name} aria-label={name} autoComplete={autoComplete} {...props}
      value={customer[key] ?? ''} onChange={(e) => setCustomer((remembered = { ...customer, [key]: e.target.value }))} />
  );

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

  const pay = async (e) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      const r = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify({ delivery, items: cart, customer, relay: delivery === 'relay' ? relay : undefined }) });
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
          <form onSubmit={pay}>
            <fieldset>
              <legend>Réception</legend>
              <label><input type="radio" name="delivery" checked={delivery === 'relay'} disabled={relayCents === null && !!config.shipping_grid} onChange={() => setDelivery('relay')} />
                <span>Point relais Mondial Relay<small>{note(relayCents, config.shipping_grid)}</small></span></label>
              <label><input type="radio" name="delivery" checked={delivery === 'home'} disabled={homeCents === null && !!config.home_grid} onChange={() => setDelivery('home')} />
                <span>Chez moi avec Mondial Relay<small>{note(homeCents, config.home_grid)}</small></span></label>
              <label><input type="radio" name="delivery" checked={delivery === 'pickup'} onChange={() => setDelivery('pickup')} />
                <span>Retrait à Bordeaux<small>Gratuit, créneau convenu après la commande</small></span></label>
            </fieldset>
            <fieldset className="contact">
              <legend>{delivery === 'pickup' ? 'Vos coordonnées' : 'Votre adresse de livraison'}</legend>
              {FIELDS.map(field)}
              {delivery !== 'pickup' && ADDRESS.map(field)}
            </fieldset>
            {delivery === 'relay' && config.relay_search && (
              <RelayPicker postcode={customer.postcode?.trim() ?? ''} grams={grams} chosen={relay} onChoose={setRelay} />
            )}
            <p className="price"><span>{euros(totalCents(cart, products) + (shipping ?? 0))}</span><em>Total{delivery !== 'pickup' && shipping !== null && <small>dont {euros(shipping)} d’envoi</small>}</em></p>
            <button className="btn" disabled={!ready || needRelay || sending}>
              {!ready ? 'Paiement bientôt disponible' : needRelay ? 'Choisissez un point relais' : sending ? 'Ouverture du paiement…' : 'Payer avec Apple Pay ou carte'}
            </button>
            {error && <p role="alert">{error}</p>}
          </form>
        )}
      </aside>
    </div>
  );
}
