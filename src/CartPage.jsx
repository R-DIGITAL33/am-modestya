import { useEffect, useState } from 'react';
import { FREE_TOTE_FROM, GIFT_CENTS, add, canAdd, cartGrams, freeTote, promoPrice, removeOne, shippingFor, totalCents } from './cart.js';
import { loadAccount } from './Account.jsx';
import { RUGS, TOTE_PHOTOS, addedPhotos, euros, label, slotText } from './data.js';
import { Link } from './router.jsx';
import { StreetField, useTowns } from './address.jsx';
import { WalletButton, applePay } from './Wallet.jsx';

const FIELDS = [
  ['first', 'Prénom', 'given-name'],
  ['last', 'Nom', 'family-name'],
  ['email', 'E-mail', 'email', { type: 'email' }],
  ['phone', 'Téléphone', 'tel', { type: 'tel' }],
];
const POSTCODE = ['postcode', 'Code postal', 'postal-code', { inputMode: 'numeric', pattern: '[0-9]{5}', maxLength: 5 }];
const CITY = ['city', 'Ville', 'address-level2', { list: 'towns' }];

// « Se souvenir de moi » : les coordonnées restent sur cet appareil seulement.
const saved = () => {
  try {
    return JSON.parse(localStorage.getItem('am-me'));
  } catch {
    return null;
  }
};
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
const photo = (p) => (p.product === 'autre' ? addedPhotos(p)[0]?.[0] : p.id === 'tote' ? TOTE_PHOTOS[0][0] : RUGS.find((r) => r.id === p.id)?.photos[0][0]);

// Les points relais les plus proches d'un code postal.
function RelayPicker({ suggested, grams, chosen, onChoose }) {
  const [typed, setTyped] = useState(null);
  const postcode = (typed ?? suggested).trim();
  const [list, setList] = useState([]);
  const [message, setMessage] = useState('');
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setList([]);
    setBroken(false);
    if (!/^\d{5}$/.test(postcode)) {
      setMessage('Saisissez un code postal pour voir les points relais les plus proches.');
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
        setBroken(true);
        setMessage(e.message || 'La recherche ne répond pas.');
      });
    return () => stop.abort();
  }, [postcode, grams, onChoose]);

  return (
    <div className="group relays" role="group" aria-labelledby="t-relays">
      <h2 id="t-relays">Votre point relais</h2>
      <label className="near">
        Près du code postal
        <input inputMode="numeric" maxLength={5} value={postcode} onChange={(e) => setTyped(e.target.value)} />
      </label>
      {message && <p role="status">{message}</p>}
      {broken && (
        <label className="near">
          <span>Trouvez-le sur <a href="https://www.mondialrelay.fr/trouver-le-point-relais-le-plus-proche-de-chez-moi/" target="_blank" rel="noreferrer">la carte Mondial Relay</a>, puis écrivez son nom et sa ville</span>
          <input value={chosen?.text ?? ''} aria-label="Point relais souhaité" onChange={(e) => onChoose(e.target.value.trim().length >= 5 ? { text: e.target.value, name: e.target.value } : { text: e.target.value })} />
        </label>
      )}
      <div>
        {list.map((p) => (
          <label key={p.id}>
            <input type="radio" name="relay" checked={chosen?.id === p.id} onChange={() => onChoose(p)} />
            <span>{p.name}<small>{p.address}{p.meters ? `, à ${distance(p.meters)}` : ''}</small></span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function CartPage({ cart, setCart, find, products, config }) {
  const [delivery, setDelivery] = remember('am-delivery', 'relay');
  const [customer, setCustomer] = remember('am-customer', saved() ?? {});
  const [keep, setKeep] = useState(() => !!saved());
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

  // Code promo vérifié auprès de la boutique : { code, percent }.
  const [promo, setPromo] = useState(null);
  const [typedCode, setTypedCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const applyCode = async () => {
    setCodeError('');
    try {
      const r = await fetch(`/api/promo?code=${encodeURIComponent(typedCode.trim())}`);
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      setPromo(data);
      setTypedCode('');
    } catch (e) {
      setCodeError(e.message || 'Réessayez dans un instant.');
    }
  };
  const dropCode = () => {
    setPromo(null);
    setError('');
  };
  // Sans compte, le formulaire sert aussi d'inscription (le mot de passe n'est gardé nulle part).
  const [member, setMember] = useState(null);
  const [join, setJoin] = useState(true);
  const [password, setPassword] = useState('');
  // Cliente connectée : ses coordonnées sont déjà remplies.
  useEffect(() => {
    loadAccount()
      .then(({ customer: c }) => {
        if (!c) return;
        setMember(c.email);
        const { birth, ...profile } = c.profile;
        setCustomer((now) => (now.first || now.street ? now : { ...profile, email: c.email }));
      })
      .catch(() => {});
  }, []);

  const offered = freeTote(cart, products);
  const grams = cartGrams(offered ? [...cart, { id: offered.id, qty: 1 }] : cart, products) + (config.packaging_grams ?? 0);
  const costs = { relay: shippingFor(grams, config.shipping_grid), home: shippingFor(grams, config.home_grid), pickup: 0 };
  const grids = { relay: config.shipping_grid, home: config.home_grid };
  const shipping = costs[delivery];
  const needRelay = delivery === 'relay' && config.relay_search && !relay?.id && !(relay?.text?.trim().length >= 5);
  const cash = delivery === 'pickup' && payment === 'cash' && slots.length > 0;
  const needSlot = delivery === 'pickup' && slots.length > 0 && !slots.some((s) => s.id === slot);
  const ready = cash || (config.payments && shipping !== null);
  const subtotal = totalCents(cart, products);
  const discount = !promo ? 0 : cart.reduce((sum, l) => {
    const p = products.find((x) => x.id === l.id);
    if (!p) return sum;
    const unit = p.price_cents + (l.gift ? GIFT_CENTS : 0);
    return sum + l.qty * (unit - promoPrice(unit, promo.percent));
  }, 0);
  const total = subtotal - discount + (shipping ?? 0);
  const hasTote = products.some((p) => p.product === 'tote' && p.stock > 0);
  const count = cart.reduce((n, l) => n + l.qty, 0);

  const change = (values) => setCustomer((c) => ({ ...c, ...values }));
  const towns = useTowns(customer.postcode?.trim() ?? '', customer.city ?? '', (city) => change({ city }));
  useEffect(() => {
    try {
      if (keep) localStorage.setItem('am-me', JSON.stringify(customer));
      else localStorage.removeItem('am-me');
    } catch {
      // stockage indisponible
    }
  }, [keep, customer]);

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
      <input required name={autoComplete} autoComplete={autoComplete} {...props} value={customer[key] ?? ''} onChange={(e) => change({ [key]: e.target.value })} />
    </label>
  );

  const order = async (express, method) => {
    setSending(true);
    setError('');
    try {
      const r = await fetch('/api/checkout', { method: 'POST', body: JSON.stringify({ delivery, items: cart, express, customer: express ? undefined : customer, relay: delivery === 'relay' ? relay : undefined, slot: delivery === 'pickup' ? slot : undefined, promo: promo?.code, password: !express && !member && join ? password : undefined, payment: method ?? (cash ? 'cash' : 'card') }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error);
      // Si la cliente revient sans payer, ce numéro sert à libérer les articles réservés.
      try {
        if (data.number) sessionStorage.setItem('am-pending', data.number);
      } catch {
        // stockage indisponible : la réservation expirera seule
      }
      location.assign(data.url);
    } catch (e) {
      setError(e.message || 'Le paiement n’a pas pu démarrer. Réessayez.');
      setSending(false);
    }
  };
  // PayPal : le formulaire doit être rempli, la commande est enregistrée avant le paiement.
  const payPal = (e) => {
    if (e.currentTarget.form.reportValidity()) order(false, 'paypal');
  };
  const pay = (e) => {
    e.preventDefault();
    order(false);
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
          {hasTote && (
            <div className="reward" role="status">
              <p>{offered ? <b>Un tote bag vous est offert.</b> : subtotal >= FREE_TOTE_FROM ? 'Dès 85 €, un tote bag est offert dans la limite du stock.' : <>Plus que <b>{euros(FREE_TOTE_FROM - subtotal)}</b> pour un tote bag offert.</>}</p>
              <progress max={FREE_TOTE_FROM} value={Math.min(subtotal, FREE_TOTE_FROM)} aria-label="Progression vers le tote bag offert" />
            </div>
          )}
          <ul className="items">
            {cart.map((l) => {
              const p = find(l.id);
              if (!p) return null;
              return (
                <li key={`${l.id}-${l.gift}`}>
                  <img src={photo(p)} alt="" />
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
            {offered && (
              <li>
                <img src={TOTE_PHOTOS[0][0]} alt="" />
                <div><b>{label(offered)}</b><small>offert dès 85 €</small></div>
                <span>Offert</span>
              </li>
            )}
          </ul>

          <div className="group modes" role="group" aria-labelledby="t-modes">
            <h2 id="t-modes">Comment recevoir votre commande ?</h2>
            {MODES.map(([mode, name, hint]) => (
              <label key={mode}>
                <input type="radio" name="delivery" checked={delivery === mode} disabled={!!grids[mode] && costs[mode] === null} onChange={() => setDelivery(mode)} />
                <span>{name}<small>{hint}</small></span>
                <b>{price(mode)}</b>
              </label>
            ))}
          </div>

          {delivery === 'pickup' && (
            <>
              <div className="group slots" role="group" aria-labelledby="t-slot">
                <h2 id="t-slot">Votre créneau de retrait</h2>
                {slots.length === 0 && <p>Le créneau sera convenu avec vous après la commande.</p>}
                <div>
                  {slots.map((s) => (
                    <label key={s.id}>
                      <input type="radio" name="slot" checked={slot === s.id} onChange={() => setSlot(s.id)} />
                      <span>{slotText(s.starts_at, s.ends_at)}</span>
                    </label>
                  ))}
                </div>
              </div>
              {slots.length > 0 && (
                <div className="group slots" role="group" aria-labelledby="t-payment">
                  <h2 id="t-payment">Paiement</h2>
                  <label><input type="radio" name="payment" checked={!cash} onChange={() => setPayment('card')} /><span>Maintenant, par carte, Apple Pay ou PayPal</span></label>
                  <label><input type="radio" name="payment" checked={cash} onChange={() => setPayment('cash')} /><span>En espèces, au retrait</span></label>
                </div>
              )}
            </>
          )}

          {delivery === 'relay' && config.relay_search && (
            <RelayPicker suggested={customer.postcode ?? ''} grams={grams} chosen={relay} onChoose={setRelay} />
          )}

          {(config.payments || config.paypal) && !cash && (
            <div className="express">
              <div className="buttons">
                {config.payments && <WalletButton disabled={!!promo || shipping === null || needRelay || needSlot || sending} onClick={() => order(true)} />}
                {config.paypal && <button type="button" className="paypal" disabled={shipping === null || needRelay || needSlot || sending} onClick={payPal}>PayPal</button>}
              </div>
              <small>{needRelay ? 'Choisissez d’abord votre point relais.' : needSlot ? 'Choisissez d’abord votre créneau.' : promo ? 'Avec un code promo, remplissez vos coordonnées puis payez.' : !config.payments ? 'Remplissez vos coordonnées, puis appuyez sur PayPal.' : `Avec ${applePay ? 'Apple' : 'Google'} Pay, vos coordonnées se remplissent toutes seules. Avec PayPal, remplissez-les ci-dessous.`}</small>
              <p>ou remplissez vos coordonnées</p>
            </div>
          )}

          <div className="group contact" role="group" aria-labelledby="t-contact">
            <h2 id="t-contact">{delivery === 'pickup' ? 'Vos coordonnées' : 'Votre adresse de livraison'}</h2>
            {FIELDS.map(field)}
            {delivery !== 'pickup' && (
              <>
                <StreetField value={customer.street ?? ''} onType={(street) => change({ street })} onPick={change} />
                {field(POSTCODE)}
                {field(CITY)}
                <datalist id="towns">{towns.map((t) => <option key={t} value={t} />)}</datalist>
              </>
            )}
            {member ? (
              <p className="member">La commande sera enregistrée dans votre compte {member}.</p>
            ) : (
              <>
                <label className="keep"><input type="checkbox" checked={join} onChange={(e) => setJoin(e.target.checked)} />Créer mon compte pour suivre mes commandes</label>
                {join && (
                  <label className="password">
                    Mot de passe (8 caractères minimum)
                    <input type="password" required minLength={8} maxLength={100} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
                  </label>
                )}
              </>
            )}
            <label className="keep"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Se souvenir de moi sur cet appareil</label>
          </div>

          {/* Les mêmes moyens de payer, sous le formulaire une fois rempli. */}
          {!cash && (config.payments || config.paypal) && (
            <div className="express">
              <div className="buttons">
                {config.payments && <button className="btn" disabled={!ready || needRelay || needSlot || sending}>Payer par carte</button>}
                {config.paypal && <button type="button" className="paypal" disabled={shipping === null || needRelay || needSlot || sending} onClick={payPal}>Payer avec PayPal</button>}
              </div>
              {(needRelay || needSlot) && <small>{needRelay ? 'Choisissez d’abord votre point relais.' : 'Choisissez d’abord votre créneau.'}</small>}
              {error && <p className="problem" role="alert">{error}</p>}
            </div>
          )}
        </div>

        <div className="summary">
          <div className="recap">
          <h2>Récapitulatif</h2>
          <dl>
            <div><dt>{count} article{count > 1 ? 's' : ''}</dt><dd>{euros(subtotal)}</dd></div>
            {discount > 0 && <div><dt>Code {promo.code}</dt><dd>−{euros(discount)}</dd></div>}
            <div><dt>Livraison</dt><dd>{price(delivery)}</dd></div>
            <div className="total"><dt>Total</dt><dd>{euros(total)}</dd></div>
          </dl>
          {promo ? (
            <button type="button" className="link" onClick={dropCode}>Retirer le code {promo.code}</button>
          ) : (
            <div className="code">
              <input aria-label="Code promo" placeholder="Code promo" value={typedCode} onChange={(e) => setTypedCode(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), applyCode())} />
              <button type="button" className="btn ghost" onClick={applyCode}>Appliquer</button>
            </div>
          )}
          {codeError && <p role="alert">{codeError}</p>}
          {delivery === 'relay' && relay && <p className="chosen">Point relais : {relay.name}</p>}
          </div>
          <div className="paybar">
            <span>{euros(total)}</span>
            <button className="btn" disabled={!ready || needRelay || needSlot || sending}>
              {needSlot ? 'Choisissez un créneau' : !ready ? 'Paiement bientôt disponible' : needRelay ? 'Choisissez un point relais' : sending ? 'Un instant…' : cash ? 'Réserver' : 'Payer'}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
          <p className="secure">{cash ? 'Vous réglez en espèces au moment du retrait.' : 'Carte, Apple Pay et Google Pay par Stripe. PayPal sur notre compte, avec votre numéro de commande.'}</p>
          <Link className="link" to="/compte">Mon compte et mes commandes</Link>
          <Link className="link" to="/catalogue">Continuer mes achats</Link>
        </div>
      </form>
    </section>
  );
}
