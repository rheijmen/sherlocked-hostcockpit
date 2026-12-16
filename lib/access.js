// Access rules. Edge-safe (Web Crypto only), used by middleware.js and tests.

// Paths that skip the IP check. Each is protected by its own secret instead:
// admin API (HMAC, contract A.2), Telegram webhook (secret header), Voys webhook and voicemail intake (secret in path),
// the admin e-mail login (one-time token), and the logo on the blocked page.
const EXEMPT = [/^\/refresh$/, /^\/api\/admin\//, /^\/api\/telegram(\/|$)/, /^\/api\/voys\//, /^\/api\/voicemail\//, /^\/login(\/verify)?$/, /^\/api\/login(-verify)?$/, /^\/brand\/(fonts\/)?[\w@.-]+$/, /^\/(favicon(-16|-32)?\.(ico|png)|apple-touch-icon\.png)$/];

export function isExemptPath(pathname) {
  return EXEMPT.some((re) => re.test(pathname));
}

export function canonicalIp(ip) {
  let s = String(ip || '').trim().toLowerCase();
  if (s.startsWith('::ffff:') && s.includes('.')) s = s.slice(7); // IPv4-mapped IPv6
  return s;
}

export function parseIpList(csv) {
  return String(csv || '').split(',').map(canonicalIp).filter(Boolean);
}

export function isIpAllowed(ip, list) {
  const c = canonicalIp(ip);
  return Boolean(c) && list.map(canonicalIp).includes(c);
}

// ---- Admin cookie: "<expiry ms>.<hex hmac>" signed with COCKPIT_COOKIE_SECRET ----
export const ADMIN_COOKIE = 'cockpit_admin';
export const ADMIN_SESSION_MS = 12 * 3600 * 1000;

async function hmacHex(secret, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function makeAdminCookieValue(secret, now = Date.now()) {
  const exp = String(now + ADMIN_SESSION_MS);
  return `${exp}.${await hmacHex(secret, `admin:${exp}`)}`;
}

export async function verifyAdminCookieValue(secret, value, now = Date.now()) {
  if (!secret || secret.length < 32 || !value) return false;
  const [exp, sig] = String(value).split('.');
  if (!/^\d+$/.test(exp || '') || Number(exp) < now) return false;
  return safeEqual(sig || '', await hmacHex(secret, `admin:${exp}`));
}

export function readCookie(header, name) {
  for (const part of String(header || '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export { safeEqual };

// "Opnieuw proberen" on the blocked page: GET /refresh?to=/path. Answers 303 back to `to` (same-origin path only,
// default /) with Clear-Site-Data "cache" (cookies and storage stay, so the admin cookie survives). The middleware
// also drops its whitelist cache, so an IP just added in OS counts at once on this instance (others refresh
// within 30 s anyway). Rate-limited per IP in memory: 6 a minute.
export function safeReturnPath(to) {
  const s = String(to || '');
  return /^\/(?![\/\\])[^\s]*$/.test(s) && !s.startsWith('/refresh') ? s : '/';
}
export function createRefreshLimiter({ max = 6, windowMs = 60_000, now = () => Date.now() } = {}) {
  const hits = new Map();
  return (ip) => {
    const t = now();
    const list = (hits.get(ip) || []).filter((x) => t - x < windowMs);
    if (list.length >= max) { hits.set(ip, list); return false; }
    list.push(t); hits.set(ip, list);
    if (hits.size > 5000) hits.clear();
    return true;
  };
}
export function refreshResponse(url, allowed) {
  if (!allowed) return new Response('Te vaak geprobeerd. Wacht een minuut.', { status: 429, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60', 'cache-control': 'no-store' } });
  return new Response(null, { status: 303, headers: { location: safeReturnPath(url.searchParams.get('to')), 'clear-site-data': '"cache"', 'cache-control': 'no-store' } });
}
