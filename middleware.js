// Routing Middleware: every request passes here first.
// Allowed: whitelisted IP (Edge Config settings, falling back to ALLOWED_IPS), or a valid admin login cookie.
// Exempt paths carry their own secret checks (see lib/access.js).
import { ipAddress, next } from '@vercel/functions';
import { isExemptPath, isIpAllowed, parseIpList, readCookie, verifyAdminCookieValue, ADMIN_COOKIE } from './lib/access.js';
import { readEdgeConfigItem, SETTINGS_KEY } from './lib/edge-config.js';

export const config = { matcher: '/:path*' };

let cache = { at: 0, list: null };
const CACHE_MS = 30 * 1000;

async function whitelist() {
  if (cache.list && Date.now() - cache.at < CACHE_MS) return cache.list;
  let list = null;
  try {
    const doc = await readEdgeConfigItem(SETTINGS_KEY);
    const ips = doc?.settings?.ipWhitelist?.map((e) => e.ip).filter(Boolean);
    if (ips && ips.length) list = ips;
  } catch { /* fall back below */ }
  if (!list) list = parseIpList(process.env.ALLOWED_IPS);
  cache = { at: Date.now(), list };
  return list;
}

export default async function middleware(request) {
  const url = new URL(request.url);
  if (isExemptPath(url.pathname)) return next();

  const ip = ipAddress(request) || '';
  if (isIpAllowed(ip, await whitelist())) return next();

  const cookie = readCookie(request.headers.get('cookie'), ADMIN_COOKIE);
  if (await verifyAdminCookieValue(process.env.ADMIN_LOGIN_SECRET, cookie)) return next();

  const safeIp = ip.replace(/[^0-9a-fA-F:.]/g, '');
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Geen toegang</title>
<body style="font-family:system-ui;padding:2rem;max-width:40rem">
<h1>Geen toegang</h1>
<p>Deze pagina werkt alleen op de computers van Sherlocked. Dit netwerk staat niet op de lijst.</p>
<p>Jouw IP: <code>${safeIp}</code></p>
<p>Hoort dit wel te werken? Vraag een beheerder (Marcello of Rik) om dit adres in Sherlocked OS toe te voegen, onder IP whitelisting.</p>
<p>Het adres van de cockpit is cockpit.sherlocked.nl, gevolgd door de kamer (bijvoorbeeld /vault).</p>
<p><a href="/login">Inloggen als beheerder</a></p></body>`,
    { status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );
}
