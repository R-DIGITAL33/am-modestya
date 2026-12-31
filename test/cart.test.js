import test from 'node:test';
import assert from 'node:assert/strict';
import { add, removeOne, fitToStock, totalCents } from '../src/cart.js';

const rose = { id: 'tapis-rose', product: 'tapis', price_cents: 2900, stock: 2 };
const tote = { id: 'tote', product: 'tote', price_cents: 1600, stock: 1 };

test('la boîte cadeau ajoute 4 € au tapis seulement', () => {
  const cart = add(add([], rose, true), tote, true);
  assert.equal(totalCents(cart, [rose, tote]), 4900);
});

test('le panier ne dépasse jamais le stock, avec ou sans boîte', () => {
  const cart = add(add(add([], rose, true), rose, false), rose, false);
  assert.equal(cart.reduce((n, l) => n + l.qty, 0), 2);
});

test('retrait et ajustement au stock', () => {
  const cart = add(add([], rose), rose);
  assert.equal(removeOne(cart, 'tapis-rose', false)[0].qty, 1);
  assert.equal(fitToStock(cart, [{ ...rose, stock: 1 }])[0].qty, 1);
  assert.deepEqual(fitToStock(cart, [{ ...rose, stock: 0 }]), []);
});
