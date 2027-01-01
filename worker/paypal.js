// PayPal Checkout (API « Orders v2 ») : la cliente paie chez PayPal, la commande n'est validée qu'une fois l'argent encaissé.
// Secrets Cloudflare : PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, et PAYPAL_MODE = live pour les vraies ventes (sinon bac à sable).
export const paypalOn = (env) => Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET);
export const paypalLive = (env) => env.PAYPAL_MODE?.trim() === 'live';
const base = (env) => (paypalLive(env) ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');

async function token(env) {
  const r = await fetch(`${base(env)}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${env.PAYPAL_CLIENT_ID.trim()}:${env.PAYPAL_CLIENT_SECRET.trim()}`)}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error_description ?? `PayPal ${r.status}`);
  return data.access_token;
}

async function call(env, path, body, id) {
  const r = await fetch(`${base(env)}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${await token(env)}`, 'Content-Type': 'application/json', ...(id && { 'PayPal-Request-Id': id }) },
    body: body && JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.details?.[0]?.description ?? data.message ?? `PayPal ${r.status}`);
  return data;
}

export const checkPaypal = token;

export async function createOrder(env, { number, cents, origin }) {
  const order = await call(env, '/v2/checkout/orders', {
    intent: 'CAPTURE',
    purchase_units: [{ reference_id: number, custom_id: number, description: `Commande ${number}`, amount: { currency_code: 'EUR', value: (cents / 100).toFixed(2) } }],
    payment_source: {
      paypal: {
        experience_context: {
          brand_name: 'AM Modestya', locale: 'fr-FR', user_action: 'PAY_NOW', shipping_preference: 'NO_SHIPPING',
          return_url: `${origin}/api/paypal/return`, cancel_url: `${origin}/panier?annule=${number}`,
        },
      },
    },
  }, number);
  const url = order.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href;
  if (!url) throw new Error('PayPal n’a pas renvoyé de page de paiement.');
  return { id: order.id, url };
}

export const captureOrder = (env, id) => call(env, `/v2/checkout/orders/${encodeURIComponent(id)}/capture`, {}, `capture-${id}`);
export const getOrder = (env, id) => call(env, `/v2/checkout/orders/${encodeURIComponent(id)}`);
