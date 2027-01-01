import { useEffect, useRef, useState } from 'react';

// Safari et iPhone proposent Apple Pay ; les autres navigateurs, Google Pay.
export const applePay = typeof window !== 'undefined' && !!window.ApplePaySession;
const drawn = applePay && window.CSS?.supports?.('-webkit-appearance', '-apple-pay-button');

const GOOGLE = 'https://pay.google.com/gp/p/js/pay.js';

// Bouton officiel fourni par Google (logo compris), affiché en blanc.
function GoogleButton({ onClick }) {
  const box = useRef(null);
  const click = useRef(onClick);
  click.current = onClick;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let gone = false;
    const draw = () => {
      if (gone || !window.google?.payments || !box.current) return;
      const client = new window.google.payments.api.PaymentsClient({ environment: 'TEST' });
      box.current.replaceChildren(client.createButton({ onClick: () => click.current(), buttonColor: 'white', buttonType: 'pay', buttonSizeMode: 'fill', buttonRadius: 26, buttonLocale: 'fr' }));
      setReady(true);
    };
    let script = document.querySelector(`script[src="${GOOGLE}"]`);
    if (!script) {
      script = Object.assign(document.createElement('script'), { src: GOOGLE, async: true });
      document.head.append(script);
    }
    if (window.google?.payments) draw();
    else script.addEventListener('load', draw);
    return () => { gone = true; script.removeEventListener('load', draw); };
  }, []);

  return (
    <>
      <div ref={box} hidden={!ready} />
      {!ready && <button type="button" className="paytext" onClick={onClick}>Google Pay</button>}
    </>
  );
}

export function WalletButton({ disabled, onClick }) {
  return (
    <div className="wallet" inert={disabled}>
      {applePay
        ? <button type="button" className={drawn ? 'applepay' : 'paytext'} aria-label="Payer avec Apple Pay" disabled={disabled} onClick={onClick}>{drawn ? null : 'Apple Pay'}</button>
        : <GoogleButton onClick={onClick} />}
    </div>
  );
}
