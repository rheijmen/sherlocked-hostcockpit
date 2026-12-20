// One-off: point the bot's webhook at this cockpit. Only for an admin (cookie from the e-mail link),
// even on a whitelisted network. GET shows a button; POST calls Telegram setWebhook with the secret header.
import { verifyAdminCookieValue, readCookie, ADMIN_COOKIE } from '../lib/access.js';
import { html, esc } from '../lib/http.js';
import { WEBHOOK_ALLOWED_UPDATES } from '../lib/telegram.js';

async function isAdmin(request) {
  return verifyAdminCookieValue(process.env.COCKPIT_COOKIE_SECRET, readCookie(request.headers.get('cookie'), ADMIN_COOKIE));
}
const page = (msg) => html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bot webhook</title>
<body style="font-family:system-ui;background:#000;color:#fff;padding:2rem;max-width:36rem"><h1>Hostdesk-bot koppelen</h1>
<p>Zet de webhook van de bot op deze cockpit (/api/telegram). Daarna kunnen hosts zichzelf koppelen.</p>
<form method="post"><button style="font-size:1rem;padding:.5rem 1rem">Webhook instellen</button></form>${msg ? `<p>${esc(msg)}</p>` : ''}</body>`);

export async function GET(request) {
  if (!(await isAdmin(request))) return html('<p>Alleen voor admins (log in via de e-maillink).</p>', 403);
  return page('');
}

export async function POST(request) {
  if (!(await isAdmin(request))) return html('<p>Alleen voor admins.</p>', 403);
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || process.env.NOTICES_WEBHOOK_SECRET || '';
  if (!token || secret.length < 16) return page('TELEGRAM_BOT_TOKEN of TELEGRAM_WEBHOOK_SECRET (min. 16 tekens) ontbreekt in Vercel.');
  const base = String(process.env.COCKPIT_BASE_URL || 'https://cockpit.sherlocked.nl').replace(/\/$/, '');
  const res = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: `${base}/api/telegram`, secret_token: secret, allowed_updates: WEBHOOK_ALLOWED_UPDATES }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  const j = res ? await res.json().catch(() => ({})) : {};
  return page(j.ok ? 'Gelukt: de webhook staat op deze cockpit.' : `Niet gelukt (${res ? res.status : 'geen verbinding'}${j.description ? `: ${String(j.description).slice(0, 100)}` : ''}).`);
}
