// E-mails envoyés par la boîte Gmail de la boutique (SMTP, port 465).
// Secrets : SMTP_USER (l'adresse Gmail) et SMTP_PASSWORD (un « mot de passe d'application » Google).
const SHOP = 'AM Modestya';
const encoder = new TextEncoder();

export const mailOn = (env) => Boolean(env.SMTP_USER?.trim() && env.SMTP_PASSWORD?.trim());

const b64 = (text) => {
  let binary = '';
  for (const byte of encoder.encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary);
};
const lines = (text) => b64(text).replace(/.{76}/g, '$&\r\n');
// En-tête accentué, découpé en morceaux (RFC 2047).
const header = (text) => [...text.replace(/[\r\n]+/g, ' ')].join('').match(/.{1,30}/gu)?.map((part) => `=?UTF-8?B?${b64(part)}?=`).join('\r\n ') ?? '';
// Rien qui puisse ajouter une commande SMTP ou un second destinataire.
const safeAddress = (v) => typeof v === 'string' && v.length <= 100 && /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v);

export function message(from, { to, subject, text, html }, now = new Date()) {
  const boundary = `am-${crypto.randomUUID()}`;
  const part = (type, body) => [`--${boundary}`, `Content-Type: ${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', lines(body)].join('\r\n');
  return [
    `From: ${header(SHOP)} <${from}>`,
    `To: <${to}>`,
    `Subject: ${header(subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomUUID()}@${from.split('@')[1]}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    part('text/plain', text),
    part('text/html', html),
    `--${boundary}--`,
  ].join('\r\n');
}

// Une conversation avec le serveur : on écrit une commande, on attend son code de réponse.
async function dial(env) {
  const connect = env.SMTP_CONNECT ?? (await import('cloudflare:sockets')).connect; // SMTP_CONNECT : pour les tests
  const socket = connect({ hostname: 'smtp.gmail.com', port: 465 }, { secureTransport: 'on', allowHalfOpen: false });
  const reader = socket.readable.getReader();
  const writer = socket.writable.getWriter();
  const decoder = new TextDecoder();
  let buffer = '';
  const reply = async () => {
    for (;;) {
      const end = buffer.match(/(?:^|\n)(\d{3}) [^\n]*\r?\n/);
      if (end) {
        buffer = buffer.slice(end.index + end[0].length);
        return Number(end[1]);
      }
      let timer;
      const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Le serveur d’e-mail ne répond pas.')), 12000); });
      const { value, done } = await Promise.race([reader.read(), late]).finally(() => clearTimeout(timer));
      if (done) throw new Error('Le serveur d’e-mail a fermé la connexion.');
      buffer += decoder.decode(value, { stream: true });
    }
  };
  const say = async (command, expected) => {
    if (command !== null) await writer.write(encoder.encode(`${command}\r\n`));
    const code = await reply();
    if (code !== expected) throw Object.assign(new Error(`Serveur d’e-mail : code ${code}`), { code });
  };
  return { say, close: () => socket.close() };
}

// Envoie les messages sur une seule connexion et dit lesquels sont partis. Liste vide : teste la connexion.
export async function send(env, messages) {
  const sent = messages.map(() => false);
  const user = env.SMTP_USER.trim();
  const password = env.SMTP_PASSWORD.replace(/\s+/g, ''); // Google l'affiche avec des espaces
  const server = await dial(env);
  try {
    await server.say(null, 220);
    await server.say('EHLO am-modestya', 250);
    await server.say(`AUTH PLAIN ${b64(`\0${user}\0${password}`)}`, 235);
    for (const [i, m] of messages.entries()) {
      if (!safeAddress(m.to)) continue;
      try {
        await server.say(`MAIL FROM:<${user}>`, 250);
        await server.say(`RCPT TO:<${m.to}>`, 250);
        await server.say('DATA', 354);
        await server.say(`${message(user, m)}\r\n.`, 250);
        sent[i] = true;
      } catch (e) {
        if (!e.code) throw e;
        console.error(e);
        await server.say('RSET', 250);
      }
    }
    await server.say('QUIT', 221).catch(() => {});
  } catch (e) {
    if (!sent.some(Boolean)) throw e;
    console.error(e);
  } finally {
    await Promise.resolve(server.close()).catch(() => {});
  }
  return sent;
}

// L'e-mail ne doit jamais faire échouer ni ralentir la vente.
export async function later(ctx, work) {
  const safe = Promise.resolve(work).catch((e) => console.error(e));
  if (ctx) ctx.waitUntil(safe);
  else await safe;
}
