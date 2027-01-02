// Paiement par Stripe Checkout (carte et Apple Pay).
// Le stock est réservé avant le paiement, puis rendu si la cliente ne paie pas.
import { GIFT_CENTS, GIFT_GRAMS, cartGrams, freeTote, parseGrid, productName, promoPrice, shippingFor } from '../src/cart.js';
import { completeProfile, customerFrom, enrol } from './account.js';
import { makeLabel, relaySearchOn, phone } from './mondialrelay.js';
import { notifySale, saleMessage } from './push.js';
import { count } from './events.js';
import { NOT_OVER, TAKEN, openSlots, parisNow } from './slots.js';
import { later } from './mail.js';
import { orderMail, restockMails } from './emails.js';

const json = (body, status = 200) => Response.json(body, { status });
const fail = (error, status = 400) => json({ error }, status);

export const shippingGrid = (env) => parseGrid(env.SHIPPING_GRID);
export const homeGrid = (env) => parseGrid(env.HOME_GRID);
export const paymentsOn = (env) => Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);

// Version d'API figée : Stripe ne peut plus changer les paramètres sous nos pieds.
const STRIPE_VERSION = '2026-09-30.endive';

export async function stripe(env, path, params) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY.trim()}`, 'Stripe-Version': STRIPE_VERSION, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message ?? `Stripe ${r.status}`);
  return data;
}

// La raison donnée par Stripe, sans aucune clé.
export const stripeReason = (e) => String(e.message).replace(/\b(sk|rk|pk|whsec)_[A-Za-z0-9_*]+/g, '[clé]').slice(0, 250);

// Regroupe les lignes identiques et refuse tout ce qui n'a pas la forme attendue.
function readItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) return null;
  const lines = new Map();
  for (const l of items) {
    if (typeof l?.id !== 'string' || !Number.isInteger(l.qty) || l.qty < 1 || l.qty > 20) return null;
    const key = `${l.id}|${Boolean(l.gift)}`;
    lines.set(key, { id: l.id, gift: Boolean(l.gift), qty: (lines.get(key)?.qty ?? 0) + l.qty });
  }
  return [...lines.values()];
}

// Coordonnées saisies dans le panier. L'adresse n'est demandée que pour un envoi.
function readCustomer(c, delivery) {
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const first = text(c?.first, 30);
  const last = text(c?.last, 30);
  const email = text(c?.email, 100);
  const tel = phone(c?.phone);
  if (!first || !last) return { error: 'Indiquez votre prénom et votre nom.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Vérifiez votre adresse e-mail.' };
  if (!tel) return { error: 'Vérifiez votre numéro de téléphone.' };
  const person = { name: `${first} ${last}`, email, phone: tel, street: null, postcode: null, city: null };
  if (delivery === 'pickup') return person;
  const street = text(c.street, 80);
  const postcode = text(c.postcode, 5);
  const city = text(c.city, 40);
  if (!street || !city) return { error: 'Indiquez votre adresse complète.' };
  if (!/^(?!9[78])\d{5}$/.test(postcode)) return { error: 'Envoi en France métropolitaine uniquement : vérifiez le code postal.' };
  return { ...person, street, postcode, city };
}

export async function checkout(request, env, ctx) {
  const body = await request.json().catch(() => null);
  const items = readItems(body?.items);
  const delivery = body?.delivery;
  if (!items || !['relay', 'home', 'pickup'].includes(delivery)) return fail('Panier invalide.');
  // Les espèces ne sont possibles qu'au retrait, sur un créneau.
  const cash = body.payment === 'cash' && delivery === 'pickup';
  // PayPal : la commande attend que la boutique constate l'argent sur son compte.
  const paypal = body.payment === 'paypal';
  if (paypal && !env.PAYPAL_ME) return fail('PayPal n’est pas disponible pour le moment.', 503);
  if (!cash && !paypal && !paymentsOn(env)) return fail('Le paiement en ligne ouvre bientôt.', 503);
  // Paiement express : nom, e-mail, téléphone et adresse viennent d'Apple Pay ou Google Pay, chez Stripe.
  const express = body.express === true && !cash && !paypal;
  const customer = express
    ? { name: null, email: '', phone: null, street: null, postcode: null, city: null }
    : readCustomer(body.customer, delivery);
  if (customer.error) return fail(customer.error);
  // Avec la recherche Mondial Relay, la cliente choisit son point relais avant de payer.
  let relay = null;
  if (delivery === 'relay' && relaySearchOn(env)) {
    const { id, name, address, text } = body.relay ?? {};
    // Si la recherche est en panne, le point relais tapé à la main évite de bloquer la vente.
    if (typeof text === 'string' && text.trim().length >= 5) relay = { id: null, label: text.trim().slice(0, 180) };
    else if (/^\d{4,8}$/.test(id)) relay = { id, label: `${String(name).slice(0, 60)}, ${String(address).slice(0, 120)}` };
    else return fail('Choisissez un point relais.');
  }
  let slot = null;
  if (delivery === 'pickup') {
    const open = await openSlots(env);
    if (open.length || cash) {
      slot = open.find((s) => s.id === body.slot)?.id ?? null;
      if (!slot) return fail('Choisissez un créneau de retrait.');
    }
  }
  if (cash) {
    // Sans paiement d'avance, on limite ce qu'une même personne peut bloquer.
    if (items.reduce((n, l) => n + l.qty, 0) > 5) return fail('En espèces, 5 articles maximum par commande.');
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE status = 'to_collect' AND (phone = ?1 OR lower(email) = lower(?2))")
      .bind(customer.phone, customer.email).first();
    if (n >= 2) return fail('Vous avez déjà deux réservations à retirer. Payez par carte ou retirez-les d’abord.', 429);
  }
  if (paypal) {
    // Même limite pour PayPal : le stock est bloqué avant que l'argent arrive.
    if (items.reduce((n, l) => n + l.qty, 0) > 10) return fail('Avec PayPal, 10 articles maximum par commande.');
    const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE paypal = 1 AND status = 'reserved' AND (phone = ?1 OR lower(email) = lower(?2))")
      .bind(customer.phone, customer.email).first();
    if (n >= 2) return fail('Vous avez déjà deux commandes PayPal en attente de paiement. Réglez-les d’abord.', 429);
  }
  const promo = String(body.promo ?? '').trim().toUpperCase() || null;
  let percent = 0;
  if (promo) {
    const code = await env.DB.prepare('SELECT percent, once FROM promos WHERE code = ?1').bind(promo).first();
    if (!code) return fail('Ce code promo n’existe pas.');
    if (express) return fail('Avec un code promo, remplissez vos coordonnées puis appuyez sur « Payer ».');
    percent = code.percent;
    const used = code.once && (await env.DB.prepare("SELECT 1 FROM orders WHERE lower(email) = lower(?1) AND promo = ?2 AND status != 'cancelled' AND (status != 'reserved' OR paypal = 1)")
      .bind(customer.email, promo).first());
    if (used) return fail('Ce code a déjà été utilisé avec cet e-mail.');
  }
  const { results } = await env.DB.prepare('SELECT id, product, name, price_cents, weight_grams, stock FROM variants WHERE active = 1 AND deleted = 0').all();
  const lines = [];
  for (const item of items) {
    const p = results.find((x) => x.id === item.id);
    if (!p) return fail('Un article du panier n’est plus en vente.');
    const gift = item.gift && p.product === 'tapis';
    lines.push({
      ...item,
      gift,
      unit: p.price_cents + (gift ? GIFT_CENTS : 0),
      weight_grams: p.weight_grams,
      name: `${productName(p)}${gift ? ' avec boîte cadeau' : ''}`,
    });
  }

  // Le tote offert se calcule sur le prix des articles, avant le code promo.
  const offered = freeTote(lines, results);
  let discount = 0;
  for (const l of lines) {
    const unit = promoPrice(l.unit, percent);
    discount += (l.unit - unit) * l.qty;
    l.unit = unit;
    if (promo) l.name += ` (code ${promo})`;
  }
  if (offered) lines.push({ id: offered.id, gift: false, free: true, qty: 1, unit: 0, weight_grams: offered.weight_grams, name: `Tote bag ${offered.name} offert` });

  // Les frais d'envoi suivent le poids du colis, selon la grille Mondial Relay.
  const grams = cartGrams(lines, results) + (delivery === 'pickup' ? 0 : Number(env.PACKAGING_GRAMS ?? 0));
  const shipping = delivery === 'pickup' ? 0 : shippingFor(grams, delivery === 'home' ? homeGrid(env) : shippingGrid(env));
  if (shipping === null) {
    return fail('Cet envoi n’est pas disponible pour ce panier. Le retrait à Bordeaux reste possible.', 503);
  }

  let who = await customerFrom(request, env);
  let setCookie;
  if (!who && !express && body.password) {
    const made = await enrol(request, env, customer, body.password);
    if (made.error) return fail(made.error, made.status);
    who = made.who;
    setCookie = made.cookie;
  }
  const done = (data) => Response.json(data, { headers: setCookie ? { 'Set-Cookie': setCookie } : {} });

  const number = `AM-${crypto.randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`;
  const total = lines.reduce((sum, l) => sum + l.qty * l.unit, shipping);
  const expires = Math.floor(Date.now() / 1000) + 31 * 60; // Stripe impose 30 minutes au minimum

  // Tout ou rien : la contrainte stock >= 0 annule la réservation si un article manque.
  try {
    await env.DB.batch([
      ...lines.map((l) => env.DB.prepare('UPDATE variants SET stock = stock - ?1 WHERE id = ?2').bind(l.qty, l.id)),
      // Si le créneau s'est rempli entre-temps, le numéro vaut NULL et toute la réservation est annulée.
      env.DB.prepare(
        `INSERT INTO orders (number, email, delivery, payment, status, total_cents, shipping_cents, weight_grams, expires_at, relay_id, relay_point, customer_name, phone, street, postcode, city, slot_id, slot_status)
         VALUES (CASE WHEN ?15 IS NULL OR EXISTS (SELECT 1 FROM slots WHERE id = ?15 AND open = 1 AND ${NOT_OVER} > ?17 AND capacity > ${TAKEN}) THEN ?1 END,
                 ?9, ?2, ?16, ?18, ?3, ?4, ?5, ?6, ?7, ?8, ?10, ?11, ?12, ?13, ?14, ?15, CASE WHEN ?15 IS NOT NULL THEN 'pending' END)`
      ).bind(
        number, delivery, total, shipping, grams, cash || paypal ? null : new Date(expires * 1000).toISOString(), relay?.id ?? null, relay?.label ?? null,
        customer.email, customer.name, customer.phone, customer.street, customer.postcode, customer.city,
        slot, cash ? 'cash' : 'card', parisNow(), cash ? 'to_collect' : 'reserved'
      ),
      ...lines.map((l) =>
        env.DB.prepare(
          'INSERT INTO order_items (order_id, variant_id, quantity, unit_cents, gift_box) SELECT id, ?2, ?3, ?4, ?5 FROM orders WHERE number = ?1'
        ).bind(number, l.id, l.qty, l.unit, l.free ? 2 : l.gift ? 1 : 0)
      ),
    ]);
  } catch (e) {
    if (String(e.message).includes('NOT NULL')) return fail('Ce créneau vient d’être complété. Choisissez-en un autre.', 409);
    if (String(e.message).includes('CHECK')) return fail('Le stock vient de changer. Vérifiez votre panier.', 409);
    throw e;
  }

  if (paypal) await env.DB.prepare('UPDATE orders SET paypal = 1 WHERE number = ?1').bind(number).run();
  if (who || promo) {
    await env.DB.prepare('UPDATE orders SET customer_id = ?2, promo = ?3, discount_cents = ?4 WHERE number = ?1').bind(number, who?.id ?? null, promo, discount).run();
  }
  if (who && !express) {
    // Les coordonnées saisies complètent le profil, sans écraser ce que la cliente y a mis.
    await env.DB.prepare('UPDATE customers SET profile = ?2 WHERE id = ?1').bind(who.id, JSON.stringify(completeProfile(who.profile, body.customer))).run();
  }

  const origin = new URL(request.url).origin;
  if (cash || paypal) {
    await count(env, 'checkout');
    const { id } = await env.DB.prepare('SELECT id FROM orders WHERE number = ?1').bind(number).first();
    await later(ctx, saleMessage(env, id).then((m) => notifySale(env, m)));
    await later(ctx, orderMail(env, number, 'new', origin));
    return done({ url: `${origin}/merci?commande=${number}&${paypal ? `paypal=${total}` : 'especes=1'}` });
  }

  const params = {
    mode: 'payment',
    locale: 'fr',
    // Carte, dont Apple Pay et Google Pay. PayPal a son propre bouton, sans passer par Stripe.
    'allowed_payment_method_types[0]': 'card',
    success_url: `${origin}/merci?commande=${number}`,
    cancel_url: `${origin}/panier?annule=${number}`,
    expires_at: String(expires),
    'metadata[order]': number,
  };
  if (express) {
    params['phone_number_collection[enabled]'] = 'true';
    if (delivery === 'home') params['shipping_address_collection[allowed_countries][0]'] = 'FR';
    if (delivery === 'relay') params.billing_address_collection = 'required';
  } else params.customer_email = customer.email;
  if (offered) params['custom_text[submit][message]'] = 'Un tote bag offert est ajouté à votre commande.';
  lines.filter((l) => !l.free).forEach((l, i) => {
    params[`line_items[${i}][quantity]`] = String(l.qty);
    params[`line_items[${i}][price_data][currency]`] = 'eur';
    params[`line_items[${i}][price_data][unit_amount]`] = String(l.unit);
    params[`line_items[${i}][price_data][product_data][name]`] = l.name;
  });
  if (delivery !== 'pickup') {
    const kilos = (grams / 1000).toFixed(1).replace('.', ',');
    Object.assign(params, {
      'shipping_options[0][shipping_rate_data][type]': 'fixed_amount',
      'shipping_options[0][shipping_rate_data][display_name]': `Mondial Relay ${delivery === 'home' ? 'à domicile' : 'en point relais'} (${kilos} kg)`,
      'shipping_options[0][shipping_rate_data][fixed_amount][amount]': String(shipping),
      'shipping_options[0][shipping_rate_data][fixed_amount][currency]': 'eur',
    });
    if (delivery === 'relay' && !relay) {
      Object.assign(params, {
        'custom_fields[0][key]': 'relais',
        'custom_fields[0][type]': 'text',
        'custom_fields[0][label][type]': 'custom',
        'custom_fields[0][label][custom]': 'Point relais souhaité (nom et ville)',
      });
    }
  }

  try {
    const session = await stripe(env, 'checkout/sessions', params);
    await env.DB.prepare('UPDATE orders SET stripe_session = ?1 WHERE number = ?2').bind(session.id, number).run();
    await count(env, 'checkout');
    return done({ url: session.url, number });
  } catch (e) {
    console.error(e);
    await release(env, number);
    // Pendant les essais, la raison s'affiche ; en vente réelle, elle reste dans les journaux.
    const why = env.STRIPE_SECRET_KEY.includes('_live_') ? ' Réessayez.' : ` (${stripeReason(e)})`;
    return fail(`Le paiement n’a pas pu démarrer.${why}`, 502);
  }
}

// Annule une commande non payée et rend le stock. Sans effet la deuxième fois.
export async function release(env, number, status = 'reserved') {
  const mine = "FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.number = ?1 AND o.status = ?2";
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE variants SET stock = stock + (SELECT SUM(i.quantity) ${mine} AND i.variant_id = variants.id) WHERE id IN (SELECT i.variant_id ${mine})`
    ).bind(number, status),
    env.DB.prepare("UPDATE orders SET status = 'cancelled', email = '', customer_name = NULL, phone = NULL, street = NULL, postcode = NULL, city = NULL WHERE number = ?1 AND status = ?2").bind(number, status),
  ]);
}

// Retour sans paiement : on ferme la session Stripe avant de rendre le stock.
export async function cancel(request, env, ctx) {
  const body = await request.json().catch(() => null);
  if (!paymentsOn(env) || typeof body?.number !== 'string') return fail('Demande invalide.');
  const order = await env.DB.prepare("SELECT stripe_session FROM orders WHERE number = ?1 AND status = 'reserved'").bind(body.number).first();
  if (order?.stripe_session) {
    try {
      await stripe(env, `checkout/sessions/${encodeURIComponent(order.stripe_session)}/expire`, {});
      await release(env, body.number);
      await later(ctx, restockMails(env, new URL(request.url).origin));
    } catch (e) {
      console.error(e); // session déjà payée ou fermée : le webhook fait foi
    }
  }
  return json({ ok: true });
}

export async function validSignature(payload, header, secret, now = Date.now() / 1000) {
  const parts = (header ?? '').split(',').map((p) => p.split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  if (!t || Math.abs(now - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const [k, v] of parts) {
    if (k !== 'v1' || !/^[0-9a-f]{64}$/.test(v)) continue;
    const signature = Uint8Array.from(v.match(/../g), (h) => parseInt(h, 16));
    if (await crypto.subtle.verify('HMAC', key, signature, new TextEncoder().encode(`${t}.${payload}`))) return true;
  }
  return false;
}

export async function webhook(request, env, ctx) {
  const payload = await request.text();
  if (!paymentsOn(env) || !(await validSignature(payload, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET.trim()))) {
    return fail('Signature invalide.');
  }
  const { type, data } = JSON.parse(payload);
  const session = data.object;
  const number = session.metadata?.order;
  if (number && type === 'checkout.session.completed' && session.payment_status === 'paid') {
    // Les coordonnées saisies dans le panier priment ; en paiement express elles viennent de Stripe.
    const who = session.customer_details ?? {};
    const shipTo = session.collected_information?.shipping_details ?? session.shipping_details;
    const at = shipTo?.address ?? who.address ?? {};
    const sale = await env.DB.prepare(
      `UPDATE orders SET status = 'paid', relay_point = COALESCE(relay_point, ?2), email = CASE WHEN email = '' THEN ?3 ELSE email END,
       customer_name = COALESCE(customer_name, ?4), phone = COALESCE(phone, ?5), street = COALESCE(street, ?6), postcode = COALESCE(postcode, ?7), city = COALESCE(city, ?8)
       WHERE number = ?1 AND status = 'reserved' RETURNING id`
    )
      .bind(
        number, session.custom_fields?.find((f) => f.key === 'relais')?.text?.value ?? null, who.email ?? '',
        shipTo?.name ?? who.name ?? null, who.phone ?? null, [at.line1, at.line2].filter(Boolean).join(' ') || null,
        at.postal_code ?? null, at.city ?? null
      )
      .first();
    // Notification et bordereau partent sans faire attendre Stripe.
    const after = Promise.all([makeLabel(env, number), sale ? saleMessage(env, sale.id).then((m) => notifySale(env, m)).catch((e) => console.error(e)) : null]);
    await later(ctx, after);
    if (sale) await later(ctx, orderMail(env, number, 'new', new URL(request.url).origin));
  }
  if (number && type === 'checkout.session.expired') {
    await release(env, number);
    await later(ctx, restockMails(env, new URL(request.url).origin));
  }
  return json({ received: true });
}
