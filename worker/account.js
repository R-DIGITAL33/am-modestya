// Espace client : inscription et connexion par e-mail et mot de passe, et newsletter.
// Un compte ne voit que les commandes passées en étant connecté, ou rattachées avec leur numéro.
import { createHash, timingSafeEqual } from 'node:crypto';
import { later, mailOn, send } from './mail.js';
import { layout } from './emails.js';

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
  return env.DB.prepare('SELECT c.id, c.email, c.profile, c.favorites FROM sessions s JOIN customers c ON c.id = s.customer_id WHERE s.token_hash = ?1 AND s.expires_at > ?2')
    .bind(sha(token), Date.now()).first();
}

const FIELDS = { first: 30, last: 30, phone: 20, birth: 10, street: 80, postcode: 5, city: 40 };
const clean = (source) => {
  const out = {};
  for (const [key, max] of Object.entries(FIELDS)) {
    const v = typeof source?.[key] === 'string' ? source[key].trim().slice(0, max) : '';
    if (v) out[key] = v;
  }
  // Une date de naissance plausible, sinon rien.
  if (out.birth && !(/^\d{4}-\d{2}-\d{2}$/.test(out.birth) && out.birth > '1900' && Date.parse(out.birth) < Date.now())) delete out.birth;
  return out;
};
// Complète le profil avec les nouvelles saisies, sans remplacer l'existant.
export const completeProfile = (saved, typed) => ({ ...clean(typed), ...clean(JSON.parse(saved ?? '{}')) });

const subscribe = (env, email, on) =>
  env.DB.prepare(on ? 'INSERT OR IGNORE INTO subscribers (email) VALUES (?1)' : 'DELETE FROM subscribers WHERE email = ?1').bind(email).run();

// Redemande le mot de passe, avec blocage d'un quart d'heure après cinq erreurs.
async function checkPassword(env, c, password) {
  if (c?.locked_until > Date.now()) return fail('Trop d’essais. Réessayez dans un quart d’heure.', 429);
  const given = await derive(String(password ?? '').slice(0, 100), c?.salt ?? 'x');
  if (c && timingSafeEqual(Buffer.from(given), Buffer.from(c.password_hash))) {
    await env.DB.prepare('UPDATE customers SET fails = 0, locked_until = NULL WHERE id = ?1').bind(c.id).run();
    return null;
  }
  if (c) {
    const fails = c.fails + 1;
    await env.DB.prepare('UPDATE customers SET fails = ?2, locked_until = ?3 WHERE id = ?1').bind(c.id, fails % 5, fails >= 5 ? Date.now() + 15 * 60_000 : null).run();
  }
  return fail('E-mail ou mot de passe incorrect.', 401);
}
const strong = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 100;

async function open(request, env, id) {
  const token = random();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(Date.now()),
    env.DB.prepare('INSERT INTO sessions (token_hash, customer_id, expires_at) VALUES (?1, ?2, ?3)').bind(sha(token), id, Date.now() + DAYS * 86400_000),
  ]);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(request, token, DAYS * 86400) });
}

// Compte créé (ou rouvert) depuis le panier : les coordonnées du formulaire servent d'inscription.
export async function enrol(request, env, person, password) {
  const email = person.email.trim().toLowerCase();
  if (!strong(password)) return { error: 'Choisissez un mot de passe d’au moins 8 caractères.', status: 400 };
  const c = await env.DB.prepare('SELECT * FROM customers WHERE email = ?1').bind(email).first();
  let id = c?.id;
  if (c) {
    const refused = await checkPassword(env, c, password);
    if (refused) {
      const error = refused.status === 429 ? 'Trop d’essais sur ce compte. Réessayez dans un quart d’heure.' : 'Un compte existe déjà avec cet e-mail. Entrez son mot de passe, ou décochez « Créer mon compte ».';
      return { error, status: refused.status === 429 ? 429 : 400 };
    }
  } else {
    const salt = random();
    const row = await env.DB.prepare('INSERT OR IGNORE INTO customers (email, password_hash, salt) VALUES (?1, ?2, ?3) RETURNING id')
      .bind(email, await derive(password, salt), salt).first();
    if (!row) return { error: 'Réessayez.', status: 409 };
    id = row.id;
  }
  const session = await open(request, env, id);
  return { who: { id, email, profile: c?.profile ?? null }, cookie: session.headers.get('set-cookie') };
}

async function me(request, env) {
  const c = await customerFrom(request, env);
  if (!c) return json({ customer: null });
  const mine = "o.customer_id = ?1 AND o.status != 'cancelled' AND (o.status != 'reserved' OR o.paypal = 1)";
  const { results: orders } = await env.DB.prepare(
    `SELECT o.id, o.number, o.status, o.prepared_at, o.delivery, o.total_cents, o.tracking_number, o.postcode, o.relay_point, o.created_at, o.paypal, s.starts_at, s.ends_at
     FROM orders o LEFT JOIN slots s ON s.id = o.slot_id WHERE ${mine} ORDER BY o.id DESC LIMIT 50`
  ).bind(c.id).all();
  const { results: items } = await env.DB.prepare(
    `SELECT i.order_id, i.variant_id, i.quantity, i.gift_box, v.product, v.name, v.images FROM order_items i JOIN orders o ON o.id = i.order_id JOIN variants v ON v.id = i.variant_id WHERE ${mine}`
  ).bind(c.id).all();
  const newsletter = !!(await env.DB.prepare('SELECT 1 FROM subscribers WHERE email = ?1').bind(c.email).first());
  return json({ customer: { email: c.email, newsletter, profile: clean(JSON.parse(c.profile ?? '{}')), favorites: JSON.parse(c.favorites) }, paypal: env.PAYPAL_ME ?? null, orders: orders.map((o) => ({ ...o, items: items.filter((i) => i.order_id === o.id).map(({ images, ...i }) => ({ ...i, image: JSON.parse(images)[0] ?? null })) })) });
}

// Toujours la même réponse : personne ne peut savoir si une adresse a un compte.
async function forgot(env, email, origin) {
  const c = await env.DB.prepare('SELECT id FROM customers WHERE email = ?1').bind(email).first();
  if (!c) return;
  // Un lien toutes les cinq minutes au plus (il expire une heure après sa création).
  if (await env.DB.prepare('SELECT 1 FROM resets WHERE customer_id = ?1 AND expires_at > ?2').bind(c.id, Date.now() + 55 * 60_000).first()) return;
  const token = random();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM resets WHERE customer_id = ?1 OR expires_at < ?2').bind(c.id, Date.now()),
    env.DB.prepare('INSERT INTO resets (token_hash, customer_id, expires_at) VALUES (?1, ?2, ?3)').bind(sha(token), c.id, Date.now() + 3600_000),
  ]);
  await send(env, [layout({
    to: email, subject: 'Choisir un nouveau mot de passe', title: 'Mot de passe oublié',
    paragraphs: ['Ce lien permet de choisir un nouveau mot de passe. Il fonctionne une seule fois, pendant une heure.', 'Si vous n’avez rien demandé, ignorez ce message : votre mot de passe ne change pas.'],
    button: ['Choisir un mot de passe', `${origin}/compte#reset=${token}`],
  })]);
}

export async function account(request, env, ctx) {
  const route = `${request.method} ${new URL(request.url).pathname}`;
  if (route === 'GET /api/account') return me(request, env);
  const body = (await request.json().catch(() => null)) ?? {};
  const email = String(body.email ?? '').trim().toLowerCase();

  if (route === 'POST /api/newsletter') {
    if (!validEmail(email)) return fail('Vérifiez votre adresse e-mail.');
    await env.DB.prepare('INSERT OR IGNORE INTO subscribers (email) VALUES (?1)').bind(email).run();
    return json({ ok: true });
  }
  if (route === 'POST /api/alerts') {
    if (!validEmail(email)) return fail('Vérifiez votre adresse e-mail.');
    const id = String(body.id ?? '');
    const p = await env.DB.prepare('SELECT 1 FROM variants WHERE id = ?1 AND active = 1 AND deleted = 0 AND stock = 0').bind(id).first();
    if (!p) return fail('Cet article n’est pas épuisé.');
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM alerts WHERE email = ?1').bind(email).first();
    if (n >= 20) return fail('Vous suivez déjà beaucoup d’articles.', 429);
    await env.DB.prepare('INSERT OR IGNORE INTO alerts (variant_id, email) VALUES (?1, ?2)').bind(id, email).run();
    return json({ ok: true });
  }
  if (route === 'POST /api/account/forgot') {
    if (!mailOn(env)) return fail('L’envoi d’e-mails n’est pas encore activé. Écrivez-nous sur Instagram.', 503);
    if (!validEmail(email)) return fail('Vérifiez votre adresse e-mail.');
    await later(ctx, forgot(env, email, new URL(request.url).origin));
    return json({ ok: true });
  }
  if (route === 'POST /api/account/reset') {
    if (!strong(body.password)) return fail('Choisissez un mot de passe d’au moins 8 caractères.');
    const row = await env.DB.prepare('DELETE FROM resets WHERE token_hash = ?1 AND expires_at > ?2 RETURNING customer_id').bind(sha(String(body.token ?? '')), Date.now()).first();
    if (!row) return fail('Ce lien a expiré ou a déjà servi. Demandez-en un nouveau.');
    const salt = random();
    await env.DB.batch([
      env.DB.prepare('UPDATE customers SET password_hash = ?2, salt = ?3, fails = 0, locked_until = NULL WHERE id = ?1').bind(row.customer_id, await derive(body.password, salt), salt),
      env.DB.prepare('DELETE FROM sessions WHERE customer_id = ?1').bind(row.customer_id),
    ]);
    return open(request, env, row.customer_id);
  }
  if (route === 'POST /api/account/favorites') {
    const who = await customerFrom(request, env);
    if (!who) return fail('Reconnectez-vous.', 401);
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter((i) => typeof i === 'string' && i.length <= 40))].slice(0, 100) : [];
    await env.DB.prepare('UPDATE customers SET favorites = ?2 WHERE id = ?1').bind(who.id, JSON.stringify(ids)).run();
    return json({ ok: true });
  }
  if (route === 'POST /api/account/signup') {
    if (!validEmail(email)) return fail('Vérifiez votre adresse e-mail.');
    if (!strong(body.password)) return fail('Choisissez un mot de passe d’au moins 8 caractères.');
    const salt = random();
    const row = await env.DB.prepare('INSERT OR IGNORE INTO customers (email, password_hash, salt, profile) VALUES (?1, ?2, ?3, ?4) RETURNING id')
      .bind(email, await derive(body.password, salt), salt, JSON.stringify(clean(body))).first();
    if (!row) return fail('Un compte existe déjà avec cet e-mail. Connectez-vous.', 409);
    if (body.newsletter === true) await subscribe(env, email, true);
    return open(request, env, row.id);
  }
  if (route === 'POST /api/account/login') {
    const c = await env.DB.prepare('SELECT id, password_hash, salt, fails, locked_until FROM customers WHERE email = ?1').bind(email).first();
    const refused = await checkPassword(env, c ?? null, body.password);
    if (refused) return refused;
    return open(request, env, c.id);
  }
  // Ancienne commande passée sans compte : il faut son numéro et le même e-mail.
  if (route === 'POST /api/account/claim') {
    const who = await customerFrom(request, env);
    if (!who) return fail('Reconnectez-vous.', 401);
    const number = String(body.number ?? '').trim().toUpperCase();
    const row = await env.DB.prepare('UPDATE orders SET customer_id = ?1 WHERE number = ?2 AND lower(email) = ?3 AND customer_id IS NULL RETURNING id')
      .bind(who.id, number, who.email).first();
    return row ? json({ ok: true }) : fail('Aucune commande à ajouter avec ce numéro et votre e-mail.');
  }
  if (['POST /api/account/profile', 'POST /api/account/email', 'POST /api/account/password'].includes(route)) {
    const who = await customerFrom(request, env);
    if (!who) return fail('Reconnectez-vous.', 401);
    const c = await env.DB.prepare('SELECT * FROM customers WHERE id = ?1').bind(who.id).first();
    if (route.endsWith('profile')) {
      await env.DB.prepare('UPDATE customers SET profile = ?2 WHERE id = ?1').bind(c.id, JSON.stringify(clean(body))).run();
      await subscribe(env, c.email, body.newsletter === true);
      return json({ ok: true });
    }
    const next = route.endsWith('password') ? body.next : null;
    if (route.endsWith('email') && !validEmail(email)) return fail('Vérifiez votre adresse e-mail.');
    if (route.endsWith('password') && !strong(next)) return fail('Choisissez un mot de passe d’au moins 8 caractères.');
    const refused = await checkPassword(env, c, body.password);
    // 400 : la session reste valable, seul le mot de passe saisi est faux.
    if (refused) return refused.status === 401 ? fail('Mot de passe actuel incorrect.') : refused;
    if (route.endsWith('email')) {
      const taken = await env.DB.prepare('SELECT 1 FROM customers WHERE email = ?1 AND id != ?2').bind(email, c.id).first();
      if (taken) return fail('Un compte existe déjà avec cet e-mail.', 409);
      await env.DB.prepare('DELETE FROM resets WHERE customer_id = ?1').bind(c.id).run();
      const news = await env.DB.prepare('SELECT 1 FROM subscribers WHERE email = ?1').bind(c.email).first();
      await env.DB.prepare('UPDATE customers SET email = ?2 WHERE id = ?1').bind(c.id, email).run();
      if (news) {
        await subscribe(env, c.email, false);
        await subscribe(env, email, true);
      }
      return json({ ok: true });
    }
    const salt = random();
    await env.DB.prepare('UPDATE customers SET password_hash = ?2, salt = ?3 WHERE id = ?1').bind(c.id, await derive(next, salt), salt).run();
    await env.DB.prepare('DELETE FROM resets WHERE customer_id = ?1').bind(c.id).run();
    // Les autres appareils sont déconnectés.
    await env.DB.prepare('DELETE FROM sessions WHERE customer_id = ?1').bind(c.id).run();
    return open(request, env, c.id);
  }
  if (route === 'POST /api/account/logout' || route === 'POST /api/account/delete') {
    const c = await customerFrom(request, env);
    if (c && route.endsWith('delete')) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM sessions WHERE customer_id = ?1').bind(c.id),
        env.DB.prepare('UPDATE orders SET customer_id = NULL WHERE customer_id = ?1').bind(c.id),
        env.DB.prepare('DELETE FROM subscribers WHERE email = ?1').bind(c.email),
        env.DB.prepare('DELETE FROM alerts WHERE email = ?1').bind(c.email),
        env.DB.prepare('DELETE FROM resets WHERE customer_id = ?1').bind(c.id),
        env.DB.prepare('DELETE FROM customers WHERE id = ?1').bind(c.id),
      ]);
    } else if (c) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(sha(tokenOf(request))).run();
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(request, '', 0) });
  }
  return fail('Introuvable', 404);
}
