// Notifications Web Push. Le détail de la vente est chiffré pour chaque appareil (RFC 8291).
import { productName } from '../src/cart.js';

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const text = (v) => b64(new TextEncoder().encode(JSON.stringify(v)));
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' };

// Les services de notification des navigateurs.
export const isPushEndpoint = (url) =>
  /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//.test(url);

// La clé est créée au premier besoin puis gardée dans la base : rien à configurer.
async function keys(env) {
  const read = () => env.DB.prepare("SELECT value FROM settings WHERE name = 'vapid'").first();
  let row = await read();
  if (!row) {
    const pair = await crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify']);
    const value = JSON.stringify({
      private: await crypto.subtle.exportKey('jwk', pair.privateKey),
      public: b64(await crypto.subtle.exportKey('raw', pair.publicKey)),
    });
    await env.DB.prepare("INSERT OR IGNORE INTO settings (name, value) VALUES ('vapid', ?1)").bind(value).run();
    row = await read();
  }
  return JSON.parse(row.value);
}

export const publicKey = async (env) => (await keys(env)).public;

const unb64 = (v) => Uint8Array.from(atob(v.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const utf8 = (v) => new TextEncoder().encode(v);
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};
const hkdf = async (salt, secret, info, length) => {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
};

export async function encrypt(payload, p256dh, auth) {
  const ecdh = { name: 'ECDH', namedCurve: 'P-256' };
  const device = unb64(p256dh);
  const pair = await crypto.subtle.generateKey(ecdh, true, ['deriveBits']);
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const theirs = await crypto.subtle.importKey('raw', device, ecdh, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, pair.privateKey, 256));
  const ikm = await hkdf(unb64(auth), shared, join(utf8('WebPush: info\0'), device, mine), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(utf8(payload), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, sealed);
}

// « 1 tapis vendu · 34,99 € », puis le détail de ce que la cliente a pris.
export async function saleMessage(env, orderId) {
  const order = await env.DB.prepare('SELECT total_cents, customer_name, payment, paypal, status, number FROM orders WHERE id = ?1').bind(orderId).first();
  const { results: items } = await env.DB.prepare(
    'SELECT i.quantity, i.gift_box, v.product, v.name FROM order_items i JOIN variants v ON v.id = i.variant_id WHERE i.order_id = ?1'
  ).bind(orderId).all();
  const n = (product) => items.filter((i) => i.product === product && i.gift_box !== 2).reduce((sum, i) => sum + i.quantity, 0);
  const rugs = n('tapis');
  const totes = n('tote');
  const others = n('autre');
  const sold = [rugs && `${rugs} tapis`, totes && `${totes} tote bag${totes > 1 ? 's' : ''}`, others && `${others} article${others > 1 ? 's' : ''}`].filter(Boolean).join(' et ');
  const detail = items.map((i) => `${i.quantity} × ${productName(i)}${i.gift_box === 1 ? ' + boîte cadeau' : i.gift_box === 2 ? ' (offert)' : ''}`).join(', ');
  const waiting = order.paypal && order.status === 'reserved';
  return {
    title: waiting ? `PayPal à vérifier : ${order.number} · ${(order.total_cents / 100).toFixed(2).replace('.', ',')} €` : `${sold} vendu${rugs + totes + others > 1 ? 's' : ''} · ${(order.total_cents / 100).toFixed(2).replace('.', ',')} €`,
    body: [detail, order.customer_name, order.payment === 'cash' && 'à encaisser au retrait'].filter(Boolean).join(' — '),
  };
}

export async function notifySale(env, message) {
  const { results } = await env.DB.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions').all();
  if (!results.length) return 0;
  const vapid = await keys(env);
  const key = await crypto.subtle.importKey('jwk', vapid.private, ALGORITHM, false, ['sign']);
  const subject = env.SENDER_EMAIL ? `mailto:${env.SENDER_EMAIL}` : 'https://am-modestya.rdigital-33k.workers.dev';
  const sent = await Promise.all(
    results.map(async ({ endpoint, p256dh, auth }) => {
      try {
        const claims = `${text({ typ: 'JWT', alg: 'ES256' })}.${text({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })}`;
        const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(claims));
        const headers = { Authorization: `vapid t=${claims}.${b64(signature)}, k=${vapid.public}`, TTL: '86400', Urgency: 'high' };
        let body;
        if (p256dh && auth) {
          body = await encrypt(JSON.stringify(message), p256dh, auth);
          headers['Content-Encoding'] = 'aes128gcm';
          headers['Content-Type'] = 'application/octet-stream';
        }
        const r = await fetch(endpoint, { method: 'POST', headers, body });
        if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(endpoint).run();
        return r.ok ? 1 : 0;
      } catch (e) {
        console.error(e);
        return 0;
      }
    })
  );
  return sent.reduce((a, b) => a + b, 0);
}
