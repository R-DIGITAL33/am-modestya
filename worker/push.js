// Notifications Web Push, sans contenu : le service worker affiche « Nouvelle vente ».
const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const text = (v) => b64(new TextEncoder().encode(JSON.stringify(v)));
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' };

// Les services de notification des navigateurs.
export const isPushEndpoint = (url) =>
  /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//.test(url);

// La clé est créée au premier besoin puis gardée dans la base : rien à configurer.
async function keys(env) {
  const read = () => env.DB.prepare("SELECT value FROM settings WHERE name = 'vapid'").first();
  let row = await read();
  if (!row) {
    const pair = await crypto.subtle.generateKey(ALGORITHM, true, ['sign', 'verify']);
    const value = JSON.stringify({
      private: await crypto.subtle.exportKey('jwk', pair.privateKey),
      public: b64(await crypto.subtle.exportKey('raw', pair.publicKey)),
    });
    await env.DB.prepare("INSERT OR IGNORE INTO settings (name, value) VALUES ('vapid', ?1)").bind(value).run();
    row = await read();
  }
  return JSON.parse(row.value);
}

export const publicKey = async (env) => (await keys(env)).public;

export async function notifySale(env) {
  const { results } = await env.DB.prepare('SELECT endpoint FROM push_subscriptions').all();
  if (!results.length) return 0;
  const vapid = await keys(env);
  const key = await crypto.subtle.importKey('jwk', vapid.private, ALGORITHM, false, ['sign']);
  const subject = env.SENDER_EMAIL ? `mailto:${env.SENDER_EMAIL}` : 'https://am-modestya.rdigital-33k.workers.dev';
  const sent = await Promise.all(
    results.map(async ({ endpoint }) => {
      try {
        const claims = `${text({ typ: 'JWT', alg: 'ES256' })}.${text({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })}`;
        const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(claims));
        const r = await fetch(endpoint, { method: 'POST', headers: { Authorization: `vapid t=${claims}.${b64(signature)}, k=${vapid.public}`, TTL: '86400', Urgency: 'high' } });
        if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(endpoint).run();
        return r.ok ? 1 : 0;
      } catch (e) {
        console.error(e);
        return 0;
      }
    })
  );
  return sent.reduce((a, b) => a + b, 0);
}
