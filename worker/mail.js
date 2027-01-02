// E-mails envoyés par Resend (resend.com), depuis le nom de domaine de la boutique.
// Secret RESEND_API_KEY ; MAIL_FROM et MAIL_REPLY_TO sont dans wrangler.jsonc.
const API = 'https://api.resend.com';

export const mailOn = (env) => Boolean(env.RESEND_API_KEY?.trim());

// Rien qui puisse ajouter un second destinataire.
const safeAddress = (v) => typeof v === 'string' && v.length <= 100 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v);

const call = (env, path, body) =>
  fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });

// Envoie les messages en une fois (100 au plus) et dit lesquels sont partis.
export async function send(env, messages) {
  const valid = messages.map((m) => safeAddress(m.to));
  const list = messages.filter((m, i) => valid[i]).map(({ to, subject, text, html }) => ({
    from: env.MAIL_FROM, to: [to], subject, text, html, ...(env.MAIL_REPLY_TO && { reply_to: env.MAIL_REPLY_TO }),
  }));
  if (!list.length) return messages.map(() => false);
  const res = await call(env, '/emails/batch', list);
  if (!res.ok) throw new Error(`Resend : ${res.status} ${(await res.text()).slice(0, 300)}`);
  return valid;
}

// Pour « Vérifier les réglages » : la clé est-elle bonne, et le domaine validé ?
export async function checkMail(env) {
  const res = await call(env, '/domains');
  const data = await res.json().catch(() => ({}));
  // Une clé limitée à l'envoi n'a pas le droit de lire les domaines : elle est quand même valable.
  if (data.name === 'restricted_api_key') return { ok: true, detail: 'Clé reconnue (envoi seulement).' };
  if (!res.ok) return { ok: false, detail: 'Resend refuse la clé RESEND_API_KEY : créez-en une nouvelle.' };
  const domain = env.MAIL_FROM.replace(/^.*@|>$/g, '');
  const found = data.data?.find((d) => d.name === domain);
  return found?.status === 'verified'
    ? { ok: true, detail: `Domaine ${domain} validé.` }
    : { ok: false, detail: `Le domaine ${domain} n’est pas encore « Verified » chez Resend.` };
}

// L'e-mail ne doit jamais faire échouer ni ralentir la vente.
export async function later(ctx, work) {
  const safe = Promise.resolve(work).catch((e) => console.error(e));
  if (ctx) ctx.waitUntil(safe);
  else await safe;
}
