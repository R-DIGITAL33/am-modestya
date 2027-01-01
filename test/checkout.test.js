import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import worker from '../worker/index.js';

// Imite D1 avec SQLite en mémoire, à partir des vraies migrations.
function d1() {
  const db = new DatabaseSync(':memory:');
  for (const f of ['0001_init', '0002_telephone', '0003_poids', '0004_livraison', '0005_admin', '0006_direct']) db.exec(readFileSync(new URL(`../migrations/${f}.sql`, import.meta.url), 'utf8'));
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
  assert.equal(order(env).weight_grams, 2 * 1300 + 100);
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

const fakePaypal = (capture = { status: 'COMPLETED' }) => {
  const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push(String(url));
    if (url.endsWith('/oauth2/token')) return Response.json({ access_token: 't' });
    if (url.endsWith('/capture')) {
      const amount = { currency_code: 'EUR', value: capture.value ?? seen.total };
      return Response.json({ purchase_units: [{ payments: { captures: [{ status: capture.status, amount }] } }] });
    }
    seen.total = JSON.parse(init.body).purchase_units[0].amount.value;
    return Response.json({ id: 'PP-ORDER1', links: [{ rel: 'payer-action', href: 'https://paypal.test/pay' }] });
  };
  return seen;
};
const withPaypal = () => ({ ...setup(), PAYPAL_CLIENT_ID: 'id', PAYPAL_CLIENT_SECRET: 'secret' });
const payPal = (env) => worker.fetch(post('/api/checkout', JSON.stringify({ delivery: 'home', items: [{ id: 'tapis-bleu', qty: 1 }], customer, payment: 'paypal' })), env);
const back = (env) => worker.fetch(new Request('https://boutique.test/api/paypal/return?token=PP-ORDER1'), env);

test('PayPal : la commande n’est validée qu’après l’encaissement, une seule fois', async () => {
  const env = withPaypal();
  const seen = fakePaypal();
  const before = stock(env, 'tapis-bleu');
  assert.equal((await (await payPal(env)).json()).url, 'https://paypal.test/pay');
  assert.equal(order(env).status, 'reserved');
  assert.equal(stock(env, 'tapis-bleu'), before - 1);
  assert.match((await back(env)).headers.get('location'), /\/merci\?commande=AM-\w+$/);
  assert.equal(order(env).status, 'paid');
  await back(env);
  assert.equal(seen.filter((u) => u.endsWith('/capture')).length, 1);
});

test('PayPal : paiement refusé ou montant différent, le stock revient et rien n’est validé', async () => {
  for (const capture of [{ status: 'DECLINED' }, { status: 'COMPLETED', value: '1.00' }]) {
    const env = withPaypal();
    fakePaypal(capture);
    const before = stock(env, 'tapis-bleu');
    await payPal(env);
    assert.match((await back(env)).headers.get('location'), /\/panier\?paypal=echec$/);
    assert.equal(order(env).status, 'cancelled');
    assert.equal(stock(env, 'tapis-bleu'), before);
  }
});

test('PayPal : abandon avant paiement, la réservation est rendue', async () => {
  const env = withPaypal();
  fakePaypal();
  const before = stock(env, 'tapis-bleu');
  const { number } = await (await payPal(env)).json();
  await worker.fetch(post('/api/cancel', JSON.stringify({ number })), env);
  assert.equal(stock(env, 'tapis-bleu'), before);
});
