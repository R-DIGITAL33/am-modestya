import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';

function d1(db = new DatabaseSync(':memory:')) {
  const prepare = (sql, args = []) => ({
    bind: (...a) => prepare(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
  });
  const batch = async (list) => {
    db.exec('BEGIN');
    for (const s of list) await s.run();
    db.exec('COMMIT');
  };
  return { prepare, batch, db };
}
const migrations = () => readdirSync(new URL('../migrations/', import.meta.url)).sort().map((f) => readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
const database = () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  migrations().forEach((sql) => db.exec(sql));
  return d1(db);
};

const setup = () => ({
  DB: database(), STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', ADMIN_PASSWORD: 'un-long-mot-de-passe',
  SHIPPING_GRID: '1000:599,3000:799', HOME_GRID: '1000:949,2000:1099', PACKAGING_GRAMS: '100',
  MR_ENSEIGNE: 'BDTEST13', MR_PRIVATE_KEY: 'PrivateK', MR_API_LOGIN: 'l', MR_API_PASSWORD: 'p', MR_CUSTOMER_ID: 'BDTEST13',
  SENDER_NAME: 'AM Modestya', SENDER_STREET: '1 rue Exemple', SENDER_POSTCODE: '33000', SENDER_CITY: 'Bordeaux', SENDER_PHONE: '0600000000', SENDER_EMAIL: 'a@exemple.fr',
});
const req = (path, body, headers) => new Request(`https://boutique.test${path}`, { method: body ? 'POST' : 'GET', body, headers });
const order = (env) => env.DB.db.prepare('SELECT * FROM orders').get();

let calls;
const fake = (answers = {}) => {
  calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: String(init.body) });
    if (String(url).includes('stripe')) return Response.json({ id: 'cs_1', url: 'https://stripe.test/pay' });
    if (String(url).includes('asmx')) return new Response(answers.search ?? '<STAT>0</STAT><PointRelais_Details><Num>066974</Num><LgAdr1>TABAC DU PORT</LgAdr1><LgAdr3>2 QUAI</LgAdr3><CP>33000</CP><Ville>BORDEAUX</Ville><Distance>250</Distance></PointRelais_Details>');
    return new Response(answers.label ?? '<ShipmentCreationResponse><ShipmentsList><Shipment ShipmentNumber="31234567"><LabelList><Label><Output>https://connect.mondialrelay.com/pdf?a=1&amp;b=2</Output></Label></LabelList></Shipment></ShipmentsList><StatusList/></ShipmentCreationResponse>');
  };
};

const paid = (env) => {
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { metadata: { order: order(env).number }, payment_status: 'paid' } } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', env.STRIPE_WEBHOOK_SECRET).update(`${t}.${body}`).digest('hex');
  return worker.fetch(req('/api/stripe/webhook', body, { 'stripe-signature': `t=${t},v1=${v1}` }), env);
};
const customer = { first: 'Éléonore', last: 'Du Pont', email: 'c@exemple.fr', phone: '06 11 11 11 11', street: '3 allée des Rosées', postcode: '33100', city: 'Bordeaux' };
const relay = { id: '066974', name: 'TABAC DU PORT', address: '2 QUAI, 33000 BORDEAUX' };
const buy = (env, body) => worker.fetch(req('/api/checkout', JSON.stringify({ customer, ...body })), env);

test('liste les points relais avec la clé de sécurité attendue', async () => {
  const env = setup();
  fake();
  const r = await worker.fetch(req('/api/relays?cp=33000&g=1000'), env);
  assert.deepEqual(await r.json(), [{ ...relay, meters: 250 }]);
  const expected = createHash('md5').update('BDTEST13FR3300010' + '0024R02010PrivateK').digest('hex').toUpperCase();
  assert.match(calls[0].body, new RegExp(`<Security>${expected}</Security>`));
});

test('un paiement crée un seul bordereau au nom de la cliente', async () => {
  const env = setup();
  fake();
  assert.equal((await buy(env, { delivery: 'relay', items: [{ id: 'tapis-rose', qty: 1 }] })).status, 400); // point relais manquant
  await buy(env, { delivery: 'relay', relay, items: [{ id: 'tapis-rose', qty: 1 }] });
  assert.equal(order(env).shipping_cents, 599); // 900 g + 100 g de carton
  await paid(env);
  await paid(env);
  const labels = calls.filter((c) => c.url.includes('connect-api'));
  assert.equal(labels.length, 1);
  assert.match(labels[0].body, /Mode="24R" Location="FR-066974"/);
  assert.match(labels[0].body, /<Firstname>Eleonore<\/Firstname><Lastname>Du Pont<\/Lastname>/);
  assert.match(labels[0].body, /<Streetname>3 allee des Rosees<\/Streetname>/);
  assert.equal(order(env).tracking_number, '31234567');
  assert.equal(order(env).label_url, 'https://connect.mondialrelay.com/pdf?a=1&b=2');
});

test('à domicile, le bordereau utilise l’adresse de livraison ; une erreur peut être relancée', async () => {
  const env = setup();
  console.error = () => {};
  fake({ label: '<StatusList><Status Code="10" Level="Critical Error" Message="Adresse refusee"/></StatusList>' });
  assert.equal((await buy(env, { delivery: 'home', customer: { ...customer, postcode: '97400' }, items: [{ id: 'tote', qty: 1 }] })).status, 400);
  await buy(env, { delivery: 'home', customer: { ...customer, street: '9 rue Neuve', postcode: '75001', city: 'Paris' }, items: [{ id: 'tapis-vert', gift: true, qty: 1 }] });
  assert.equal(order(env).shipping_cents, 1099); // 900 + 400 + 100 g
  await paid(env);
  assert.equal(order(env).label_state, 'error');
  assert.equal(order(env).label_error, 'Adresse refusee');

  fake();
  const auth = { authorization: 'Bearer un-long-mot-de-passe' };
  await worker.fetch(req('/api/admin/label', JSON.stringify({ number: order(env).number }), auth), env);
  assert.match(calls[0].body, /Mode="HOM" Location=""/);
  assert.match(calls[0].body, /<City>Paris<\/City>/);
  const list = await (await worker.fetch(req('/api/admin/orders', undefined, auth), env)).json();
  assert.equal(list.orders[0].tracking_number, '31234567');
  assert.equal(list.orders[0].items[0].gift_box, 1);
});

test('la page des commandes refuse un mauvais mot de passe', async () => {
  const env = setup();
  assert.equal((await worker.fetch(req('/api/admin/orders'), env)).status, 401);
  assert.equal((await worker.fetch(req('/api/admin/orders', undefined, { authorization: 'Bearer non' }), env)).status, 401);
});

test('la migration conserve les commandes déjà enregistrées', () => {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const all = migrations();
  all.slice(0, 3).forEach((sql) => db.exec(sql));
  db.exec("INSERT INTO orders (number, email, delivery, payment, status, total_cents) VALUES ('AM-1', '', 'relay', 'card', 'paid', 1)");
  db.exec("INSERT INTO order_items VALUES (1, 'tote', 1, 1600, 0)");
  db.exec(`BEGIN; ${all[3]} COMMIT;`);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM order_items').get().n, 1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

test('sans identifiants, la recherche utilise ceux de test, mais jamais en vente réelle', async () => {
  const env = { ...setup(), MR_ENSEIGNE: '', MR_PRIVATE_KEY: '' };
  fake();
  assert.equal((await worker.fetch(req('/api/relays?cp=33000'), env)).status, 200);
  assert.match(calls[0].body, /<Enseigne>BDTEST13<\/Enseigne>/);
  assert.equal((await worker.fetch(req('/api/relays?cp=33000'), { ...env, STRIPE_SECRET_KEY: 'sk_live_x' })).status, 400);
});

test('une clé refusée passe à la suivante, puis affiche le code Mondial Relay', async () => {
  const env = setup();
  console.error = () => {};
  fake();
  const answer = globalThis.fetch;
  let tries = 0;
  globalThis.fetch = async (url, init) => (++tries === 1 ? new Response('<STAT>97</STAT>') : answer(url, init));
  assert.equal((await worker.fetch(req('/api/relays?cp=33000'), env)).status, 200);
  fake({ search: '<STAT>97</STAT>' });
  const r = await worker.fetch(req('/api/relays?cp=33000'), env);
  assert.match((await r.json()).error, /pas disponible/);
  assert.equal(calls.length, 3);
});

test('paiement express : aucune saisie, les coordonnées reviennent de Stripe', async () => {
  const env = setup();
  fake();
  const r = await buy(env, { delivery: 'home', express: true, customer: undefined, items: [{ id: 'tote', qty: 1 }] });
  assert.equal(r.status, 200);
  const sent = new URLSearchParams(calls[0].body);
  assert.equal(sent.get('shipping_address_collection[allowed_countries][0]'), 'FR');
  assert.equal(sent.get('customer_email'), null);
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: {
    metadata: { order: order(env).number }, payment_status: 'paid', customer_details: { email: 'x@y.fr', phone: '+33612345678', name: 'Sara K' },
    collected_information: { shipping_details: { name: 'Sara K', address: { line1: '4 rue B', postal_code: '69001', city: 'Lyon' } } },
  } } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', env.STRIPE_WEBHOOK_SECRET).update(`${t}.${body}`).digest('hex');
  await worker.fetch(req('/api/stripe/webhook', body, { 'stripe-signature': `t=${t},v1=${v1}` }), env);
  assert.deepEqual([order(env).customer_name, order(env).street, order(env).postcode, order(env).email], ['Sara K', '4 rue B', '69001', 'x@y.fr']);
  assert.equal(order(env).tracking_number, '31234567');
});
