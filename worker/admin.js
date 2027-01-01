// Page des commandes, protégée par le secret ADMIN_PASSWORD.
import { createHash, timingSafeEqual } from 'node:crypto';
import { labelsOn, makeLabel } from './mondialrelay.js';

const digest = (v) => createHash('sha256').update(v).digest();

export async function admin(request, env) {
  const given = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!env.ADMIN_PASSWORD) return Response.json({ error: 'Ajoutez le secret ADMIN_PASSWORD dans Cloudflare.' }, { status: 503 });
  if (!timingSafeEqual(digest(given), digest(env.ADMIN_PASSWORD))) return Response.json({ error: 'Mot de passe incorrect.' }, { status: 401 });

  const route = `${request.method} ${new URL(request.url).pathname}`;
  if (route === 'GET /api/admin/orders') {
    const filter = "o.status NOT IN ('reserved', 'cancelled')";
    const { results: orders } = await env.DB.prepare(`SELECT o.* FROM orders o WHERE ${filter} ORDER BY o.id DESC LIMIT 100`).all();
    const { results: items } = await env.DB.prepare(
      `SELECT i.order_id, i.quantity, i.gift_box, v.product, v.name FROM order_items i JOIN variants v ON v.id = i.variant_id
       WHERE i.order_id IN (SELECT o.id FROM orders o WHERE ${filter} ORDER BY o.id DESC LIMIT 100)`
    ).all();
    return Response.json({ labels: labelsOn(env), orders: orders.map((o) => ({ ...o, items: items.filter((i) => i.order_id === o.id) })) });
  }

  const { number } = (await request.json().catch(() => null)) ?? {};
  if (typeof number !== 'string') return Response.json({ error: 'Demande invalide.' }, { status: 400 });
  if (route === 'POST /api/admin/label') await makeLabel(env, number);
  else if (route === 'POST /api/admin/shipped') {
    await env.DB.prepare("UPDATE orders SET status = 'shipped' WHERE number = ?1 AND status = 'paid'").bind(number).run();
  } else return Response.json({ error: 'Introuvable' }, { status: 404 });
  return Response.json({ ok: true });
}
