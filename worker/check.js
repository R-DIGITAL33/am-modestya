// « Vérifier les réglages » : dit ce qui bloque, sans jamais renvoyer la valeur d'un secret.
import { stripe, stripeReason } from './checkout.js';
import { checkPaypal, paypalLive, paypalOn } from './paypal.js';
import { checkSearch, labelsOn, LABEL_SECRETS } from './mondialrelay.js';

const line = (name, ok, detail) => ({ name, ok, detail });

async function card(env) {
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (!key) return line('Paiement Stripe', false, 'Le secret STRIPE_SECRET_KEY est absent.');
  if (!/^(sk|rk)_(test|live)_/.test(key)) {
    return line('Paiement Stripe', false, 'STRIPE_SECRET_KEY doit commencer par sk_test_ ou sk_live_ (la clé secrète, pas la clé « pk_ » publique).');
  }
  try {
    // Un vrai essai d'ouverture de paiement, refermé aussitôt : rien n'est débité.
    const session = await stripe(env, 'checkout/sessions', {
      mode: 'payment', 'allowed_payment_method_types[0]': 'card', success_url: 'https://example.com/ok',
      'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'eur',
      'line_items[0][price_data][unit_amount]': '100', 'line_items[0][price_data][product_data][name]': 'Essai',
    });
    await stripe(env, `checkout/sessions/${encodeURIComponent(session.id)}/expire`, {}).catch(() => {});
    return line('Paiement Stripe', true, `La clé fonctionne (${key.includes('_test_') ? 'mode test' : 'vraies ventes'}).`);
  } catch (e) {
    return line('Paiement Stripe', false, `Stripe répond : ${stripeReason(e)}`);
  }
}

async function paypal(env) {
  if (!paypalOn(env)) return line('PayPal', false, 'Secrets PAYPAL_CLIENT_ID et PAYPAL_CLIENT_SECRET absents : le bouton PayPal est masqué.');
  try {
    await checkPaypal(env);
    return line('PayPal', true, `Identifiants acceptés (${paypalLive(env) ? 'vraies ventes' : 'mode test'}).`);
  } catch (e) {
    return line('PayPal', false, `PayPal répond : ${stripeReason(e)}. Vérifiez les secrets et PAYPAL_MODE.`);
  }
}

export async function check(env) {
  const hook = env.STRIPE_WEBHOOK_SECRET?.trim();
  const missing = LABEL_SECRETS.filter((k) => !env[k]);
  return [
    await card(env),
    await paypal(env),
    line('Confirmation des paiements', !!hook?.startsWith('whsec_'), !hook ? 'Le secret STRIPE_WEBHOOK_SECRET est absent.' : hook.startsWith('whsec_') ? 'Secret présent.' : 'STRIPE_WEBHOOK_SECRET doit commencer par whsec_.'),
    ...(await checkSearch(env)),
    line('Bordereaux Mondial Relay', labelsOn(env), missing.length ? `Secrets manquants : ${missing.join(', ')}.` : 'Tous les secrets sont présents.'),
  ];
}
