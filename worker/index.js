import { checkout, cancel, webhook, paymentsOn, shippingGrid, homeGrid } from './checkout.js';
import { relaySearchOn, searchRelays } from './mondialrelay.js';
import { admin } from './admin.js';
import { openSlots } from './slots.js';
import { count, ping } from './events.js';

export default {
  async fetch(request, env, ctx) {
    const { pathname, searchParams } = new URL(request.url);
    const route = `${request.method} ${pathname}`;

    if (route === 'GET /api/products') {
      const { results } = await env.DB.prepare(
        'SELECT id, product, name, price_cents, stock, weight_grams FROM variants WHERE active = 1 ORDER BY rowid'
      ).all();
      return Response.json(results);
    }
    if (route === 'GET /api/config') {
      return Response.json({
        payments: paymentsOn(env), relay_search: relaySearchOn(env), shipping_grid: shippingGrid(env), home_grid: homeGrid(env),
        packaging_grams: Number(env.PACKAGING_GRAMS ?? 0),
      });
    }
    if (route === 'GET /api/relays') {
      const postcode = searchParams.get('cp') ?? '';
      if (!relaySearchOn(env) || !/^\d{5}$/.test(postcode)) return Response.json({ error: 'Saisissez un code postal à 5 chiffres.' }, { status: 400 });
      try {
        return Response.json(await searchRelays(env, postcode, Number(searchParams.get('g')) || 0));
      } catch (e) {
        console.error(e);
        // Le code aide à comprendre : 1 = enseigne refusée, 8 ou 97 = clé privée refusée.
        const code = /^Mondial Relay (\d+)$/.exec(e.message)?.[1];
        return Response.json({ error: `La recherche de points relais ne répond pas${code ? ` (code ${code})` : ''}.` }, { status: 502 });
      }
    }
    if (pathname.startsWith('/api/admin/')) return admin(request, env);
    if (route === 'GET /api/slots') return Response.json(await openSlots(env));
    if (route === 'POST /api/ping') {
      const id = await request.text();
      if (/^[0-9a-f-]{36}$/.test(id)) await ping(env, id);
      return new Response(null, { status: 204 });
    }
    if (route === 'POST /api/event') {
      const type = await request.text();
      if (type === 'visit' || type === 'cart') await count(env, type);
      return new Response(null, { status: 204 });
    }
    if (route === 'POST /api/checkout') return checkout(request, env, ctx);
    if (route === 'POST /api/cancel') return cancel(request, env);
    if (route === 'POST /api/stripe/webhook') return webhook(request, env, ctx);

    return Response.json({ error: 'Introuvable' }, { status: 404 });
  },
};
