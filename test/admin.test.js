import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';
import { isPushEndpoint, notifySale, saleMessage } from '../worker/push.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
  });
  const batch = async (list) => { for (const q of list) await q.run(); };
  return { DB: { prepare, batch, db }, ADMIN_PASSWORD: 'secret-long' };
}
const call = (env, path, body) =>
  worker.fetch(new Request(`https://b.test/api/admin/${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { authorization: 'Bearer secret-long' } }), env);

test('le stock ne s’écrase pas si une vente est passée entre-temps', async () => {
  const env = setup();
  const change = { id: 'tote', stock: 50, was: 30, price_cents: 1700, weight_grams: 210, active: false };
  assert.equal((await call(env, 'product', change)).status, 200);
  assert.equal((await call(env, 'product', change)).status, 409);
  const shop = await (await worker.fetch(new Request('https://b.test/api/products'), env)).json();
  assert.equal(shop.some((p) => p.id === 'tote'), false);
});

test('les statistiques comptent le tunnel et les ventes', async () => {
  const env = setup();
  await worker.fetch(new Request('https://b.test/api/event', { method: 'POST', body: 'visit' }), env);
  await worker.fetch(new Request('https://b.test/api/event', { method: 'POST', body: 'checkout' }), env); // réservé au serveur
  env.DB.db.exec("INSERT INTO orders (number, email, delivery, payment, status, total_cents, shipping_cents) VALUES ('A', 'a@b.fr', 'home', 'card', 'paid', 3849, 949)");
  env.DB.db.exec("INSERT INTO order_items VALUES (1, 'tapis-rose', 1, 2900, 0)");
  const stats = await (await call(env, 'stats')).json();
  assert.deepEqual(stats.funnel, { visit: 1, cart: 0, checkout: 0, paid: 1 });
  assert.equal(stats.total.cents, 2900);
  assert.equal(stats.best[0].n, 1);
});

test('la notification est signée et un appareil disparu est oublié', async () => {
  const env = setup();
  assert.equal(isPushEndpoint('https://web.push.apple.com/abc'), true);
  assert.equal(isPushEndpoint('https://exemple.fr/abc'), false);
  const device = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const p256dh = Buffer.from(await crypto.subtle.exportKey('raw', device.publicKey)).toString('base64url');
  const secret = crypto.getRandomValues(new Uint8Array(16));
  await call(env, 'subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/1', keys: { p256dh, auth: Buffer.from(secret).toString('base64url') } });
  const key = (await (await call(env, 'push-key')).json()).key;
  let auth;
  let sent;
  globalThis.fetch = async (url, init) => {
    auth = init.headers.Authorization;
    sent = Buffer.from(init.body);
    return new Response(null, { status: 201 });
  };
  assert.equal(await notifySale(env, { title: '1 tapis vendu', body: 'Tapis rose' }), 1);
  assert.deepEqual(JSON.parse(await decrypt(sent, device, secret)), { title: '1 tapis vendu', body: 'Tapis rose' });
  const [, jwt, k] = auth.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(k, key);
  const [head, claims, signature] = jwt.split('.');
  const publicKey = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, Buffer.from(signature, 'base64url'), Buffer.from(`${head}.${claims}`)), true);
  assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, 'https://fcm.googleapis.com');
  globalThis.fetch = async () => new Response(null, { status: 410 });
  await notifySale(env);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM push_subscriptions').get().n, 0);
});

// Ce que fait le téléphone à la réception (RFC 8291).
async function decrypt(message, device, auth) {
  const hkdf = async (salt, secret, info, length) =>
    Buffer.from(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']), length * 8));
  const salt = message.subarray(0, 16);
  const server = message.subarray(21, 21 + message[20]);
  const theirs = await crypto.subtle.importKey('raw', server, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, device.privateKey, 256);
  const mine = Buffer.from(await crypto.subtle.exportKey('raw', device.publicKey));
  const ikm = await hkdf(auth, shared, Buffer.concat([Buffer.from('WebPush: info\0'), mine, server]), 32);
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
  const iv = await hkdf(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12);
  const clear = Buffer.from(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, message.subarray(21 + message[20])));
  assert.equal(clear.at(-1), 2);
  return clear.subarray(0, -1).toString();
}

test('la notification dit ce qui a été vendu et le prix', async () => {
  const env = setup();
  env.DB.db.exec("INSERT INTO orders (number, email, delivery, payment, status, total_cents, customer_name) VALUES ('A', '', 'home', 'card', 'paid', 4899, 'Amina T')");
  env.DB.db.exec("INSERT INTO order_items VALUES (1, 'tapis-rose', 1, 3300, 1), (1, 'tote', 1, 1600, 0)");
  assert.deepEqual(await saleMessage(env, 1), { title: '1 tapis et 1 tote bag vendus · 48,99 €', body: '1 × Tapis rose + boîte cadeau, 1 × Tote bag Pray about it — Amina T' });
});

test('compte les visites en direct, une fois chacune', async () => {
  const env = setup();
  const ping = (id) => worker.fetch(new Request('https://b.test/api/ping', { method: 'POST', body: id }), env);
  const id = '11111111-1111-1111-1111-111111111111';
  await ping(id);
  await ping(id);
  await ping('n’importe quoi');
  env.DB.db.prepare('INSERT INTO live (id, seen_at) VALUES (?, ?)').run('ancienne', Date.now() - 120_000);
  await worker.fetch(new Request('https://b.test/api/ping?rebours', { method: 'POST', body: '22222222-2222-2222-2222-222222222222' }), env);
  assert.deepEqual((await (await call(env, 'orders')).json()).live, { site: 1, rebours: 1 });
});

test('la vérification des réglages explique les blocages sans montrer de secret', async () => {
  const env = { ...setup(), STRIPE_SECRET_KEY: ' sk_test_abc123\n', STRIPE_WEBHOOK_SECRET: 'oups' };
  let header;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('stripe')) {
      header = init.headers.Authorization;
      return Response.json({ error: { message: 'Invalid API Key provided: sk_test_****c123' } }, { status: 401 });
    }
    return new Response('<STAT>95</STAT>');
  };
  const lines = await (await call(env, 'check')).json();
  const text = JSON.stringify(lines);
  assert.equal(header, 'Bearer sk_test_abc123');
  assert.match(text, /Invalid API Key provided: \[clé\]/);
  assert.match(text, /doit commencer par whsec_/);
  assert.match(text, /Code 95 : compte non activé/);
  assert.doesNotMatch(text, /abc123|c123|TestAPI1key/);
});

test('les appels à Stripe utilisent les paramètres de la version figée', async () => {
  const env = { ...setup(), STRIPE_SECRET_KEY: 'sk_test_x' };
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push(init);
    return String(url).includes('stripe') ? Response.json({ id: 'cs_1' }) : new Response('<STAT>0</STAT>');
  };
  await call(env, 'check');
  const sent = new URLSearchParams(String(calls[0].body));
  assert.equal(sent.get('allowed_payment_method_types[0]'), 'card');
  assert.equal(sent.has('payment_method_types[0]'), false);
  assert.equal(calls[0].headers['Stripe-Version'], '2026-09-30.endive');
});

test('suppression définitive d’une commande, avec ou sans remise en stock, et de la newsletter', async () => {
  const env = setup();
  const left = () => env.DB.db.prepare("SELECT stock FROM variants WHERE id = 'tote'").get().stock;
  env.DB.db.exec("INSERT INTO orders (number, email, delivery, payment, status, total_cents) VALUES ('A', 'a@b.fr', 'home', 'card', 'paid', 1600), ('B', 'a@b.fr', 'home', 'card', 'cancelled', 1600)");
  env.DB.db.exec("INSERT INTO order_items VALUES (1, 'tote', 1, 1600, 0), (2, 'tote', 1, 1600, 0)");
  env.DB.db.exec("INSERT INTO subscribers (email) VALUES ('a@b.fr')");
  await call(env, 'delete', { number: 'B', restock: true });
  assert.equal(left(), 30); // déjà annulée : rien à rendre
  await call(env, 'delete', { number: 'A', restock: true });
  assert.equal(left(), 31);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM orders').get().n, 0);
  await call(env, 'client-delete', { email: 'a@b.fr', what: 'newsletter' });
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) n FROM subscribers').get().n, 0);
});
