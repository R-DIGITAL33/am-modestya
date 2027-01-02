import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';

const env = (OUVERTURE) => ({ OUVERTURE, ADMIN_PASSWORD: 'secret-long', ASSETS: { fetch: async (r) => new Response(`fichier ${new URL(r.url).pathname}`) } });
const call = (e, path, init) => worker.fetch(new Request(`https://b.test${path}`, init), e);
const login = (e, password) => call(e, '/coulisses', { method: 'POST', body: new URLSearchParams({ motdepasse: password }) });

test('avant l’ouverture, le public ne reçoit que le compte à rebours', async () => {
  const e = env('2099-01-01T00:00:00+01:00');
  for (const path of ['/', '/catalogue', '/index.html', '/assets/index.js', '/img/detail-satin.webp', '/coulissesx']) assert.equal(await (await call(e, path)).text(), 'fichier /bientot', path);
  assert.equal(await (await call(e, '/annonce')).text(), 'fichier /annonce');
  assert.equal((await call(e, '/api/products')).status, 403);
  assert.equal((await call(e, '/api/checkout', { method: 'POST', body: '{}' })).status, 403);
  assert.match(await (await call(e, '/admin')).text(), /Mot de passe/);
  assert.equal((await login(e, 'faux')).status, 401);
  assert.equal((await call(e, '/', { headers: { cookie: 'am_coulisses=faux' } })).headers.get('x-robots-tag'), 'noindex');
});

test('le mot de passe ouvre la boutique sur l’appareil, et la date l’ouvre à tous', async () => {
  const e = env('2099-01-01T00:00:00+01:00');
  const res = await login(e, 'secret-long');
  assert.equal(res.status, 303);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  assert.equal(await (await call(e, '/catalogue', { headers: { cookie } })).text(), 'fichier /catalogue');
  assert.equal(await (await call(e, '/coulisses/essai', { headers: { cookie } })).text(), 'fichier /bientot');
  const out = await call(e, '/coulisses/sortir', { headers: { cookie } });
  assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(await (await call(env('2020-01-01T00:00:00+01:00'), '/catalogue')).text(), 'fichier /catalogue');
});

test('le http est renvoyé vers https', async () => {
  const e = env('2099-01-01T00:00:00+01:00');
  const res = await worker.fetch(new Request('http://ammodestya.com/coulisses'), e);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get('location'), 'https://ammodestya.com/coulisses');
  assert.equal(await (await call(e, '/logo-mail.png')).text(), 'fichier /logo-mail.png');
});
