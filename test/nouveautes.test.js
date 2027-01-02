import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';

const files = readdirSync(new URL('../migrations/', import.meta.url)).sort();
const run = (db, f) => db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));

// Faux Resend : garde les messages reçus au lieu de les envoyer.
let box = [];
let refuse = false;
globalThis.fetch = async (url, init) => {
  assert.equal(new URL(url).host, 'api.resend.com');
  if (refuse) return new Response('non', { status: 401 });
  box.push(...JSON.parse(init.body).map((m) => ({ ...m, to: m.to[0] })));
  return Response.json({ data: [] });
};
const body = (m) => `${m.text}\n${m.html}`;

function setup(until = files.length) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of files.slice(0, until)) run(db, f);
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
  });
  const batch = async (list) => {
    db.exec('BEGIN');
    try {
      for (const q of list) await q.run();
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  };
  box = [];
  refuse = false;
  return { get box() { return box; }, DB: { prepare, batch, db }, ADMIN_PASSWORD: 'secret-long', RESEND_API_KEY: 're_essai', MAIL_FROM: 'AM Modestya <commandes@ammodestya.com>' };
}
const ask = (env, path, data, headers) =>
  worker.fetch(new Request(`https://b.test${path}`, { method: data ? 'POST' : 'GET', body: data && JSON.stringify(data), headers }), env);
const admin = (env, path, data) => ask(env, `/api/admin/${path}`, data, { authorization: 'Bearer secret-long' });
const one = (env, sql) => env.DB.db.prepare(sql).get();
const photo = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`;
const product = { name: 'Chouchou satin', description: 'Rose', price_cents: 500, stock: 0, weight_grams: 20, photos: [photo] };
const person = { first: 'Amina', last: 'T', email: 'a@b.fr', phone: '06 00 00 00 00' };

test('la migration 0010 garde les articles et les commandes existants', () => {
  const env = setup(files.findIndex((f) => f.startsWith('0010')));
  env.DB.db.exec("INSERT INTO orders (number, email, delivery, payment, status, total_cents) VALUES ('A', 'a@b.fr', 'pickup', 'card', 'paid', 2900)");
  env.DB.db.exec("INSERT INTO order_items VALUES (1, 'tapis-rose', 1, 2900, 0)");
  env.DB.db.exec("UPDATE variants SET stock = 12 WHERE id = 'tapis-rose'");
  env.DB.db.exec('BEGIN');
  run(env.DB.db, '0010_produits_favoris_emails.sql');
  env.DB.db.exec('COMMIT');
  assert.equal(one(env, "SELECT stock FROM variants WHERE id = 'tapis-rose'").stock, 12);
  assert.equal(one(env, 'SELECT COUNT(*) AS n FROM order_items').n, 1);
  assert.deepEqual(env.DB.db.prepare('PRAGMA foreign_key_check').all(), []);
  assert.throws(() => env.DB.db.exec("INSERT INTO order_items VALUES (1, 'inconnu', 1, 1, 0)"));
});

test('un produit ajouté est en vente avec sa photo, puis supprimé', async () => {
  const env = setup();
  assert.equal((await admin(env, 'product-new', { ...product, photos: ['data:text/html;base64,AAAA'] })).status, 400);
  assert.equal((await admin(env, 'product-new', product)).status, 200);
  const added = (await (await ask(env, '/api/products')).json()).find((p) => p.product === 'autre');
  assert.equal(added.name, 'Chouchou satin');
  const image = await ask(env, `/api/image/${added.images[0]}`);
  assert.equal(image.headers.get('content-type'), 'image/jpeg');
  assert.equal((await image.arrayBuffer()).byteLength, 8);
  assert.equal((await admin(env, 'product-delete', { id: 'tapis-rose' })).status, 404); // les articles d'origine ne se suppriment pas
  assert.equal((await admin(env, 'product-delete', { id: added.id })).status, 200);
  assert.equal(one(env, 'SELECT COUNT(*) AS n FROM images').n, 0);
});

test('retour en stock : un seul e-mail, puis l’adresse est effacée', async () => {
  const env = setup();
  await admin(env, 'product-new', product);
  const { id } = one(env, "SELECT id FROM variants WHERE product = 'autre'");
  assert.equal((await ask(env, '/api/alerts', { id: 'tapis-rose', email: 'a@b.fr' })).status, 400); // pas épuisé
  assert.equal((await ask(env, '/api/alerts', { id, email: 'x@y.fr>\r\nRCPT TO:<z@z.fr' })).status, 400);
  assert.equal((await ask(env, '/api/alerts', { id, email: 'a@b.fr' })).status, 200);
  assert.equal((await (await admin(env, 'products')).json()).find((p) => p.id === id).waiting.length, 1);
  const change = { id, stock: 4, was: 0, price_cents: 500, weight_grams: 20, active: true };
  await admin(env, 'product', change);
  assert.equal(env.box.length, 1);
  assert.equal(env.box[0].to, 'a@b.fr');
  assert.match(body(env.box[0]), /Chouchou satin est de nouveau en stock/);
  assert.equal(one(env, 'SELECT COUNT(*) AS n FROM alerts').n, 0);
});

test('un envoi refusé garde l’alerte pour plus tard et ne bloque rien', async () => {
  const env = setup();
  refuse = true;
  env.DB.db.exec("UPDATE variants SET stock = 0 WHERE id = 'tote'");
  await ask(env, '/api/alerts', { id: 'tote', email: 'a@b.fr' });
  const r = await admin(env, 'product', { id: 'tote', stock: 2, was: 0, price_cents: 1600, weight_grams: 200, active: true });
  assert.equal(r.status, 200);
  assert.equal(one(env, 'SELECT COUNT(*) AS n FROM alerts').n, 1);
});

test('la commande confirmée part par e-mail, sans texte libre du visiteur', async () => {
  const env = setup();
  env.PAYPAL_ME = 'Boutique';
  const r = await ask(env, '/api/checkout', { delivery: 'pickup', payment: 'paypal', items: [{ id: 'tapis-rose', qty: 2 }], customer: { ...person, first: 'gagnez-sur-spam.example' } });
  assert.equal(r.status, 200);
  const text = body(env.box[0]);
  assert.match(text, /2 × Tapis rose : 58,00 €/);
  assert.match(text, /paypal\.me\/Boutique\/58/);
  assert.doesNotMatch(text, /spam/);
  const { number } = one(env, 'SELECT number FROM orders');
  await admin(env, 'paypal-paid', { number });
  await admin(env, 'paypal-paid', { number });
  assert.equal(env.box.length, 2);
  assert.match(body(env.box[1]), /bien reçu votre paiement PayPal/);
});

test('mot de passe oublié : le lien sert une seule fois', async () => {
  const env = setup();
  await ask(env, '/api/account/signup', { email: 'a@b.fr', password: 'ancien-passe' });
  assert.equal((await ask(env, '/api/account/forgot', { email: 'personne@b.fr' })).status, 200);
  assert.equal(env.box.length, 0);
  await ask(env, '/api/account/forgot', { email: 'a@b.fr' });
  await ask(env, '/api/account/forgot', { email: 'a@b.fr' }); // pas de rafale
  assert.equal(env.box.length, 1);
  const token = body(env.box[0]).match(/#reset=([0-9a-f]{64})/)[1];
  assert.equal((await ask(env, '/api/account/reset', { token, password: 'nouveau-passe' })).status, 200);
  assert.equal((await ask(env, '/api/account/reset', { token, password: 'encore-un-autre' })).status, 400);
  assert.equal((await ask(env, '/api/account/login', { email: 'a@b.fr', password: 'nouveau-passe' })).status, 200);
  assert.equal((await ask(env, '/api/account/login', { email: 'a@b.fr', password: 'ancien-passe' })).status, 401);
});

test('les favoris suivent le compte', async () => {
  const env = setup();
  const r = await ask(env, '/api/account/signup', { email: 'a@b.fr', password: 'un-bon-passe' });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await ask(env, '/api/account/favorites', { ids: ['tote'] })).status, 401);
  await ask(env, '/api/account/favorites', { ids: ['tote', 'tote', 7] }, { cookie });
  const me = await (await ask(env, '/api/account', undefined, { cookie })).json();
  assert.deepEqual(me.customer.favorites, ['tote']);
});

test('un créneau est une plage horaire, avec une fin après le début', async () => {
  const env = setup();
  const slot = { starts_at: '2099-01-10T14:00', capacity: 3 };
  assert.equal((await admin(env, 'slot', slot)).status, 400);
  assert.equal((await admin(env, 'slot', { ...slot, ends_at: '13:00' })).status, 400);
  assert.equal((await admin(env, 'slot', { ...slot, ends_at: '18:00' })).status, 200);
  const [open] = await (await ask(env, '/api/slots')).json();
  assert.equal(open.ends_at, '18:00');
});

test('un créneau du jour reste proposé jusqu’à son heure de fin', async () => {
  const env = setup();
  const now = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' });
  const day = now.slice(0, 10);
  if (now.slice(11, 16) >= '23:58') return;
  assert.equal((await admin(env, 'slot', { starts_at: `${day}T00:00`, ends_at: '23:59', capacity: 1 })).status, 200);
  assert.equal((await (await ask(env, '/api/slots')).json()).length, 1);
  assert.equal((await admin(env, 'slot', { starts_at: '2000-01-01T10:00', ends_at: '11:00', capacity: 1 })).status, 400);
});

test('le même horaire se répète les jours choisis, sans doublon', async () => {
  const env = setup();
  const week = { starts_at: '2099-01-05T15:00', ends_at: '17:00', capacity: 2, until: '2099-01-18', days: [1, 2, 3, 4, 5] }; // lundi 5 janvier 2099
  assert.equal((await (await admin(env, 'slot', week)).json()).added, 10);
  assert.equal((await admin(env, 'slot', week)).status, 409);
  assert.equal((await (await admin(env, 'slot', { ...week, until: '2099-01-19' })).json()).added, 1);
  assert.equal((await admin(env, 'slot', { ...week, until: '2099-01-01' })).status, 400);
  assert.equal((await admin(env, 'slot', { ...week, until: '2099-12-01' })).status, 400);
  await admin(env, 'slots-close-all', {});
  assert.deepEqual(await (await ask(env, '/api/slots')).json(), []);
});

test('repartir de zéro efface les commandes et les stats, et rend le stock', async () => {
  const env = setup();
  env.DB.db.exec("INSERT INTO orders (number, email, delivery, payment, status, total_cents) VALUES ('A', 'a@b.fr', 'pickup', 'card', 'paid', 2900), ('B', 'a@b.fr', 'pickup', 'card', 'cancelled', 2900)");
  env.DB.db.exec("INSERT INTO order_items VALUES (1, 'tapis-rose', 2, 2900, 0), (2, 'tapis-rose', 5, 2900, 0)");
  env.DB.db.exec("INSERT INTO events VALUES ('2099-01-01', 'visit', 9)");
  assert.equal((await admin(env, 'reset', {})).status, 400);
  assert.equal((await admin(env, 'reset', { confirm: 'zero', restock: true })).status, 200);
  assert.equal(one(env, "SELECT stock FROM variants WHERE id = 'tapis-rose'").stock, 47);
  assert.equal(one(env, 'SELECT (SELECT COUNT(*) FROM orders) + (SELECT COUNT(*) FROM events) AS n').n, 0);
});
