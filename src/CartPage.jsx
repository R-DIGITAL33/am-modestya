import { useEffect, useState } from 'react';
import { GIFT_CENTS, add, canAdd, cartGrams, removeOne, shippingFor, totalCents } from './cart.js';
import { RUGS, TOTE_PHOTOS, euros, label, slotText } from './data.js';
import { Link } from './router.jsx';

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
const MODES = [
  ['relay', 'Point relais', 'Mondial Relay, près de chez vous'],
  ['home', 'À domicile', 'Mondial Relay, à votre porte'],
  ['pickup', 'Retrait à Bordeaux', 'Sans frais d’envoi'],
];

// La saisie est gardée le temps de la visite : on la retrouve après un détour par le catalogue ou le paiement.
function remember(key, initial) {
  const [value, setValue] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(key)) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      // stockage indisponible : la saisie reste le temps de la page
    }
  }, [key, value]);
  return [value, setValue];
}

const distance = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
const photo = (id) => (id === 'tote' ? TOTE_PHOTOS[0][0] : RUGS.find((r) => r.id === id)?.photos[0][0]);

// Les points relais les plus proches du code postal de la cliente.
function RelayPicker({ postcode, grams, chosen, onChoose }) {
  const [list, setList] = useState([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    setList([]);
    if (!/^\d{5}$/.test(postcode)) {
      onChoose(null);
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
        onChoose((before) => data.find((p) => p.id === before?.id) ?? null);
        setMessage(data.length ? '' : 'Aucun point relais près de ce code postal.');
      })
      .catch((e) => {
        if (e.name === 'AbortError') return;
        onChoose(null);
        setMessage(e.message || 'La recherche ne répond pas. Réessayez.');
      });
    return () => stop.abort();
  }, [postcode, grams, onChoose]);

  return (
    <fieldset className="relays">
      <legend>Votre point relais</legend>
      {message && <p role="status">{message}</p>}
      <div>
        {list.map((p) => (
          <label key={p.id}>
            <input type="radio" name="relay" checked={chosen?.id === p.id} onChange={() => onChoose(p)} />
            <span>{p.name}<small>{p.address}{p.meters ? `, à ${distance(p.meters)}` : ''}</small></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function CartPage({ cart, setCart, find, products, config }) {
  const [delivery, setDelivery] = remember('am-delivery', 'relay');
  const [customer, setCustomer] = remember('am-customer', {});
  const [relay, setRelay] = remember('am-relay', null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [slots, setSlots] = useState([]);
  const [slot, setSlot] = useState(null);
  const [payment, setPayment] = useState('card');

  useEffect(() => {
    if (delivery !== 'pickup') return;
    fetch('/api/slots').then((r) => r.json()).then(setSlots).catch(() => setSlots([]));
  }, [delivery, error]);

  // Retour arrière depuis la page de paiement : le bouton doit redevenir actif.
  useEffect(() => {
    const back = () => setSending(false);
    addEventListener('pageshow', back);
    return () => removeEventListener('pageshow', back);
  }, []);

  const grams = cartGrams(cart, products) + (config.packaging_grams ?? 0);
  const costs = { relay: shippingFor(grams, config.shipping_grid), home: shippingFor(grams, config.home_grid), pickup: 0 };
  const grids = { relay: config.shipping_grid, home: config.home_grid };
  const shipping = costs[delivery];
  const needRelay = delivery === 'relay' && config.relay_search && !relay;
  const cash = delivery === 'pickup' && payment === 'cash' && slots.length > 0;
  const needSlot = delivery === 'pickup' && slots.length > 0 && !slots.some((s) => s.id === slot);
  const ready = cash || (config.payments && shipping !== null);
  const subtotal = totalCents(cart, products);
  const count = cart.reduce((n, l) => n + l.qty, 0);

  // Colis hors grille : on bascule sur le retrait, toujours possible.
  useEffect(() => {
    if (products.length && grids[delivery] && shipping === null) setDelivery('pickup');
  });

  const price = (mode) => {
    if (mode === 'pickup') return 'Gratuit';
    if (!grids[mode]) return 'Bientôt';
    return costs[mode] === null ? 'Colis trop lourd' : euros(costs[mode]);
  };

  const field = ([key, name, autoComplete, props]) => (
    <label key={key} className={key}>
      {name}
      <input required autoComplete={autoComplete} {...props} value={customer[key] ?? ''} onChange={(e) => setCustomer({ ...customer, [key]: e.target.value })} />
    </label>
  );

  const pay = async (e) => {
    e.preventDefault();
    setSending(true);
    setError('');
    try {
      const r = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify({ delivery, items: cart, customer, relay: delivery === 'relay' ? relay : undefined, slot: delivery === 'pickup' ? slot : undefined, payment: cash ? 'cash' : 'card' }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      location.assign(data.url);
    } catch (e) {
      setError(e.message || 'Le paiement n’a pas pu démarrer. Réessayez.');
      setSending(false);
    }
  };

  if (cart.length === 0) {
    return (
      <section className="page narrow center">
        <h1>Votre panier</h1>
        <p>Votre panier est vide.</p>
        <Link className="btn" to="/catalogue">Voir le catalogue</Link>
      </section>
    );
  }
  if (!products.length) return <section className="page narrow center"><h1>Votre panier</h1><p role="status">Chargement de vos articles…</p></section>;

  return (
    <section className="page checkout">
      <h1>Votre panier</h1>
      <form onSubmit={pay}>
        <div className="steps">
          <ul className="items">
            {cart.map((l) => {
              const p = find(l.id);
              if (!p) return null;
              return (
                <li key={`${l.id}-${l.gift}`}>
                  <img src={photo(l.id)} alt="" />
                  <div>
                    <b>{label(p)}</b>
                    {l.gift && <small>avec boîte cadeau</small>}
                    <span className="qty">
                      <button type="button" onClick={() => setCart(removeOne(cart, l.id, l.gift))} aria-label={`Retirer un ${label(p)}`}>−</button>
                      {l.qty}
                      <button type="button" onClick={() => setCart(add(cart, p, l.gift))} disabled={!canAdd(cart, p)} aria-label={`Ajouter un ${label(p)}`}>+</button>
                    </span>
                  </div>
                  <span>{euros(l.qty * (p.price_cents + (l.gift ? GIFT_CENTS : 0)))}</span>
                </li>
              );
            })}
          </ul>

          <fieldset className="modes">
            <legend>Comment recevoir votre commande ?</legend>
            {MODES.map(([mode, name, hint]) => (
              <label key={mode}>
                <input type="radio" name="delivery" checked={delivery === mode} disabled={!!grids[mode] && costs[mode] === null} onChange={() => setDelivery(mode)} />
                <span>{name}<small>{hint}</small></span>
                <b>{price(mode)}</b>
              </label>
            ))}
          </fieldset>

          <fieldset className="contact">
            <legend>{delivery === 'pickup' ? 'Vos coordonnées' : 'Votre adresse de livraison'}</legend>
            {FIELDS.map(field)}
            {delivery !== 'pickup' && ADDRESS.map(field)}
          </fieldset>

          {delivery === 'pickup' && (
            <>
              <fieldset className="slots">
                <legend>Votre créneau de retrait</legend>
                {slots.length === 0 && <p>Le créneau sera convenu avec vous après la commande.</p>}
                <div>
                  {slots.map((s) => (
                    <label key={s.id}>
                      <input type="radio" name="slot" checked={slot === s.id} onChange={() => setSlot(s.id)} />
                      <span>{slotText(s.starts_at)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              {slots.length > 0 && (
                <fieldset className="slots">
                  <legend>Paiement</legend>
                  <label><input type="radio" name="payment" checked={!cash} onChange={() => setPayment('card')} /><span>Maintenant, par carte ou Apple Pay</span></label>
                  <label><input type="radio" name="payment" checked={cash} onChange={() => setPayment('cash')} /><span>En espèces, au retrait</span></label>
                </fieldset>
              )}
            </>
          )}

          {delivery === 'relay' && config.relay_search && (
            <RelayPicker postcode={customer.postcode?.trim() ?? ''} grams={grams} chosen={relay} onChoose={setRelay} />
          )}
        </div>

        <div className="summary">
          <h2>Récapitulatif</h2>
          <dl>
            <div><dt>{count} article{count > 1 ? 's' : ''}</dt><dd>{euros(subtotal)}</dd></div>
            <div><dt>Livraison</dt><dd>{price(delivery)}</dd></div>
            <div className="total"><dt>Total</dt><dd>{euros(subtotal + (shipping ?? 0))}</dd></div>
          </dl>
          {delivery === 'relay' && relay && <p className="chosen">Point relais : {relay.name}</p>}
          <div className="paybar">
            <span>{euros(subtotal + (shipping ?? 0))}</span>
            <button className="btn" disabled={!ready || needRelay || needSlot || sending}>
              {needSlot ? 'Choisissez un créneau' : !ready ? 'Paiement bientôt disponible' : needRelay ? 'Choisissez un point relais' : sending ? 'Un instant…' : cash ? 'Réserver' : 'Payer'}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          <p className="secure">{cash ? 'Vous réglez en espèces au moment du retrait.' : 'Paiement sécurisé par Stripe, par carte ou Apple Pay.'}</p>
          <Link className="link" to="/catalogue">Continuer mes achats</Link>
        </div>
      </form>
    </section>
  );
}
