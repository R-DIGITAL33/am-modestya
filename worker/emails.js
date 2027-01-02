// Textes des e-mails. Aucun texte libre saisi par un visiteur n'y figure (le formulaire ne doit pas servir à envoyer du spam).
import { mailOn, send } from './mail.js';
import { paypalLink } from '../src/paypal.js';
import { productName } from '../src/cart.js';
import { slotText } from '../src/data.js';

const euros = (cents) => `${(cents / 100).toFixed(2).replace('.', ',')} €`;
const escape = (v) => String(v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Une même mise en page pour tous les messages, en texte et en HTML.
export function layout({ to, subject, title, paragraphs, items = [], button }) {
  const text = [title, '', ...paragraphs, ...(items.length ? ['', ...items.map((i) => `- ${i}`)] : []), ...(button ? ['', `${button[0]} : ${button[1]}`] : []), '', 'À bientôt,', 'AM Modestya'].join('\n');
  const html = `<div style="background:#fffaf7;padding:24px 12px;font-family:Helvetica,Arial,sans-serif;color:#3a0f1d;line-height:1.6">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #eadfe0;border-radius:16px;padding:28px 24px">
<p style="margin:0 0 20px;text-align:center"><img src="https://ammodestya.com/logo-mail.png" width="150" alt="AM Modestya" style="border:0;font-family:Georgia,serif;font-size:24px;color:#8c2d47"></p>
<h1 style="font-family:Georgia,serif;font-weight:500;font-size:24px;margin:0 0 16px">${escape(title)}</h1>
${paragraphs.map((p) => `<p style="margin:0 0 12px">${escape(p)}</p>`).join('')}
${items.length ? `<ul style="padding-left:18px">${items.map((i) => `<li>${escape(i)}</li>`).join('')}</ul>` : ''}
${button ? `<p style="text-align:center;margin:24px 0 8px"><a href="${escape(button[1])}" style="display:inline-block;background:#3a0f1d;color:#fffaf7;text-decoration:none;border-radius:999px;padding:14px 28px">${escape(button[0])}</a></p>` : ''}
<p style="margin:20px 0 0">À bientôt,<br>AM Modestya</p>
</div></div>`;
  return { to, subject, text, html };
}

// kind : 'new' (commande enregistrée), 'paid' (PayPal reçu), 'shipped', 'slot' (créneau validé).
export async function orderMail(env, number, kind, origin) {
  if (!mailOn(env)) return;
  const o = await env.DB.prepare('SELECT o.*, s.starts_at, s.ends_at FROM orders o LEFT JOIN slots s ON s.id = o.slot_id WHERE o.number = ?1').bind(number).first();
  if (!o?.email) return;
  const { results } = await env.DB.prepare(
    'SELECT i.quantity, i.gift_box, i.unit_cents, v.product, v.name FROM order_items i JOIN variants v ON v.id = i.variant_id JOIN orders o ON o.id = i.order_id WHERE o.number = ?1'
  ).bind(number).all();
  const items = results.map((i) => `${i.quantity} × ${productName(i)}${i.gift_box === 1 ? ' avec boîte cadeau' : ''} : ${i.gift_box === 2 ? 'offert' : euros(i.quantity * i.unit_cents)}`);
  const waiting = o.paypal && o.status === 'reserved';
  const mine = ['Voir mes commandes', `${origin}/compte`];
  const pickup = o.starts_at ? `Retrait à Bordeaux ${slotText(o.starts_at, o.ends_at)}.` : 'Retrait à Bordeaux : nous vous contactons pour le créneau et le lieu.';
  const delivery = o.delivery === 'pickup' ? pickup : o.delivery === 'relay' ? 'Livraison en point relais avec Mondial Relay.' : 'Livraison à domicile avec Mondial Relay.';
  const total = `Total : ${euros(o.total_cents)}${o.shipping_cents ? ` dont ${euros(o.shipping_cents)} de livraison` : ''}.`;

  let mail;
  if (kind === 'shipped') {
    mail = {
      subject: `Votre commande ${number} est en route`, title: 'Votre colis est parti',
      paragraphs: [`La commande ${number} a été confiée à Mondial Relay.`, ...(o.tracking_number ? [`Numéro de suivi : ${o.tracking_number}.`] : [])], items,
      button: o.tracking_number ? ['Suivre mon colis', `https://www.mondialrelay.fr/suivi-de-colis/?numeroExpedition=${encodeURIComponent(o.tracking_number)}&codePostal=${encodeURIComponent(o.postcode ?? '')}`] : mine,
    };
  } else if (kind === 'slot') {
    mail = { subject: `Créneau de retrait validé (${number})`, title: 'Votre créneau est validé', paragraphs: [`Commande ${number}.`, pickup], items, button: mine };
  } else if (waiting) {
    mail = {
      subject: `Commande ${number} : plus qu’à payer sur PayPal`, title: 'Vos articles sont réservés',
      paragraphs: [
        `Envoyez ${euros(o.total_cents)} sur PayPal en écrivant ${number} dans le message du paiement. Sans ce numéro, nous ne pouvons pas retrouver votre paiement.`,
        'Si vous avez déjà payé, vous n’avez rien à faire : nous vous confirmerons la réception. Une commande non payée peut être annulée.', delivery, total,
      ],
      items, button: env.PAYPAL_ME ? [`Payer ${euros(o.total_cents)} sur PayPal`, paypalLink(env.PAYPAL_ME, o.total_cents)] : mine,
    };
  } else {
    const first = kind === 'paid' ? 'Nous avons bien reçu votre paiement PayPal. Merci !' : o.payment === 'cash' ? 'Merci ! Vous réglerez en espèces au retrait.' : 'Merci ! Votre paiement est confirmé.';
    mail = { subject: `Votre commande ${number}`, title: kind === 'paid' ? 'Paiement reçu' : 'Merci pour votre commande', paragraphs: [first, `Numéro de commande : ${number}.`, delivery, total], items, button: mine };
  }
  await send(env, [layout({ to: o.email, ...mail })]);
}

// Prévient les personnes qui attendaient un article revenu en stock, puis les retire de la liste.
export async function restockMails(env, origin) {
  if (!mailOn(env)) return;
  const { results } = await env.DB.prepare(
    `DELETE FROM alerts WHERE rowid IN (SELECT a.rowid FROM alerts a JOIN variants v ON v.id = a.variant_id
       WHERE v.stock > 0 AND v.active = 1 AND v.deleted = 0 ORDER BY a.created_at LIMIT 40) RETURNING variant_id, email`
  ).all();
  if (!results.length) return;
  const { results: products } = await env.DB.prepare('SELECT id, product, name FROM variants').all();
  const mails = results.map((a) => {
    const name = productName(products.find((p) => p.id === a.variant_id));
    return layout({
      to: a.email, subject: `${name} est de retour`, title: 'Il est de retour',
      paragraphs: [`${name} est de nouveau en stock. Les quantités sont limitées.`, 'Vous recevez ce message parce que vous avez demandé à être prévenue. Votre adresse est retirée de cette liste.'],
      button: ['Voir l’article', `${origin}/catalogue#${a.variant_id}`],
    });
  });
  let sent = mails.map(() => false);
  try {
    sent = await send(env, mails);
  } finally {
    // Ce qui n'est pas parti sera retenté au prochain changement de stock.
    for (const [i, a] of results.entries()) {
      if (!sent[i]) await env.DB.prepare('INSERT OR IGNORE INTO alerts (variant_id, email) VALUES (?1, ?2)').bind(a.variant_id, a.email).run();
    }
  }
}
