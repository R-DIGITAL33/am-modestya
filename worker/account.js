// Espace client : inscription et connexion par e-mail et mot de passe, et newsletter.
// Le site n'envoie pas encore d'e-mails : un compte ne voit que les commandes passées en étant connecté.
import { createHash, timingSafeEqual } from 'node:crypto';

const DAYS = 90;
const json = (body, status = 200, headers) => Response.json(body, { status, headers });
const fail = (error, status = 400) => json({ error }, status);
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const sha = (v) => createHash('sha256').update(v).digest('hex');
export const validEmail = (v) => typeof v === 'string' && v.length <= 100 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

async function derive(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 100_000 }, key, 256));
}

const cookie = (request, value, age) =>
  `am_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
const tokenOf = (request) => request.headers.get('cookie')?.match(/(?:^|;\s*)am_session=([0-9a-f]{64})/)?.[1];

export async function customerFrom(request, env) {
  const token = tokenOf(request);
  if (!token) return null;
  return env.DB.prepare('SELECT c.id, c.email, c.profile FROM sessions s JOIN customers c ON c.id = s.customer_id WHERE s.token_hash = ?1 AND s.expires_at > ?2')
    .bind(sha(token), Date.now()).first();
}

async function open(request, env, id) {
  const token = random();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(Date.now()),
    env.DB.prepare('INSERT INTO sessions (token_hash, customer_id, expires_at) VALUES (?1, ?2, ?3)').bind(sha(token), id, Date.now() + DAYS * 86400_000),
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(request, token, DAYS * 86400) });
}

async function me(request, env) {
  const c = await customerFrom(request, env);
  if (!c) return json({ customer: null });
  const mine = "o.customer_id = ?1 AND o.status NOT IN ('reserved', 'cancelled')";
  const { results: orders } = await env.DB.prepare(
    `SELECT o.id, o.number, o.status, o.prepared_at, o.delivery, o.total_cents, o.tracking_number, o.postcode, o.relay_point, o.created_at, s.starts_at
     FROM orders o LEFT JOIN slots s ON s.id = o.slot_id WHERE ${mine} ORDER BY o.id DESC LIMIT 50`
  ).bind(c.id).all();
  const { results: items } = await env.DB.prepare(
    `SELECT i.order_id, i.quantity, i.gift_box, v.product, v.name FROM order_items i JOIN orders o ON o.id = i.order_id JOIN variants v ON v.id = i.variant_id WHERE ${mine}`
  ).bind(c.id).all();
  return json({ customer: { email: c.email, profile: JSON.parse(c.profile ?? '{}') }, orders: orders.map((o) => ({ ...o, items: items.filter((i) => i.order_id === o.id) })) });
}

export async function account(request, env) {
  const route = `${request.method} ${new URL(request.url).pathname}`;
  if (route === 'GET /api/account') return me(request, env);
  const body = (await request.json().catch(() => null)) ?? {};
  const email = String(body.email ?? '').trim().toLowerCase();

  if (route === 'POST /api/newsletter') {
    if (!validEmail(email)) return fail('Vérifiez votre adresse e-mail.');
    await env.DB.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?1)').bind(email).run();
    return json({ ok: true });
  }
  if (route === 'POST /api/account/signup') {
    if (!validEmail(email)) return fail('Vérifiez votre adresse e-mail.');
    if (typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 100) return fail('Choisissez un mot de passe d’au moins 8 caractères.');
    const salt = random();
    const row = await env.DB.prepare('INSERT OR IGNORE INTO customers (email, password_hash, salt) VALUES (?1, ?2, ?3) RETURNING id')
      .bind(email, await derive(body.password, salt), salt).first();
    return row ? open(request, env, row.id) : fail('Un compte existe déjà avec cet e-mail. Connectez-vous.', 409);
  }
  if (route === 'POST /api/account/login') {
    const c = await env.DB.prepare('SELECT id, password_hash, salt, fails, locked_until FROM customers WHERE email = ?1').bind(email).first();
    if (c?.locked_until > Date.now()) return fail('Trop d’essais. Réessayez dans un quart d’heure.', 429);
    const given = await derive(String(body.password ?? '').slice(0, 100), c?.salt ?? 'x');
    if (!c || !timingSafeEqual(Buffer.from(given), Buffer.from(c.password_hash))) {
      if (c) {
        const fails = c.fails + 1;
        await env.DB.prepare('UPDATE customers SET fails = ?2, locked_until = ?3 WHERE id = ?1').bind(c.id, fails % 5, fails >= 5 ? Date.now() + 15 * 60_000 : null).run();
      }
      return fail('E-mail ou mot de passe incorrect.', 401);
    }
    await env.DB.prepare('UPDATE customers SET fails = 0, locked_until = NULL WHERE id = ?1').bind(c.id).run();
    return open(request, env, c.id);
  }
  if (route === 'POST /api/account/logout' || route === 'POST /api/account/delete') {
    const c = await customerFrom(request, env);
    if (c && route.endsWith('delete')) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM sessions WHERE customer_id = ?1').bind(c.id),
        env.DB.prepare('UPDATE orders SET customer_id = NULL WHERE customer_id = ?1').bind(c.id),
        env.DB.prepare('DELETE FROM subscribers WHERE email = ?1').bind(c.email),
        env.DB.prepare('DELETE FROM customers WHERE id = ?1').bind(c.id),
      ]);
    } else if (c) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(sha(tokenOf(request))).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(request, '', 0) });
  }
  return fail('Introuvable', 404);
}
