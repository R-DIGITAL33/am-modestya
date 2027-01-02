import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';

// Imite D1 avec SQLite en mémoire, à partir des vraies migrations.
function d1() {
  const db = new DatabaseSync(':memory:');
  for (const f of ['0001_init', '0002_telephone', '0003_poids', '0004_livraison', '0005_admin', '0006_direct', '0007_clients', '0008_paypal_poids', '0009_promos', '0010_produits_favoris_emails', '0011_plage_creneaux', '0012_mot_de_passe_oublie', '0013_compteurs_rebours']) db.exec(readFileSync(new URL(`../migrations/${f}.sql`, import.meta.url), 'utf8'));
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
  return { prepare, batch, db };
}

const setup = () => ({ DB: d1(), STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', SHIPPING_GRID: '1000:490,3000:690', HOME_GRID: '1000:949,3000:1099', PACKAGING_GRAMS: '100' });
const post = (path, body, headers) => new Request(`https://boutique.test${path}`, { method: 'POST', body, headers });
const pay = (env, items, delivery = 'relay') => worker.fetch(post('/api/checkout', JSON.stringify({ delivery, items, customer, relay: delivery === 'relay' ? { id: '066974', name: 'R', address: 'A' } : undefined })), env);
const customer = { first: 'Amina', last: 'Test', email: 'a@b.fr', phone: '06 00 00 00 00', street: '1 rue A', postcode: '33000', city: 'Bordeaux' };
const stock = (env, id) => env.DB.db.prepare('SELECT stock FROM variants WHERE id = ?').get(id).stock;
const order = (env) => env.DB.db.prepare('SELECT * FROM orders').get();

const hook = (env, type, object) => {
  const body = JSON.stringify({ type, data: { object } });
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', env.STRIPE_WEBHOOK_SECRET).update(`${t}.${body}`).digest('hex');
  return worker.fetch(post('/api/stripe/webhook', body, { 'stripe-signature': `t=${t},v1=${v1}` }), env);
};

let sent;
let calls = 0;
const fakeStripe = (ok = true) => {
  calls = 0;
  globalThis.fetch = async (url, init) => {
    sent = init.body;
    return Response.json(ok ? { id: `cs_${++calls}`, url: 'https://stripe.test/pay' } : { error: { message: 'non' } }, { status: ok ? 200 : 400 });
  };
};

test('réserve le stock et calcule les prix côté serveur', async () => {
  const env = setup();
  fakeStripe();
  const r = await pay(env, [{ id: 'tapis-bleu', gift: true, qty: 2, unit: 1 }]);
  const answer = await r.json();
  assert.equal(answer.url, 'https://stripe.test/pay');
  assert.match(answer.number, /^AM-/); // le site s'en sert pour libérer un paiement abandonné
  assert.equal(stock(env, 'tapis-bleu'), 6);
  assert.equal(order(env).total_cents, 2 * 3300 + 690);
  assert.equal(order(env).weight_grams, 2 * 960 + 100);
  assert.equal(sent.get('line_items[0][price_data][unit_amount]'), '3300');
});

test('ne vend jamais plus que le stock, et ne réserve rien à moitié', async () => {
  const env = setup();
  fakeStripe();
  const r = await pay(env, [{ id: 'tapis-rose', qty: 1 }, { id: 'tapis-violet', qty: 8 }], 'pickup');
  assert.equal(r.status, 409);
  assert.equal(stock(env, 'tapis-rose'), 45);
  assert.equal(order(env), undefined);
});

test('une session expirée rend le stock une seule fois', async () => {
  const env = setup();
  fakeStripe();
  await pay(env, [{ id: 'tote', qty: 3 }], 'pickup');
  const session = { metadata: { order: order(env).number } };
  await hook(env, 'checkout.session.expired', session);
  await hook(env, 'checkout.session.expired', session);
  assert.equal(stock(env, 'tote'), 30);
  assert.equal(order(env).status, 'cancelled');
});

test('un paiement confirmé enregistre la commande', async () => {
  const env = setup();
  fakeStripe();
  await pay(env, [{ id: 'tote', qty: 1 }]);
  await hook(env, 'checkout.session.completed', {
    metadata: { order: order(env).number },
    payment_status: 'paid',
    customer_details: { email: 'a@b.fr', phone: '+33600000000' },
    custom_fields: [{ key: 'relais', text: { value: 'Relais, Bordeaux' } }],
  });
  assert.equal(order(env).status, 'paid');
  assert.equal(order(env).relay_point, 'R, A');
  assert.equal(order(env).phone, '+33600000000');
  assert.equal(stock(env, 'tote'), 29);
});

test('refuse un faux webhook, et rend le stock si Stripe échoue', async () => {
  const env = setup();
  const bad = await worker.fetch(post('/api/stripe/webhook', '{}', { 'stripe-signature': 't=1,v1=00' }), env);
  assert.equal(bad.status, 400);
  fakeStripe(false);
  console.error = () => {};
  assert.equal((await pay(env, [{ id: 'tote', qty: 2 }])).status, 502);
  assert.equal(stock(env, 'tote'), 30);
});

test('les frais d’envoi suivent le poids, et un colis trop lourd ne part pas en relais', async () => {
  const env = setup();
  fakeStripe();
  await pay(env, [{ id: 'tote', qty: 1 }]); // 200 + 100 g -> premier palier
  assert.equal(order(env).shipping_cents, 490);
  assert.equal((await pay(env, [{ id: 'tapis-rose', qty: 4 }])).status, 503); // 3700 g, hors grille
  assert.equal(stock(env, 'tapis-rose'), 45);
  const r = await pay(env, [{ id: 'tapis-rose', qty: 4 }], 'pickup'); // retrait : pas de frais
  assert.equal(r.status, 200);
});

test('sans clé Stripe ou sans tarif d’envoi, rien n’est réservé', async () => {
  const env = setup();
  assert.equal((await pay({ ...env, STRIPE_SECRET_KEY: '' }, [{ id: 'tote', qty: 1 }])).status, 503);
  assert.equal((await pay({ ...env, SHIPPING_GRID: '' }, [{ id: 'tote', qty: 1 }])).status, 503);
  assert.equal(stock(env, 'tote'), 30);
});

const items = (env) => env.DB.db.prepare('SELECT variant_id, quantity, unit_cents, gift_box FROM order_items ORDER BY gift_box, variant_id').all();

test('dès 85 € d’articles, un tote bag offert est ajouté et sort du stock', async () => {
  const env = setup();
  fakeStripe();
  const before = stock(env, 'tote');
  await pay(env, [{ id: 'tapis-rose', qty: 3 }], 'pickup');
  assert.equal(stock(env, 'tote'), before - 1);
  assert.equal(order(env).total_cents, 3 * 2900);
  assert.ok(items(env).some((i) => i.variant_id === 'tote' && i.gift_box === 2 && i.unit_cents === 0));
  assert.equal(sent.get('line_items[1][quantity]'), null); // rien à 0 € envoyé à Stripe
});

test('codes promo créés et supprimés dans l’admin', async () => {
  const env = { ...setup(), ADMIN_PASSWORD: 'secret-long' };
  fakeStripe();
  const admin = (path, body) => worker.fetch(new Request(`https://boutique.test/api/admin/${path}`, { method: 'POST', body: JSON.stringify(body), headers: { authorization: 'Bearer secret-long' } }), env);
  const buy = () => worker.fetch(post('/api/checkout', JSON.stringify({ delivery: 'pickup', items: [{ id: 'tapis-rose', qty: 1 }], customer, promo: 'eid10' })), env);
  assert.equal((await buy()).status, 400);
  assert.equal((await admin('promo', { code: 'eid10', percent: 10 })).status, 200);
  assert.equal((await admin('promo', { code: 'EID10', percent: 20 })).status, 409);
  assert.equal((await admin('promo', { code: 'X', percent: 100 })).status, 400);
  assert.equal((await (await worker.fetch(new Request('https://boutique.test/api/promo?code=Eid10'), env)).json()).percent, 10);
  assert.equal((await buy()).status, 200);
  assert.equal(order(env).total_cents, 2610);
  env.DB.db.prepare("UPDATE orders SET status = 'paid'").run();
  assert.equal((await buy()).status, 400); // une fois par cliente
  await admin('promo-delete', { code: 'EID10' });
  assert.equal((await worker.fetch(new Request('https://boutique.test/api/promo?code=EID10'), env)).status, 404);
});

test('espace client : inscription, connexion, et seules ses commandes', async () => {
  const env = setup();
  fakeStripe();
  const call = (path, body, cookie) => worker.fetch(new Request(`https://boutique.test/api/${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: cookie ? { cookie } : {} }), env);
  await pay(env, [{ id: 'tote', qty: 1 }], 'pickup'); // commande d’une inconnue au même e-mail
  env.DB.db.prepare("UPDATE orders SET status = 'paid'").run();
  const signup = await call('account/signup', { email: 'A@b.fr', password: 'motdepasse1' });
  const cookie = signup.headers.get('set-cookie').split(';')[0];
  assert.match(signup.headers.get('set-cookie'), /HttpOnly.*Secure/);
  assert.equal((await (await call('account', null, cookie)).json()).orders.length, 0);
  await worker.fetch(new Request('https://boutique.test/api/checkout', { method: 'POST', headers: { cookie }, body: JSON.stringify({ delivery: 'pickup', items: [{ id: 'tote', qty: 1 }], customer }) }), env);
  env.DB.db.prepare("UPDATE orders SET status = 'paid'").run();
  assert.equal((await (await call('account', null, cookie)).json()).orders.length, 1);
  assert.equal((await call('account/signup', { email: 'a@b.fr', password: 'motdepasse1' })).status, 409);
  assert.equal((await call('account/login', { email: 'a@b.fr', password: 'faux' })).status, 401);
  assert.equal((await call('account/login', { email: 'a@b.fr', password: 'motdepasse1' })).status, 200);
  await call('account/logout', {}, cookie);
  assert.equal((await (await call('account', null, cookie)).json()).customer, null);
});

test('PayPal : commande en attente, articles réservés, payée seulement par la boutique', async () => {
  const env = { ...setup(), PAYPAL_ME: 'Boutique', ADMIN_PASSWORD: 'secret-long' };
  fakeStripe();
  const r = await worker.fetch(post('/api/checkout', JSON.stringify({ delivery: 'pickup', items: [{ id: 'tote', qty: 2 }], customer, payment: 'paypal' })), env);
  const { url, number } = await r.json();
  assert.match(url, /\/merci\?commande=AM-[0-9A-F]{10}&paypal=3200$/);
  assert.equal(number, undefined); // rien à annuler automatiquement au retour
  assert.equal(calls, 0); // Stripe n'intervient pas
  assert.equal(stock(env, 'tote'), 28);
  assert.equal(order(env).status, 'reserved');
  const admin = (path, body) => worker.fetch(new Request(`https://boutique.test/api/admin/${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { authorization: 'Bearer secret-long' } }), env);
  assert.equal((await (await admin('orders')).json()).orders.length, 1);
  await admin('paypal-paid', { number: order(env).number });
  assert.equal(order(env).status, 'paid');
  await admin('cancel', { number: order(env).number });
  assert.equal(order(env).status, 'paid'); // une commande payée ne s'annule pas par ce bouton
});

test('profil, e-mail et mot de passe de l’espace client', async () => {
  const env = setup();
  const call = (path, body, cookie) => worker.fetch(new Request(`https://boutique.test/api/${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: cookie ? { cookie } : {} }), env);
  const cookie = (await call('account/signup', { email: 'a@b.fr', password: 'motdepasse1', first: 'Amina', birth: '1995-03-14', newsletter: true })).headers.get('set-cookie').split(';')[0];
  const me = async (c) => (await (await call('account', null, c)).json()).customer;
  assert.equal((await me(cookie)).profile.birth, '1995-03-14');
  assert.equal((await me(cookie)).newsletter, true);
  await call('account/profile', { first: 'Amina', birth: '3000-01-01', phone: '0600000000', newsletter: false }, cookie);
  assert.deepEqual((await me(cookie)).profile, { first: 'Amina', phone: '0600000000' });
  assert.equal((await me(cookie)).newsletter, false);
  assert.equal((await call('account/email', { email: 'c@d.fr', password: 'faux' }, cookie)).status, 400);
  await call('account/email', { email: 'c@d.fr', password: 'motdepasse1' }, cookie);
  assert.equal((await me(cookie)).email, 'c@d.fr');
  const changed = await call('account/password', { password: 'motdepasse1', next: 'motdepasse2' }, cookie);
  assert.equal(await me(cookie), null); // l’ancienne session ne vaut plus rien
  assert.equal((await me(changed.headers.get('set-cookie').split(';')[0])).email, 'c@d.fr');
  assert.equal((await call('account/login', { email: 'c@d.fr', password: 'motdepasse2' })).status, 200);
});

test('le formulaire du panier inscrit la cliente, et seule elle peut rattacher ses commandes', async () => {
  const env = { ...setup(), PAYPAL_ME: 'Boutique' };
  const buy = (password) => worker.fetch(post('/api/checkout', JSON.stringify({ delivery: 'pickup', items: [{ id: 'tote', qty: 1 }], customer, payment: 'paypal', password })), env);
  const call = (path, body, cookie) => worker.fetch(new Request(`https://boutique.test/api/${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { cookie } }), env);
  await buy(); // commande sans compte
  const first = order(env).number;
  const r = await buy('motdepasse1');
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const mine = async () => (await (await call('account', null, cookie)).json()).orders.length;
  assert.equal(await mine(), 1);
  env.DB.db.prepare("UPDATE orders SET status = 'paid'").run(); // sinon la limite de commandes en attente s'applique
  assert.equal((await buy('mauvais-mot-de-passe')).status, 400);
  assert.equal((await call('account/claim', { number: 'AM-0000000000' }, cookie)).status, 400);
  assert.equal((await call('account/claim', { number: first.toLowerCase() }, cookie)).status, 200);
  assert.equal(await mine(), 2);
});
