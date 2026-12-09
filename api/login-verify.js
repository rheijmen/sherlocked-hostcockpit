// /login/verify?t=<token>: the link from the admin mail.
// GET only shows a button; the POST redeems the token. Mail scanners that pre-open links therefore cannot
// burn the single-use token. Success sets the signed admin cookie (12 h, this browser only).
import { makeAdminCookieValue, ADMIN_COOKIE, ADMIN_SESSION_MS } from '../lib/access.js';
import { redeemToken } from '../lib/access-request.js';
import { html, esc } from '../lib/http.js';

function page(title, body) {
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(title)}</title><link rel="stylesheet" href="https://use.typekit.net/xtx0tcx.css"><style>
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2rem;padding:1.5rem;background:#0d0b09;color:#f7f2ea;font-family:"freight-sans-pro",ui-sans-serif,system-ui,sans-serif}
img{height:160px}.card{max-width:24rem;width:100%;border:1px solid rgba(170,125,81,.3);background:#171310;border-radius:.5rem;padding:1.25rem}
h1{font-family:"freight-display-pro",ui-serif,Georgia,serif;font-weight:500;margin:0 0 .5rem}p{color:#a1a1aa;font-size:.9rem}
button,a.btn{display:block;width:100%;text-align:center;margin-top:1rem;border:0;border-radius:.375rem;background:#daa520;color:#0d0b09;padding:.55rem;font:inherit;font-weight:600;cursor:pointer;text-decoration:none}
</style></head><body><img src="/brand/sherlocked-os-logo@288.png" alt="Sherlocked OS"><main class="card"><h1>${esc(title)}</h1>${body}</main></body></html>`;
}

export async function GET(request) {
  const t = new URL(request.url).searchParams.get('t') || '';
  return html(page('Inloggen als admin', `<p>Deze browser krijgt 12 uur toegang tot de host cockpit. Je IP-adres komt hiermee niet op de lijst.</p>
<form method="post" action="/login/verify"><input type="hidden" name="t" value="${esc(t)}"><button type="submit">Doorgaan</button></form>`));
}

export async function POST(request) {
  const secret = process.env.COCKPIT_COOKIE_SECRET || '';
  const form = await request.formData().catch(() => null);
  const rec = secret.length >= 32 ? await redeemToken(String(form?.get('t') || '')).catch(() => null) : null;
  if (!rec) {
    return html(page('Link werkt niet meer', '<p>Deze link is al gebruikt of verlopen (15 minuten). Vraag op de cockpitpagina een nieuwe aan.</p><a class="btn" href="/login">Nieuwe link aanvragen</a>'), 400);
  }
  console.log('admin override login', rec.email.replace(/^(.).*@/, '$1***@'));
  return new Response(null, {
    status: 303,
    headers: {
      location: '/',
      'set-cookie': `${ADMIN_COOKIE}=${await makeAdminCookieValue(secret)}; Path=/; Max-Age=${ADMIN_SESSION_MS / 1000}; HttpOnly; Secure; SameSite=Lax`,
      'cache-control': 'no-store',
    },
  });
}
