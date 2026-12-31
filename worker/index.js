export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === '/api/products' && request.method === 'GET') {
      const { results } = await env.DB.prepare(
        'SELECT id, product, name, price_cents, stock FROM variants WHERE active = 1 ORDER BY rowid'
      ).all();
      return Response.json(results);
    }

    return Response.json({ error: 'Introuvable' }, { status: 404 });
  },
};
