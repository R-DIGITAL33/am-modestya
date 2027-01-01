import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';

function setup() {
  const db = new DatabaseSync(':memory:');
  for (const f of readdirSync(new URL('../migrations/', import.meta.url)).sort()) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
  });
  const batch = async (list) => {
    db.exec('BEGIN');
    try {
      for (const s of list) await s.run();
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };
  return { DB: { prepare, batch, db }, ADMIN_PASSWORD: 'secret-long' }; // aucune clé Stripe
}
const req = (path, body, headers) => new Request(`https://b.test${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers });
const admin = (env, path, body) => worker.fetch(req(`/api/admin/${path}`, body, { authorization: 'Bearer secret-long' }), env);
const slots = async (env) => (await worker.fetch(req('/api/slots'), env)).json();
const stock = (env) => env.DB.db.prepare("SELECT stock FROM variants WHERE id = 'tote'").get().stock;
const order = (env) => env.DB.db.prepare('SELECT * FROM orders ORDER BY id DESC').get();
const book = (env, slot, n = 1, qty = 1) =>
  worker.fetch(req('/api/checkout', { delivery: 'pickup', payment: 'cash', slot, items: [{ id: 'tote', qty }], customer: { first: 'A', last: 'B', email: `c${n}@d.fr`, phone: `060000000${n}` } }), env);

test('une réservation en espèces prend une place et du stock, l’annulation les rend', async () => {
  const env = setup();
  assert.equal((await book(env, 1)).status, 400); // aucun créneau
  assert.equal((await admin(env, 'slot', { starts_at: '2000-01-01T10:00', capacity: 1 })).status, 400);
  await admin(env, 'slot', { starts_at: '2099-01-02T14:00', ends_at: '18:00', capacity: 1 });
  const [slot] = await slots(env);
  const done = await (await book(env, slot.id)).json();
  assert.match(done.url, /\/merci\?commande=AM-\w+&especes=1$/);
  assert.equal(order(env).status, 'to_collect');
  assert.equal(order(env).slot_status, 'pending');
  assert.equal(stock(env), 29);
  assert.deepEqual(await slots(env), []); // complet

  const number = order(env).number;
  await admin(env, 'confirm', { number });
  assert.equal(order(env).slot_status, 'confirmed');
  await admin(env, 'cancel', { number });
  await admin(env, 'cancel', { number });
  assert.equal(stock(env), 30);
  assert.equal((await slots(env))[0].left, 1);
});

test('on ne bloque pas le stock sans limite, et une remise encaisse la vente', async () => {
  const env = setup();
  await admin(env, 'slot', { starts_at: '2099-01-02T14:00', ends_at: '18:00', capacity: 10 });
  const [slot] = await slots(env);
  assert.equal((await book(env, slot.id, 1, 6)).status, 400);
  await book(env, slot.id);
  await book(env, slot.id);
  assert.equal((await book(env, slot.id)).status, 429);
  assert.equal((await (await admin(env, 'stats')).json()).total.cents, 0);
  await admin(env, 'collected', { number: order(env).number });
  assert.equal((await (await admin(env, 'stats')).json()).total.cents, 1600);
});
