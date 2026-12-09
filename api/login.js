// Admin login from outside the whitelisted networks. One shared admin password (ADMIN_LOGIN_SECRET),
// a signed cookie for 12 hours, and at most 5 attempts per IP per 10 minutes.
import { makeAdminCookieValue, safeEqual, ADMIN_COOKIE, ADMIN_SESSION_MS } from '../lib/access.js';
import { html, esc, clientIp } from '../lib/http.js';
import { getKv } from '../lib/kv.js';

function page(msg = '') {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Inloggen</title>
<body style="font-family:system-ui;padding:2rem;max-width:28rem">
<h1>Host cockpit: beheerder</h1>
${msg ? `<p style="color:#b00">${esc(msg)}</p>` : ''}
<form method="post"><label>Wachtwoord<br><input type="password" name="password" autocomplete="current-password" required style="font-size:1rem;padding:.4rem;width:100%"></label>
<p><button type="submit" style="font-size:1rem;padding:.4rem 1rem">Inloggen</button></p></form></body>`;
}

export async function GET() {
  return html(page());
}

export async function POST(request) {
  const secret = process.env.ADMIN_LOGIN_SECRET || '';
  if (secret.length < 16) return html(page('Inloggen is nog niet ingesteld.'), 503);
  const kv = getKv();
  const ip = clientIp(request) || 'unknown';
  const tries = await kv.incr(`login:${ip}`, 600).catch(() => 0);
  if (tries > 5) return html(page('Te veel pogingen. Probeer het over 10 minuten opnieuw.'), 429);
  const form = await request.formData().catch(() => null);
  const pw = String(form?.get('password') || '');
  if (!safeEqual(pw, secret)) return html(page('Onjuist wachtwoord.'), 401);
  const value = await makeAdminCookieValue(secret);
  return new Response(null, {
    status: 303,
    headers: {
      location: '/',
      'set-cookie': `${ADMIN_COOKIE}=${value}; Path=/; Max-Age=${ADMIN_SESSION_MS / 1000}; HttpOnly; Secure; SameSite=Strict`,
      'cache-control': 'no-store',
    },
  });
}
