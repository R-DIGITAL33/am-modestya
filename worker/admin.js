// Appli admin, protégée par le secret ADMIN_PASSWORD.
import { createHash, timingSafeEqual } from 'node:crypto';
import { slotDays } from '../src/cart.js';
import { labelsOn, makeLabel } from './mondialrelay.js';
import { isPushEndpoint, notifySale, publicKey } from './push.js';
import { liveCount } from './events.js';
import { NOT_OVER, TAKEN, parisNow } from './slots.js';
import { release } from './checkout.js';
import { check } from './check.js';
import { later } from './mail.js';
import { orderMail, restockMails } from './emails.js';

const SOLD = "('paid', 'shipped', 'completed')"; // les espèces comptent une fois encaissées
const bad = (error, status = 400) => Response.json({ error }, { status });
const whole = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;

async function stats(env) {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  const sales = (where, ...args) =>
    env.DB.prepare(
      `SELECT COUNT(*) AS orders, COALESCE(SUM(total_cents - shipping_cents), 0) AS cents, COUNT(DISTINCT lower(email)) AS clients
       FROM orders WHERE status IN ${SOLD} ${where}`
    ).bind(...args).first();
  const { results: events } = await env.DB.prepare('SELECT type, SUM(count) AS n FROM events WHERE day >= ?1 GROUP BY type').bind(since).all();
  const { results: best } = await env.DB.prepare(
    `SELECT v.product, v.name, SUM(i.quantity) AS n FROM order_items i JOIN orders o ON o.id = i.order_id JOIN variants v ON v.id = i.variant_id
     WHERE o.status IN ${SOLD} GROUP BY v.id ORDER BY n DESC`
  ).all();
  const month = await sales('AND created_at >= ?1', since);
  const n = (type) => events.find((e) => e.type === type)?.n ?? 0;
  return { total: await sales(''), month, rebours: n('rebours'), funnel: { visit: n('visit'), cart: n('cart'), checkout: n('checkout'), paid: month.orders }, best };
}

// Une fiche par e-mail : acheteuses, comptes créés et inscrites à la newsletter.
async function clients(env) {
  const { results } = await env.DB.prepare(
    `WITH bought AS (SELECT lower(email) AS email, MAX(id) AS last, COUNT(*) AS orders, SUM(total_cents) AS cents
                     FROM orders WHERE status NOT IN ('reserved', 'cancelled') AND email != '' GROUP BY lower(email)),
          everyone AS (SELECT email FROM bought UNION SELECT email FROM customers UNION SELECT email FROM subscribers)
     SELECT e.email, o.customer_name AS name, o.phone, o.street, o.postcode, o.city, o.relay_point, o.created_at AS last_order,
            IFNULL(b.orders, 0) AS orders, IFNULL(b.cents, 0) AS cents,
            c.id IS NOT NULL AS account, s.email IS NOT NULL AS newsletter, c.profile
     FROM everyone e LEFT JOIN bought b ON b.email = e.email LEFT JOIN orders o ON o.id = b.last
     LEFT JOIN customers c ON c.email = e.email LEFT JOIN subscribers s ON s.email = e.email
     ORDER BY b.last DESC, e.email LIMIT 1000`
  ).all();
  return results.map(({ profile, ...c }) => {
    const p = JSON.parse(profile ?? '{}');
    return { ...c, name: c.name ?? ([p.first, p.last].filter(Boolean).join(' ') || null), phone: c.phone ?? p.phone ?? null, birth: p.birth ?? null };
  });
}

const digest = (v) => createHash('sha256').update(v).digest();

// Photos reçues de l'appli, déjà réduites : JPEG seulement, 4 au plus.
function readPhotos(list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > 4) return null;
  const photos = list.map((p) => (typeof p === 'string' && p.length <= 900_000 ? p.match(/^data:image\/jpeg;base64,(\/9j\/[A-Za-z0-9+/]+={0,2})$/)?.[1] : null));
  return photos.every(Boolean) ? photos.map((data) => ({ id: crypto.randomUUID(), data })) : null;
}
const savePhotos = (env, photos) => photos.map((p) => env.DB.prepare('INSERT INTO images (id, data) VALUES (?1, ?2)').bind(p.id, p.data));
const dropPhotos = (env, json) => JSON.parse(json).map((id) => env.DB.prepare('DELETE FROM images WHERE id = ?1').bind(id));
function readText(body) {
  const name = String(body.name ?? '').trim().replace(/\s+/g, ' ');
  const description = String(body.description ?? '').trim().slice(0, 1500);
  return name.length >= 2 && name.length <= 60 ? { name, description } : null;
}

export async function admin(request, env, ctx) {
  const given = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  if (!env.ADMIN_PASSWORD) return Response.json({ error: 'Ajoutez le secret ADMIN_PASSWORD dans Cloudflare.' }, { status: 503 });
  if (!timingSafeEqual(digest(given), digest(env.ADMIN_PASSWORD))) return Response.json({ error: 'Mot de passe incorrect.' }, { status: 401 });

  const { origin, pathname } = new URL(request.url);
  const route = `${request.method} ${pathname}`;
  if (route === 'GET /api/admin/orders') {
    // Les commandes PayPal en attente sont visibles ; les paiements par carte non terminés ne le sont pas.
    const filter = "o.status != 'cancelled' AND (o.status != 'reserved' OR o.paypal = 1)";
    const { results: orders } = await env.DB.prepare(`SELECT o.*, s.starts_at, s.ends_at FROM orders o LEFT JOIN slots s ON s.id = o.slot_id WHERE ${filter} ORDER BY o.id DESC LIMIT 300`).all();
    const { results: items } = await env.DB.prepare(
      `SELECT i.order_id, i.quantity, i.gift_box, v.product, v.name FROM order_items i JOIN variants v ON v.id = i.variant_id
       WHERE i.order_id IN (SELECT o.id FROM orders o WHERE ${filter} ORDER BY o.id DESC LIMIT 300)`
    ).all();
    return Response.json({ live: await liveCount(env), labels: labelsOn(env), orders: orders.map((o) => ({ ...o, items: items.filter((i) => i.order_id === o.id) })) });
  }

  if (route === 'GET /api/admin/clients') return Response.json(await clients(env));
  if (route === 'GET /api/admin/check') return Response.json(await check(env));
  if (route === 'GET /api/admin/promos') {
    const { results } = await env.DB.prepare(
      `SELECT code, percent, once, (SELECT COUNT(*) FROM orders o WHERE o.promo = promos.code AND o.status IN ${SOLD}) AS uses FROM promos ORDER BY created_at DESC, code`
    ).all();
    return Response.json(results);
  }
  if (route === 'GET /api/admin/stats') return Response.json(await stats(env));
  if (route === 'GET /api/admin/products') {
    const { results } = await env.DB.prepare(
      'SELECT id, product, name, price_cents, stock, weight_grams, active, description, images FROM variants WHERE deleted = 0 ORDER BY rowid'
    ).all();
    const { results: alerts } = await env.DB.prepare('SELECT variant_id, email FROM alerts ORDER BY created_at').all();
    return Response.json(results.map((p) => ({ ...p, images: JSON.parse(p.images), waiting: alerts.filter((a) => a.variant_id === p.id).map((a) => a.email) })));
  }
  if (route === 'GET /api/admin/slots') {
    const { results } = await env.DB.prepare(`SELECT id, starts_at, ends_at, capacity, ${TAKEN} AS taken FROM slots WHERE open = 1 AND ${NOT_OVER} > ?1 ORDER BY starts_at`)
      .bind(parisNow()).all();
    return Response.json(results);
  }
  if (route === 'GET /api/admin/push-key') return Response.json({ key: await publicKey(env) });

  const body = (await request.json().catch(() => null)) ?? {};
  if (route === 'POST /api/admin/product') {
    const { id, stock, was, price_cents, weight_grams, active } = body;
    if (typeof id !== 'string' || !whole(stock, 10000) || !whole(was, 10000) || !whole(price_cents, 1000000) || price_cents < 50 || !whole(weight_grams, 30000)) {
      return bad('Vérifiez les nombres saisis.');
    }
    // Le stock n'est écrit que s'il n'a pas bougé depuis l'affichage (une vente a pu passer).
    const row = await env.DB.prepare('UPDATE variants SET stock = ?2, price_cents = ?3, weight_grams = ?4, active = ?5 WHERE id = ?1 AND stock = ?6 RETURNING id')
      .bind(id, stock, price_cents, weight_grams, active ? 1 : 0, was)
      .first();
    if (!row) return bad('Le stock a changé entre-temps. Vérifiez-le puis enregistrez à nouveau.', 409);
    await later(ctx, restockMails(env, origin));
    return Response.json({ ok: true });
  }
  if (route === 'POST /api/admin/product-new') {
    const text = readText(body);
    const photos = readPhotos(body.photos);
    const { stock, price_cents, weight_grams } = body;
    if (!text) return bad('Donnez un nom de 2 à 60 caractères.');
    if (!whole(stock, 10000) || !whole(price_cents, 1000000) || price_cents < 50 || !whole(weight_grams, 30000) || weight_grams < 1) return bad('Vérifiez le prix, le stock et le poids.');
    if (!photos) return bad('Ajoutez de 1 à 4 photos.');
    await env.DB.batch([
      ...savePhotos(env, photos),
      env.DB.prepare("INSERT INTO variants (id, product, name, price_cents, stock, weight_grams, description, images) VALUES (?1, 'autre', ?2, ?3, ?4, ?5, ?6, ?7)")
        .bind(`p-${crypto.randomUUID().slice(0, 8)}`, text.name, price_cents, stock, weight_grams, text.description, JSON.stringify(photos.map((p) => p.id))),
    ]);
    return Response.json({ ok: true });
  }
  if (route === 'POST /api/admin/product-details' || route === 'POST /api/admin/product-delete') {
    const p = await env.DB.prepare("SELECT id, images FROM variants WHERE id = ?1 AND product = 'autre' AND deleted = 0").bind(String(body.id ?? '')).first();
    if (!p) return bad('Produit introuvable.', 404);
    if (route.endsWith('delete')) {
      const sold = await env.DB.prepare('SELECT 1 FROM order_items WHERE variant_id = ?1 LIMIT 1').bind(p.id).first();
      // Un produit déjà commandé reste dans la base pour l'historique, mais disparaît partout ailleurs.
      await env.DB.batch([
        env.DB.prepare('DELETE FROM alerts WHERE variant_id = ?1').bind(p.id),
        ...(sold
          ? [env.DB.prepare('UPDATE variants SET deleted = 1, active = 0 WHERE id = ?1').bind(p.id)]
          : [env.DB.prepare('DELETE FROM variants WHERE id = ?1').bind(p.id), ...dropPhotos(env, p.images)]),
      ]);
      return Response.json({ ok: true });
    }
    const text = readText(body);
    if (!text) return bad('Donnez un nom de 2 à 60 caractères.');
    const photos = body.photos ? readPhotos(body.photos) : null;
    if (body.photos && !photos) return bad('Ajoutez de 1 à 4 photos.');
    await env.DB.batch([
      env.DB.prepare('UPDATE variants SET name = ?2, description = ?3 WHERE id = ?1').bind(p.id, text.name, text.description),
      ...(photos
        ? [...dropPhotos(env, p.images), ...savePhotos(env, photos), env.DB.prepare('UPDATE variants SET images = ?2 WHERE id = ?1').bind(p.id, JSON.stringify(photos.map((x) => x.id)))]
        : []),
    ]);
    return Response.json({ ok: true });
  }
  // Un créneau, ou le même horaire répété certains jours jusqu'à « until ».
  if (route === 'POST /api/admin/slot') {
    const { starts_at, ends_at, capacity, until, days } = body;
    if (!/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(starts_at) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(ends_at)) return bad('Indiquez la date, l’heure de début et l’heure de fin.');
    const [date, from] = starts_at.split('T');
    if (ends_at <= from) return bad('L’heure de fin doit être après l’heure de début.');
    if (!whole(capacity, 100) || capacity < 1) return bad('Indiquez entre 1 et 100 places.');
    let dates = [date];
    if (until !== undefined) {
      const span = (Date.parse(`${until}T00:00Z`) - Date.parse(`${date}T00:00Z`)) / 86400_000;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || !(span >= 0)) return bad('La date de fin doit être après la date de début.');
      if (span > 92) return bad('Trois mois au maximum à la fois.');
      dates = slotDays(date, until, Array.isArray(days) ? days : []);
      if (!dates.length) return bad('Aucun des jours cochés ne tombe entre ces deux dates.');
    }
    const now = parisNow();
    const coming = dates.filter((d) => `${d}T${ends_at}` > now);
    if (!coming.length) return bad('Ce créneau est déjà terminé : choisissez une date à venir.');
    // Un créneau identique déjà ouvert n'est pas créé deux fois.
    const { results } = await env.DB.prepare('SELECT starts_at, ends_at FROM slots WHERE open = 1').all();
    const known = new Set(results.map((s) => `${s.starts_at} ${s.ends_at}`));
    const fresh = coming.filter((d) => !known.has(`${d}T${from} ${ends_at}`));
    if (!fresh.length) return bad('Ces créneaux existent déjà.', 409);
    await env.DB.batch(fresh.map((d) => env.DB.prepare('INSERT INTO slots (starts_at, ends_at, capacity) VALUES (?1, ?2, ?3)').bind(`${d}T${from}`, ends_at, capacity)));
    return Response.json({ ok: true, added: fresh.length });
  }
  if (route === 'POST /api/admin/slots-close-all') {
    await env.DB.prepare('UPDATE slots SET open = 0 WHERE open = 1').run();
    return Response.json({ ok: true });
  }
  if (route === 'POST /api/admin/slot-close') {
    await env.DB.prepare('UPDATE slots SET open = 0 WHERE id = ?1').bind(Number(body.id)).run();
    return Response.json({ ok: true });
  }
  if (route === 'POST /api/admin/subscribe') {
    if (typeof body.endpoint !== 'string' || !isPushEndpoint(body.endpoint)) return bad('Appareil non reconnu.');
    const { p256dh, auth } = body.keys ?? {};
    if (typeof p256dh !== 'string' || typeof auth !== 'string') return bad('Appareil non reconnu.');
    await env.DB.prepare('INSERT INTO push_subscriptions (endpoint, p256dh, auth) VALUES (?1, ?2, ?3) ON CONFLICT (endpoint) DO UPDATE SET p256dh = ?2, auth = ?3')
      .bind(body.endpoint, p256dh, auth)
      .run();
    return Response.json({ ok: true });
  }
  if (route === 'POST /api/admin/test-push') return Response.json({ sent: await notifySale(env, { title: '1 tapis vendu · 34,99 €', body: 'Exemple : 1 × Tapis rose' }) });

  if (route === 'POST /api/admin/promo') {
    const code = String(body.code ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,20}$/.test(code)) return bad('Un code fait 3 à 20 lettres ou chiffres, sans espace.');
    if (!whole(body.percent, 90) || body.percent < 1) return bad('La réduction va de 1 à 90 %.');
    const row = await env.DB.prepare('INSERT OR IGNORE INTO promos (code, percent, once) VALUES (?1, ?2, ?3) RETURNING code')
      .bind(code, body.percent, body.once === false ? 0 : 1).first();
    return row ? Response.json({ ok: true }) : bad('Ce code existe déjà. Supprimez-le pour le recréer.', 409);
  }
  if (route === 'POST /api/admin/promo-delete') {
    await env.DB.prepare('DELETE FROM promos WHERE code = ?1').bind(String(body.code ?? '')).run();
    return Response.json({ ok: true });
  }
  if (route === 'POST /api/admin/client-delete') {
    const email = String(body.email ?? '').toLowerCase();
    if (!email || !['newsletter', 'account'].includes(body.what)) return bad('Demande invalide.');
    const drop = env.DB.prepare('DELETE FROM subscribers WHERE email = ?1').bind(email);
    if (body.what === 'newsletter') await drop.run();
    else {
      const mine = 'SELECT id FROM customers WHERE email = ?1';
      await env.DB.batch([
        env.DB.prepare(`DELETE FROM sessions WHERE customer_id IN (${mine})`).bind(email),
        env.DB.prepare(`UPDATE orders SET customer_id = NULL WHERE customer_id IN (${mine})`).bind(email),
        env.DB.prepare(`DELETE FROM resets WHERE customer_id IN (${mine})`).bind(email),
        env.DB.prepare('DELETE FROM alerts WHERE email = ?1').bind(email),
        drop,
        env.DB.prepare('DELETE FROM customers WHERE email = ?1').bind(email),
      ]);
    }
    return Response.json({ ok: true });
  }

  // Avant l'ouverture : efface les commandes d'essai et remet les statistiques à zéro.
  if (route === 'POST /api/admin/reset') {
    if (body.confirm !== 'zero') return bad('Demande invalide.');
    const mine = "FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.status != 'cancelled'";
    await env.DB.batch([
      ...(body.restock === true
        ? [env.DB.prepare(`UPDATE variants SET stock = stock + (SELECT SUM(i.quantity) ${mine} AND i.variant_id = variants.id) WHERE id IN (SELECT i.variant_id ${mine})`)]
        : []),
      env.DB.prepare('DELETE FROM order_items'),
      env.DB.prepare('DELETE FROM orders'),
      env.DB.prepare('DELETE FROM events'),
    ]);
    return Response.json({ ok: true });
  }

  const { number } = body;
  if (typeof number !== 'string') return bad('Demande invalide.');
  if (route === 'POST /api/admin/label') await makeLabel(env, number);
  else if (route === 'POST /api/admin/paypal-paid') {
    const paid = await env.DB.prepare("UPDATE orders SET status = 'paid' WHERE number = ?1 AND paypal = 1 AND status = 'reserved' RETURNING id").bind(number).first();
    await makeLabel(env, number);
    if (paid) await later(ctx, orderMail(env, number, 'paid', origin));
  } else if (route === 'POST /api/admin/delete') {
    const mine = 'FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.number = ?1';
    await env.DB.batch([
      // Une commande déjà annulée a déjà rendu son stock.
      ...(body.restock === true
        ? [env.DB.prepare(`UPDATE variants SET stock = stock + (SELECT SUM(i.quantity) ${mine} AND o.status != 'cancelled' AND i.variant_id = variants.id)
             WHERE id IN (SELECT i.variant_id ${mine} AND o.status != 'cancelled')`).bind(number)]
        : []),
      env.DB.prepare('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE number = ?1)').bind(number),
      env.DB.prepare('DELETE FROM orders WHERE number = ?1').bind(number),
    ]);
    await later(ctx, restockMails(env, origin));
  }
  else if (route === 'POST /api/admin/prepared') {
    await env.DB.prepare("UPDATE orders SET prepared_at = ?2 WHERE number = ?1 AND status IN ('paid', 'to_collect')")
      .bind(number, body.done === false ? null : new Date().toISOString()).run();
  } else if (route === 'POST /api/admin/shipped') {
    // Le numéro de suivi saisi à la main sert quand le bordereau a été fait hors du site.
    const tracking = String(body.tracking ?? '').replace(/[^0-9A-Za-z]/g, '').slice(0, 30) || null;
    const sent = await env.DB.prepare("UPDATE orders SET status = 'shipped', tracking_number = COALESCE(tracking_number, ?2) WHERE number = ?1 AND status = 'paid' AND delivery != 'pickup' RETURNING id")
      .bind(number, tracking).first();
    if (sent) await later(ctx, orderMail(env, number, 'shipped', origin));
  } else if (route === 'POST /api/admin/delivered') {
    await env.DB.prepare("UPDATE orders SET status = 'completed' WHERE number = ?1 AND status = 'shipped'").bind(number).run();
  } else if (route === 'POST /api/admin/confirm') {
    const confirmed = await env.DB.prepare("UPDATE orders SET slot_status = 'confirmed' WHERE number = ?1 AND slot_id IS NOT NULL AND slot_status = 'pending' AND status IN ('paid', 'to_collect') RETURNING id").bind(number).first();
    if (confirmed) await later(ctx, orderMail(env, number, 'slot', origin));
  } else if (route === 'POST /api/admin/collected') {
    await env.DB.prepare("UPDATE orders SET status = 'completed' WHERE number = ?1 AND delivery = 'pickup' AND status IN ('paid', 'to_collect')").bind(number).run();
  } else if (route === 'POST /api/admin/cancel') {
    const waiting = await env.DB.prepare('SELECT paypal, status FROM orders WHERE number = ?1').bind(number).first();
    // Réservation en espèces ou PayPal jamais reçu : jamais une commande déjà payée.
    await release(env, number, waiting?.paypal && waiting.status === 'reserved' ? 'reserved' : 'to_collect');
    await later(ctx, restockMails(env, origin));
  } else return bad('Introuvable', 404);
  return Response.json({ ok: true });
}
