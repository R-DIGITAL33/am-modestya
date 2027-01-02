// Avant l'ouverture, le public ne reçoit que le compte à rebours. La boutique et l'appli admin
// demandent le mot de passe de l'admin, une fois par appareil.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'am_coulisses';
// Ce qui doit passer sans mot de passe : Stripe, la page d'annonce, et l'icône de l'appli admin sur le téléphone.
const FREE = ['/api/stripe/webhook', '/api/ouverture', '/admin.webmanifest', '/icon-192.png', '/icon-512.png', '/sw.js', '/annonce', '/annonce.html', '/api/ping', '/api/event', '/logo-mail.png'];
const digest = (s) => createHash('sha256').update(s).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));
const ticket = (env) => createHmac('sha256', env.ADMIN_PASSWORD).update('coulisses').digest('hex');
const html = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

const door = (message = '') => html(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Coulisses</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4cbcd;color:#3a0f1d;font:16px system-ui,sans-serif}form{display:grid;gap:12px;width:min(320px,86vw);text-align:center}input,button{font:inherit;min-height:50px;border-radius:12px;border:0;padding:0 14px}input{background:#fffaf7}button{background:#8c2d47;color:#fffaf7}p{margin:0;color:#8c2d47}</style>
<form method="post"><label for="m">Mot de passe</label><input id="m" name="motdepasse" type="password" required autocomplete="current-password"><button>Entrer</button>${message && `<p role="alert">${message}</p>`}</form></html>`, message ? 401 : 200);

const countdown = async (request, env) => html((await env.ASSETS.fetch(new Request(new URL('/bientot', request.url)))).body);

export const opened = (env) => !env.OUVERTURE || Date.now() >= Date.parse(env.OUVERTURE);

// Renvoie la réponse à servir, ou null si la demande peut continuer vers la boutique.
export async function gate(request, env) {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/ouverture') return Response.json({ at: env.OUVERTURE ?? null, now: Date.now() }, { headers: { 'Cache-Control': 'no-store' } });
  const path = pathname.replace(/\/+$/, '') || '/';
  // « /coulisses/sortir » oublie l'appareil : on revoit le site comme le public.
  if (path === '/coulisses/sortir') {
    return new Response(null, { status: 303, headers: { Location: '/', 'Cache-Control': 'no-store', 'Set-Cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` } });
  }
  if (opened(env) || FREE.includes(pathname)) return null;

  const cookies = (request.headers.get('cookie') ?? '').split(/;\s*/);
  const given = cookies.find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const inside = Boolean(env.ADMIN_PASSWORD && given && same(given, ticket(env)));
  // « /coulisses/essai » rejoue l'animation : réservé à qui a le mot de passe.
  if (inside) return path === '/coulisses/essai' ? countdown(request, env) : path === '/coulisses' ? Response.redirect(new URL('/', request.url), 303) : null;

  if (path === '/coulisses' || path === '/coulisses/essai' || path === '/admin') {
    if (request.method !== 'POST') return door();
    const password = String((await request.formData()).get('motdepasse') ?? '');
    if (!env.ADMIN_PASSWORD || !same(password, env.ADMIN_PASSWORD)) {
      await new Promise((done) => setTimeout(done, 1000));
      return door('Mot de passe incorrect.');
    }
    return new Response(null, {
      status: 303,
      headers: { Location: path === '/coulisses' ? '/' : path, 'Set-Cookie': `${COOKIE}=${ticket(env)}; Path=/; Max-Age=7776000; HttpOnly; Secure; SameSite=Lax` },
    });
  }
  if (pathname.startsWith('/api/')) return Response.json({ error: 'La boutique n’est pas encore ouverte.' }, { status: 403 });
  return countdown(request, env);
}
