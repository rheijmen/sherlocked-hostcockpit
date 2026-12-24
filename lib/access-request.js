// "Ben je admin?" on the blocked page. Anyone on the internet can reach this form, so:
// - the answer on screen is always the same neutral line (nobody can probe who is admin);
// - admins get a one-time link (15 min, single use) that sets the signed admin cookie for 12 h on that
//   browser only; it never touches the IP whitelist;
// - mail only goes to allowed domains (default @sherlocked.nl); other addresses get a direct on-screen answer;
// - other allowed addresses get a short "ask an admin" mail, never a link or names;
// - rate limits per address, per IP and per day; tokens are stored hashed with expiry; no customer data.
// Who is admin comes from the cockpit's own settings (Edge Config: settings.adminEmails), env ADMIN_EMAILS
// as fallback. The cockpit never asks OS at request time.
import { createHash, randomBytes } from 'node:crypto';
import { getKv } from './kv.js';
import { sendMail } from './mailer.js';
import { readSettings } from './settings.js';

export const NEUTRAL = 'Als dit adres bij ons bekend is, krijg je een mail.';
export const DEFAULT_DOMAINS = ['sherlocked.nl']; // Rik, 2026-12-09: mail only to @sherlocked.nl
export const WRONG_DOMAIN = 'Vul een @sherlocked.nl-adres in. Heb je dat niet? Vraag het je supervisor of manager.';
export const TOKEN_TTL_SEC = 15 * 60;
export const LIMITS = { perAddressHour: 3, perIpHour: 10, perDay: 200 };
const EMAIL = /^[^\s@<>()",;:]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
const sha = (s) => createHash('sha256').update(s).digest('hex');

export function normaliseEmail(raw) {
  const e = String(raw || '').trim().toLowerCase();
  return e.length <= 254 && EMAIL.test(e) ? e : null;
}

function listFrom(settingsValue, envValue) {
  const fromSettings = Array.isArray(settingsValue) ? settingsValue : null;
  const raw = fromSettings && fromSettings.length ? fromSettings : String(envValue || '').split(',');
  return raw.map((s) => String(s).trim().toLowerCase()).filter(Boolean);
}

export function accessLists(settingsDoc, env = process.env) {
  const s = settingsDoc?.settings || {};
  return {
    admins: listFrom(s.adminEmails, env.ADMIN_EMAILS),
    allowedDomains: (() => { const l = listFrom(s.allowedMailDomains, env.ACCESS_MAIL_DOMAINS); return l.length ? l : DEFAULT_DOMAINS; })(),
  };
}

function baseUrl(env) {
  return String(env.COCKPIT_BASE_URL || 'https://cockpit.sherlocked.nl').replace(/\/$/, '');
}

export function adminMail({ link, ip }) {
  return {
    subject: 'Host cockpit: je eenmalige inloglink',
    text: `Hoi,

Je probeerde de host cockpit te openen vanaf een adres dat niet op de lijst staat (IP: ${ip || 'onbekend'}).

Eenmalige link, 15 minuten geldig. Openen geeft deze browser 12 uur toegang:
${link}

Deze link zet je IP-adres niet op de lijst.

Wil je dit adres vast toegang geven? Ga in Sherlocked OS naar BEURS > Host Cockpit, tab "IP whitelisting" (alleen voor admins). Je huidige IP is ${ip || 'onbekend'}.

In Sherlocked OS beheer je voor de cockpit onder meer de live meldingen, wie mag posten en de status van de koppelingen. Dit kan in de toekomst veranderen.

Niet zelf aangevraagd? Negeer deze mail. Zonder deze link komt niemand binnen.

Sherlocked host cockpit`,
  };
}

export function otherMail() {
  return {
    subject: 'Host cockpit: geen toegang vanaf dit adres',
    text: `Hoi,

Met dit e-mailadres is geprobeerd de host cockpit van Sherlocked te openen.

Voor de veiligheid werkt de cockpit alleen vanaf vaste adressen van Sherlocked. Heb je toegang nodig tot de instellingen, of wil je iets laten aanpassen voor jouw adres? Vraag het aan een admin, je leidinggevende of je manager.

Niet zelf aangevraagd? Dan kun je deze mail negeren.

Sherlocked host cockpit`,
  };
}

// Returns { message } for the page. Never reveals whether the address is an admin.
export async function handleAccessRequest({ email, ip }, deps = {}) {
  const env = deps.env || process.env;
  const kv = deps.kv || getKv();
  const send = deps.send || sendMail;
  const nowMs = deps.now || Date.now();
  const e = normaliseEmail(email);
  if (!e) return { message: 'Vul een geldig e-mailadres in.', status: 400 };
  const { admins, allowedDomains } = accessLists(await (deps.readSettings || readSettings)({ env }), env);
  // Exact domain match after lowercasing: no subdomains, no lookalikes. Applies to admins too.
  if (!allowedDomains.includes(e.slice(e.lastIndexOf('@') + 1))) return { message: WRONG_DOMAIN, status: 400, sent: 'domain_refused' };

  try {
    const day = new Date(nowMs).toISOString().slice(0, 10);
    const [a, i, d] = await Promise.all([
      kv.incr(`acc:addr:${sha(e)}`, 3600),
      kv.incr(`acc:ip:${sha(ip || 'unknown')}`, 3600),
      kv.incr(`acc:day:${day}`, 86400),
    ]);
    if (a > LIMITS.perAddressHour || i > LIMITS.perIpHour || d > LIMITS.perDay) return { message: NEUTRAL, status: 200, sent: 'limited' };
  } catch {
    return { message: NEUTRAL, status: 200, sent: 'store_down' }; // no store, no guards: send nothing
  }

  try {
    if (admins.includes(e)) {
      const token = randomBytes(32).toString('base64url');
      await kv.set(`acc:tok:${sha(token)}`, { email: e, createdAt: new Date(nowMs).toISOString() }, { ttlSec: TOKEN_TTL_SEC });
      const m = adminMail({ link: `${baseUrl(env)}/login/verify?t=${token}`, ip });
      await send({ to: e, ...m }, { env });
      return { message: NEUTRAL, status: 200, sent: 'admin' };
    }
    await send({ to: e, ...otherMail() }, { env });
    return { message: NEUTRAL, status: 200, sent: 'other' };
  } catch {
    return { message: NEUTRAL, status: 200, sent: 'mail_failed' };
  }
}

// Single use: the first redemption wins; a second one (or an expired token) fails.
export async function redeemToken(token, { kv = getKv() } = {}) {
  if (!/^[A-Za-z0-9_-]{30,60}$/.test(String(token || ''))) return null;
  const h = sha(token);
  if (!(await kv.set(`acc:used:${h}`, 1, { ttlSec: TOKEN_TTL_SEC, nx: true }))) return null;
  const rec = await kv.get(`acc:tok:${h}`);
  if (!rec) return null;
  await kv.del(`acc:tok:${h}`);
  return rec;
}
