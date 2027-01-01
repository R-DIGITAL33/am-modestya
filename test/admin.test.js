import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';
import { isPushEndpoint, notifySale } from '../worker/push.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
  });
  return { DB: { prepare, db }, ADMIN_PASSWORD: 'secret-long' };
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
  await call(env, 'subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/1' });
  const key = (await (await call(env, 'push-key')).json()).key;
  let auth;
  globalThis.fetch = async (url, init) => {
    auth = init.headers.Authorization;
    return new Response(null, { status: 201 });
  };
  assert.equal(await notifySale(env), 1);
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
