// Routing Middleware: every request passes here first.
// Allowed: whitelisted IP (Edge Config settings, falling back to ALLOWED_IPS), or a valid admin cookie
// (from the one-time e-mail link, see lib/access-request.js).
// Exempt paths carry their own secret checks (see lib/access.js).
import { ipAddress, next } from '@vercel/functions';
import { isExemptPath, isIpAllowed, parseIpList, readCookie, verifyAdminCookieValue, ADMIN_COOKIE, createRefreshLimiter, refreshResponse } from './lib/access.js';
import { readEdgeConfigItem, SETTINGS_KEY } from './lib/edge-config.js';
import { renderBlockedPage } from './lib/blocked.js';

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

const refreshAllowed = createRefreshLimiter();

export default async function middleware(request) {
  const url = new URL(request.url);
  const ip = ipAddress(request) || '';
  if (url.pathname === '/refresh') {
    const ok = refreshAllowed(ip);
    if (ok) cache = { at: 0, list: null }; // read the whitelist fresh on the way back
    return refreshResponse(url, ok);
  }
  if (isExemptPath(url.pathname)) return next();

  if (isIpAllowed(ip, await whitelist())) return next();

  const cookie = readCookie(request.headers.get('cookie'), ADMIN_COOKIE);
  if (await verifyAdminCookieValue(process.env.COCKPIT_COOKIE_SECRET, cookie)) return next();

  return renderBlockedPage({ ip, path: url.pathname + url.search });
}
