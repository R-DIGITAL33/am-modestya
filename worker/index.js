import { checkout, cancel, webhook, paymentsOn, shippingGrid, homeGrid } from './checkout.js';
import { relaySearchOn, searchRelays } from './mondialrelay.js';
import { admin } from './admin.js';
import { account } from './account.js';
import { openSlots } from './slots.js';
import { count, ping } from './events.js';
import { gate } from './gate.js';
import { mailOn } from './mail.js';

export default {
  async fetch(request, env, ctx) {
    const { pathname, searchParams } = new URL(request.url);
    const route = `${request.method} ${pathname}`;
    const url = new URL(request.url);
    // Toujours en https (sinon « non sécurisé », et le cookie de /coulisses est refusé), et sans www.
    const bare = url.hostname === 'www.ammodestya.com';
    if (bare || (url.protocol === 'http:' && url.hostname.endsWith('ammodestya.com'))) {
      return Response.redirect(`https://${bare ? 'ammodestya.com' : url.hostname}${url.pathname}${url.search}`, 301);
    }
    const closed = await gate(request, env);
    if (closed) return closed;

    if (route === 'GET /api/products') {
      const { results } = await env.DB.prepare(
        'SELECT id, product, name, price_cents, stock, weight_grams, description, images FROM variants WHERE active = 1 AND deleted = 0 ORDER BY rowid'
      ).all();
      return Response.json(results.map((p) => ({ ...p, images: JSON.parse(p.images) })));
    }
    if (request.method === 'GET' && pathname.startsWith('/api/image/')) {
      const row = await env.DB.prepare('SELECT data FROM images WHERE id = ?1').bind(pathname.slice(11)).first();
      if (!row) return new Response(null, { status: 404 });
      // L'identifiant change avec la photo : le navigateur peut la garder un an.
      return new Response(Uint8Array.from(atob(row.data), (c) => c.charCodeAt(0)), {
        headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=31536000, immutable' },
      });
    }
    if (route === 'GET /api/config') {
      return Response.json({
        payments: paymentsOn(env), mail: mailOn(env), paypal: env.PAYPAL_ME || null, relay_search: relaySearchOn(env), shipping_grid: shippingGrid(env), home_grid: homeGrid(env),
        packaging_grams: Number(env.PACKAGING_GRAMS ?? 0),
      });
    }
    if (route === 'GET /api/promo') {
      const code = (searchParams.get('code') ?? '').trim().toUpperCase();
      const row = await env.DB.prepare('SELECT code, percent FROM promos WHERE code = ?1').bind(code).first();
      return row ? Response.json(row) : Response.json({ error: 'Ce code n’existe pas.' }, { status: 404 });
    }
    if (route === 'GET /api/relays') {
      const postcode = searchParams.get('cp') ?? '';
      if (!relaySearchOn(env) || !/^\d{5}$/.test(postcode)) return Response.json({ error: 'Saisissez un code postal à 5 chiffres.' }, { status: 400 });
      try {
        return Response.json(await searchRelays(env, postcode, Number(searchParams.get('g')) || 0));
      } catch (e) {
        console.error(e);
        return Response.json({ error: 'La liste des points relais n’est pas disponible pour le moment.' }, { status: 502 });
      }
    }
    if (pathname.startsWith('/api/admin/')) return admin(request, env, ctx);
    if (pathname === '/api/newsletter' || pathname === '/api/alerts' || pathname === '/api/account' || pathname.startsWith('/api/account/')) return account(request, env, ctx);
    if (route === 'GET /api/slots') return Response.json(await openSlots(env));
    if (route === 'POST /api/ping') {
      const id = await request.text();
      if (/^[0-9a-f-]{36}$/.test(id)) await ping(env, id, searchParams.has('rebours') ? 'rebours' : 'site');
      return new Response(null, { status: 204 });
    }
    if (route === 'POST /api/event') {
      const type = await request.text();
      if (['visit', 'cart', 'rebours'].includes(type)) await count(env, type);
      return new Response(null, { status: 204 });
    }
    if (route === 'POST /api/checkout') return checkout(request, env, ctx);
    if (route === 'POST /api/cancel') return cancel(request, env, ctx);
    if (route === 'POST /api/stripe/webhook') return webhook(request, env, ctx);

    // Tout passe par ici (voir wrangler.jsonc) : les pages et les images sont servies ensuite.
    if (pathname.startsWith('/api/') || !env.ASSETS) return Response.json({ error: 'Introuvable' }, { status: 404 });
    return env.ASSETS.fetch(request);
  },
};
