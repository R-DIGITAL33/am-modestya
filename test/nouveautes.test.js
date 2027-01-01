import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';

const files = readdirSync(new URL('../migrations/', import.meta.url)).sort();
const run = (db, f) => db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));

// Faux serveur SMTP : répond comme Gmail et garde les messages reçus.
function smtp(box, { password = true } = {}) {
  return () => {
    let push;
    let data = false;
    let to;
    const readable = new ReadableStream({ start(c) { push = (line) => c.enqueue(new TextEncoder().encode(`${line}\r\n`)); push('220 ok'); } });
    const writable = new WritableStream({
      write(chunk) {
        const text = new TextDecoder().decode(chunk);
        if (data) { data = false; box.push({ to, raw: text }); return push('250 ok'); }
        if (text.startsWith('EHLO')) { push('250-smtp'); return push('250 AUTH PLAIN'); }
        if (text.startsWith('AUTH')) return push(password ? '235 ok' : '535 non');
        if (text.startsWith('RCPT')) to = text.match(/<(.*)>/)[1];
        if (text.startsWith('DATA')) { data = true; return push('354 go'); }
        push(text.startsWith('QUIT') ? '221 bye' : '250 ok');
      },
    });
    return { readable, writable, close: async () => {} };
  };
}
// Texte lisible d'un message reçu (les deux parties sont en base64).
const body = (m) => m.raw.split(/\r\n--am-/).slice(1, 3).map((p) => Buffer.from(p.split('\r\n\r\n')[1] ?? '', 'base64').toString()).join('\n');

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
  const box = [];
  return { box, DB: { prepare, batch, db }, ADMIN_PASSWORD: 'secret-long', SMTP_USER: 'boutique@gmail.com', SMTP_PASSWORD: 'abcd efgh ijkl mnop', SMTP_CONNECT: smtp(box) };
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
  assert.equal((await (await admin(env, 'products')).json()).find((p) => p.id === id).waiting, 1);
  const change = { id, stock: 4, was: 0, price_cents: 500, weight_grams: 20, active: true };
  await admin(env, 'product', change);
  assert.equal(env.box.length, 1);
  assert.equal(env.box[0].to, 'a@b.fr');
  assert.match(body(env.box[0]), /Chouchou satin est de nouveau en stock/);
  assert.equal(one(env, 'SELECT COUNT(*) AS n FROM alerts').n, 0);
});

test('un envoi refusé garde l’alerte pour plus tard et ne bloque rien', async () => {
  const env = setup();
  env.SMTP_CONNECT = smtp(env.box, { password: false });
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
