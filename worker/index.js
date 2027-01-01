import { checkout, cancel, webhook, paymentsOn, shippingGrid } from './checkout.js';

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const route = `${request.method} ${pathname}`;

    if (route === 'GET /api/products') {
      const { results } = await env.DB.prepare(
        'SELECT id, product, name, price_cents, stock, weight_grams FROM variants WHERE active = 1 ORDER BY rowid'
      ).all();
      return Response.json(results);
    }
    if (route === 'GET /api/config') return Response.json({ payments: paymentsOn(env), shipping_grid: shippingGrid(env), packaging_grams: Number(env.PACKAGING_GRAMS ?? 0) });
    if (route === 'POST /api/checkout') return checkout(request, env);
    if (route === 'POST /api/cancel') return cancel(request, env);
    if (route === 'POST /api/stripe/webhook') return webhook(request, env);

    return Response.json({ error: 'Introuvable' }, { status: 404 });
  },
};
