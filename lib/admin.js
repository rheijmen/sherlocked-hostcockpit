// Cockpit side of the OS admin API, contract v1 (docs/os-admin-api.md, Part A).
// Server-to-server only: HMAC-signed requests with a timestamp, idempotent PUT/DELETE, JSON errors.
// The IP whitelist does not apply here (middleware exempts /api/admin/*); the signature does.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { validateContacts, validTrelloUrl } from './contacts.js';
import { isIP } from 'node:net';
import { getKv } from './kv.js';
import { ROOM_IDS, roomCatalog } from './rooms.js';
import { listNotices, deleteNotice, createNotice, updateNotice, NoticeError } from './notices.js';
import { readSettings, writeSettingsDoc } from './settings.js';
import { readStatuses, sanitizeError } from './status.js';
import { readGameMessages, validateGameMessages, rememberGameMessages, GAME_KEY, LIMITS, PLACEHOLDERS } from './game-messages.js';
import { writeEdgeItem } from './settings.js';

function gameBody(doc) {
  return { version: doc.version, updatedAt: doc.updatedAt, updatedBy: doc.updatedBy, gameMessages: doc.gameMessages, source: doc.source, placeholders: PLACEHOLDERS, limits: LIMITS };
}

const NO_STORE = { 'content-type': 'application/json', 'cache-control': 'no-store' };
const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function reply(status, body, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...NO_STORE, ...extra } });
}
export function fail(status, code, message, details = {}, extra = {}) {
  return reply(status, { error: { code, message, details } }, extra);
}

export function canonicalString({ timestamp, method, path, actor, body }) {
  return ['v1', timestamp, method.toUpperCase(), path, actor, sha256(body || '')].join('\n');
}

export function signRequest(secret, parts) {
  return `v1=${createHmac('sha256', secret).update(canonicalString(parts)).digest('hex')}`;
}

function safeEq(a, b) {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// The path the client signed (contract A.2). Vercel's filesystem routing hands a dynamic route such as
// api/admin/v1/notices/[id].js the segment again as a query parameter (".../notices/ntc_X?id=ntc_X"), which the
// client never sent. Drop exactly one "id" parameter whose value equals the last path segment; every other query
// parameter stays in the signed string, in its original form and order (2026-12-16, DELETE/PATCH 401s).
export function signedPath(url) {
  const seg = url.pathname.split('/').pop() || '';
  const raw = url.search.startsWith('?') ? url.search.slice(1) : '';
  if (!seg || !raw) return url.pathname + url.search;
  const items = raw.split('&');
  const dec = (s) => { try { return decodeURIComponent(s); } catch { return null; } }; // malformed escape: not the injected id
  const want = dec(seg);
  const i = want === null ? -1 : items.findIndex((x) => { const [k, ...v] = x.split('='); return k === 'id' && dec(v.join('=')) === want; });
  if (i < 0) return url.pathname + url.search;
  items.splice(i, 1);
  return url.pathname + (items.length ? `?${items.join('&')}` : '');
}

// Returns { actor } when the request is authentic, or a Response to send back.
export async function verify(request, rawBody, { env = process.env, kv = getKv(), nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const ts = request.headers.get('x-cockpit-timestamp') || '';
  const actor = request.headers.get('x-cockpit-actor') || '';
  const sig = request.headers.get('x-cockpit-signature') || '';
  const secrets = [env.HOST_COCKPIT_ADMIN_SECRET, env.HOST_COCKPIT_ADMIN_SECRET_NEXT].filter((s) => s && s.length >= 32);
  if (!secrets.length) return fail(500, 'internal', 'Admin API secret is not configured on the cockpit.');
  if (!/^\d{1,12}$/.test(ts) || !actor || actor !== actor.toLowerCase() || actor.length > 200 || !/^v1=[0-9a-f]{64}$/.test(sig)) {
    return fail(401, 'unauthorized', 'Missing or malformed signature headers.');
  }
  if (Math.abs(nowSec - Number(ts)) > 300) return fail(401, 'stale_timestamp', 'Timestamp outside the 5 minute window.');
  const url = new URL(request.url);
  const parts = { timestamp: ts, method: request.method, path: signedPath(url), actor, body: rawBody };
  if (!secrets.some((s) => safeEq(signRequest(s, parts), sig))) {
    // Diagnostics only: the NAMES of the query parameters the function saw (never values or the signature).
    console.log(JSON.stringify({ integration: 'admin', step: 'verify', queryNames: [...url.searchParams.keys()].slice(0, 10) }));
    return fail(401, 'unauthorized', 'Signature does not match.');
  }
  try {
    if (!(await kv.set(`replay:${sig}`, 1, { ttlSec: 600, nx: true }))) return fail(401, 'replayed', 'This signed request was already used.');
    const n = await kv.incr(`rl:admin:${Math.floor(nowSec / 60)}`, 60);
    if (n > 60) return fail(429, 'rate_limited', 'Too many requests.', {}, { 'retry-after': String(60 - (nowSec % 60)) });
  } catch { /* store down: signature already checked, carry on */ }
  return { actor };
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Runs a mutating handler at most once per Idempotency-Key (24 h). Required on POST, PUT, PATCH and DELETE.
async function idempotent(request, rawBody, kv, run) {
  const key = request.headers.get('idempotency-key') || '';
  if (!UUID_V4.test(key)) return fail(400, 'bad_request', 'Idempotency-Key (UUID v4) is required.');
  const store = `idem:${key}`;
  const bodyHash = sha256(rawBody || '');
  const prev = await kv.get(store).catch(() => null);
  if (prev) {
    if (prev.bodyHash !== bodyHash) return fail(409, 'idempotency_conflict', 'Idempotency-Key reused with a different body.');
    return reply(prev.status, prev.body);
  }
  const res = await run();
  if (res.status < 500) {
    const body = await res.clone().json().catch(() => null);
    await kv.set(store, { status: res.status, body, bodyHash }, { ttlSec: 24 * 3600 }).catch(() => {});
  }
  return res;
}

// ---- Settings ----
export function settingsBody(doc) {
  return {
    version: doc.version,
    updatedAt: doc.updatedAt,
    updatedBy: doc.updatedBy,
    settings: {
      ipWhitelist: doc.settings?.ipWhitelist || [],
      posters: doc.settings?.posters || [],
      adminEmails: doc.settings?.adminEmails || [], // v1.1 draft
      allowedMailDomains: doc.settings?.allowedMailDomains || [], // v1.1 draft
      hostContacts: doc.settings?.hostContacts || [], // v1.1 draft
      venue: doc.settings?.venue || null, // v1.1 draft: shift profiles per room per weekday, pushed by OS
      gameMinutes: doc.settings?.gameMinutes || null, // v1.1 draft: official game length per room (later from Ms Adler)
      staticTexts: doc.staticTexts || {}, // A.14: texts OS owns (noticeRules) plus the cockpit's own text keys
    },
    rooms: roomCatalog(),
  };
}

export function validateSettings(s) {
  const errors = [];
  const err = (path, message) => errors.push({ path, message });
  if (!s || typeof s !== 'object') { err('settings', 'Must be an object'); return { errors }; }
  const out = { ipWhitelist: [], posters: [] };
  if (!Array.isArray(s.ipWhitelist)) err('ipWhitelist', 'Must be a list');
  else {
    if (!s.ipWhitelist.length) err('ipWhitelist', 'Must not be empty (an empty whitelist locks out every room computer)');
    const seen = new Set();
    s.ipWhitelist.forEach((e, i) => {
      const ip = typeof e?.ip === 'string' ? e.ip.trim() : '';
      const v = isIP(ip);
      if (!v) return err(`ipWhitelist[${i}].ip`, 'Not a valid IPv4 or IPv6 address');
      const canon = v === 6 ? ip.toLowerCase() : ip;
      if (seen.has(canon)) return err(`ipWhitelist[${i}].ip`, 'Duplicate address');
      seen.add(canon);
      const label = e.label == null ? '' : e.label;
      if (typeof label !== 'string' || label.length > 60) return err(`ipWhitelist[${i}].label`, 'At most 60 characters');
      out.ipWhitelist.push({ ip: canon, label });
    });
  }
  if (!Array.isArray(s.posters)) err('posters', 'Must be a list');
  else {
    const ids = new Set();
    s.posters.forEach((p, i) => {
      const at = `posters[${i}]`;
      if (!Number.isSafeInteger(p?.telegramUserId) || p.telegramUserId <= 0) return err(`${at}.telegramUserId`, 'Must be a positive integer');
      if (ids.has(p.telegramUserId)) return err(`${at}.telegramUserId`, 'Duplicate Telegram user');
      ids.add(p.telegramUserId);
      if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 60) return err(`${at}.name`, '1 to 60 characters');
      if (!['captain', 'customer_service', 'management'].includes(p.role)) return err(`${at}.role`, 'Must be captain, customer_service or management');
      if (!Array.isArray(p.rooms)) return err(`${at}.rooms`, 'Must be a list');
      if (p.role === 'captain' && !p.rooms.length) return err(`${at}.rooms`, 'A captain needs at least one room');
      if (p.role !== 'captain' && p.rooms.length) return err(`${at}.rooms`, 'Must be empty for this role');
      const bad = p.rooms.find((r) => !ROOM_IDS.includes(r));
      if (bad) return err(`${at}.rooms`, `Unknown room id: ${String(bad).slice(0, 30)}`);
      out.posters.push({ telegramUserId: p.telegramUserId, name: p.name.trim(), role: p.role, rooms: [...new Set(p.rooms)] });
    });
  }
  // v1.1 draft: optional; omitted = keep the current list.
  const emailRe = /^[^\s@<>()",;:]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;
  if (s.adminEmails !== undefined) {
    if (!Array.isArray(s.adminEmails)) err('adminEmails', 'Must be a list');
    else {
      out.adminEmails = [];
      s.adminEmails.forEach((e, i) => {
        const v = typeof e === 'string' ? e.trim().toLowerCase() : '';
        if (!emailRe.test(v) || v.length > 254) return err(`adminEmails[${i}]`, 'Not a valid e-mail address');
        if (out.adminEmails.includes(v)) return err(`adminEmails[${i}]`, 'Duplicate address');
        out.adminEmails.push(v);
      });
    }
  }
  if (s.allowedMailDomains !== undefined) {
    if (!Array.isArray(s.allowedMailDomains)) err('allowedMailDomains', 'Must be a list (empty = any domain)');
    else {
      out.allowedMailDomains = [];
      s.allowedMailDomains.forEach((d, i) => {
        const v = typeof d === 'string' ? d.trim().toLowerCase() : '';
        if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(v)) return err(`allowedMailDomains[${i}]`, 'Not a valid domain');
        if (!out.allowedMailDomains.includes(v)) out.allowedMailDomains.push(v);
      });
    }
  }
  if (s.hostContacts !== undefined) {
    if (!Array.isArray(s.hostContacts)) err('hostContacts', 'Must be a list');
    else {
      out.hostContacts = [];
      const seen = new Set();
      s.hostContacts.forEach((c, i) => {
        const at = `hostContacts[${i}]`;
        if (!Number.isSafeInteger(c?.l1ndaEmployeeId) || c.l1ndaEmployeeId <= 0) return err(`${at}.l1ndaEmployeeId`, 'Must be a positive integer');
        if (seen.has(c.l1ndaEmployeeId)) return err(`${at}.l1ndaEmployeeId`, 'Duplicate employee');
        seen.add(c.l1ndaEmployeeId);
        if (!Number.isSafeInteger(c.telegramUserId) || c.telegramUserId <= 0) return err(`${at}.telegramUserId`, 'Must be a positive integer');
        if (typeof c.name !== 'string' || !c.name.trim() || c.name.length > 60) return err(`${at}.name`, '1 to 60 characters');
        out.hostContacts.push({ l1ndaEmployeeId: c.l1ndaEmployeeId, telegramUserId: c.telegramUserId, name: c.name.trim() });
      });
    }
  }
  if (s.venue === null) out.venue = null; // contract A.12: null = back to the cockpit default
  else if (s.venue !== undefined) {
    const v = s.venue;
    const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (typeof v !== 'object' || !Array.isArray(v.shiftProfiles) || typeof v.roster !== 'object' || !v.roster) err('venue', 'Must have shiftProfiles and roster');
    else {
      const ids = new Set();
      v.shiftProfiles.forEach((p, i) => {
        if (typeof p?.id !== 'string' || !p.id || ids.has(p.id)) return err(`venue.shiftProfiles[${i}].id`, 'Unique id required');
        ids.add(p.id);
        if (!Array.isArray(p.starts) || !p.starts.length || p.starts.some((x, k) => !hhmm.test(x) || (k && x <= p.starts[k - 1]))) err(`venue.shiftProfiles[${i}].starts`, 'HH:MM, strictly ascending, at least one');
      });
      for (const [ev, room] of Object.entries(v.roster)) {
        if (!/^\d+$/.test(ev)) { err(`venue.roster.${ev}`, 'Key must be a Quinbook event id'); continue; }
        if (!Array.isArray(room?.days) || room.days.length !== 7 || room.days.some((d) => !ids.has(d))) err(`venue.roster.${ev}.days`, 'Seven known profile ids, Monday first');
      }
      if (!errors.some((e) => e.path.startsWith('venue'))) out.venue = { shiftProfiles: v.shiftProfiles, roster: v.roster };
    }
  }
  if (s.gameMinutes !== undefined) {
    const g = s.gameMinutes;
    if (g === null) out.gameMinutes = null;
    else if (typeof g !== 'object' || Array.isArray(g)) err('gameMinutes', 'Must be an object of room id to minutes, or null');
    else {
      for (const [k, v] of Object.entries(g)) {
        if (!ROOM_IDS.includes(k)) err(`gameMinutes.${String(k).slice(0, 30)}`, 'Unknown room id');
        else if (!Number.isInteger(v) || v < 15 || v > 240) err(`gameMinutes.${k}`, 'Whole minutes, 15 to 240');
      }
      if (!errors.some((e) => e.path.startsWith('gameMinutes'))) out.gameMinutes = { ...g };
    }
  }
  if (s.staticTexts !== undefined) {
    const r = validateStaticTexts(s.staticTexts);
    errors.push(...r.errors);
    if (!r.errors.length) out.staticTexts = r.value;
  }
  return { errors, value: out };
}

// A.14: staticTexts is merged per key on PUT (keys sent replace, keys left out stay). Known keys only.
const LIMITED = (v, max) => typeof v === 'string' && v.length <= max;
export function validateStaticTexts(st) {
  const errors = [];
  const err = (path, message) => errors.push({ path: `staticTexts${path}`, message });
  if (!st || typeof st !== 'object' || Array.isArray(st)) { err('', 'Must be an object'); return { errors, value: {} }; }
  const value = {};
  for (const [k, v] of Object.entries(st)) {
    if (k === 'noticeRules') {
      if (!v || typeof v !== 'object') { err('.noticeRules', 'Must be { version, text }'); continue; }
      if (!Number.isInteger(v.version) || v.version < 1) err('.noticeRules.version', 'Positive integer');
      if (typeof v.text !== 'string' || !v.text.trim() || v.text.length > 4000) err('.noticeRules.text', '1 to 4000 characters');
      value.noticeRules = { version: v.version, text: typeof v.text === 'string' ? v.text : '' };
    } else if (k === 'openingMessage') {
      if (!v || typeof v !== 'object' || Object.keys(v).some((l) => !['nl', 'en'].includes(l)) || Object.values(v).some((x) => !LIMITED(x, 600))) err('.openingMessage', '{ nl?, en? }, each at most 600 characters');
      else value.openingMessage = { ...v };
    } else if (k === 'language') {
      if (v !== null && !['nl', 'en'].includes(v)) err('.language', 'nl, en or null');
      else value.language = v;
    } else if (k === 'onCall') {
      if (v !== null && !LIMITED(v, 500)) err('.onCall', 'Text up to 500 characters, or null');
      else value.onCall = v;
    } else if (k === 'contacts') {
      const r = validateContacts(v);
      errors.push(...r.errors.map((e) => ({ path: e.path, message: e.message })));
      if (!r.errors.length) value.contacts = r.value;
    } else if (k === 'contactsUrl') {
      if (v === null || v === '') value.contactsUrl = null;
      else if (!validTrelloUrl(v)) err('.contactsUrl', 'https://trello.com/... link up to 500 characters, or null');
      else value.contactsUrl = v;
    } else if (k === 'captains') {
      if (!v || typeof v !== 'object' || Object.entries(v).some(([r, n]) => !ROOM_IDS.includes(r) || !LIMITED(n, 60))) err('.captains', 'Room id to name (up to 60 characters)');
      else value.captains = { ...v };
    } else err(`.${String(k).slice(0, 30)}`, 'Unknown key');
  }
  return { errors, value };
}

async function noticeCall(fn) {
  try { return await fn(); } catch (e) {
    if (!(e instanceof NoticeError)) throw e;
    const status = { not_found: 404, not_editable: 409, validation_failed: 422 }[e.code] || 400;
    return fail(status, e.code, e.message, e.details);
  }
}

// ---- Router ----
// Every non-2xx answer leaves one log line (no bodies, no secrets) so OS-side errors can be traced here.
export async function handleAdmin(request, route, deps = {}) {
  const res = await handleAdminInner(request, route, deps);
  if (res.status >= 300) {
    const err = await res.clone().json().then((j) => j?.error).catch(() => null);
    let path = '';
    try { path = new URL(request.url).pathname; } catch { /* keep empty */ }
    const reason = err ? `${err.code}: ${err.message || ''}`.slice(0, 100) : '';
    console.error(JSON.stringify({ integration: 'admin', method: request.method, path, status: res.status, reason }));
  }
  return res;
}

async function handleAdminInner(request, route, deps = {}) {
  const env = deps.env || process.env;
  const kv = deps.kv || getKv();
  const now = deps.now || Date.now();
  try {
    const rawBody = ['PUT', 'POST', 'PATCH', 'DELETE'].includes(request.method) ? await request.text() : '';
    const auth = await verify(request, rawBody, { env, kv, nowSec: Math.floor(now / 1000) });
    if (auth instanceof Response) return auth;
    const url = new URL(request.url);
    const m = request.method;

    if (route === 'notices' && m === 'GET') {
      const status = url.searchParams.get('status') ?? 'active';
      const limitRaw = url.searchParams.get('limit') ?? '50';
      const limit = Number(limitRaw);
      if (!['active', 'all'].includes(status) || !/^\d+$/.test(limitRaw) || limit < 1 || limit > 200) {
        return fail(400, 'bad_request', 'status must be active or all; limit 1 to 200.');
      }
      const notices = (await listNotices({ status, limit }, { kv, now }));
      return reply(200, { notices, fetchedAt: new Date(now).toISOString() });
    }

    // v1.1 draft: OS creates and edits notices.
    if (route === 'notices' && m === 'POST') {
      let body;
      try { body = JSON.parse(rawBody); } catch { return fail(400, 'bad_request', 'Body is not valid JSON.'); }
      return await idempotent(request, rawBody, kv, () => noticeCall(async () => reply(201, {
        notice: await createNotice({ ...body, source: body?.source || 'os', postedBy: { email: auth.actor } }, { kv, now }),
      })));
    }

    if (route === 'notice' && m === 'PATCH') {
      let body;
      try { body = JSON.parse(rawBody); } catch { return fail(400, 'bad_request', 'Body is not valid JSON.'); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'bad_request', 'Body must be an object.');
      const unknown = Object.keys(body).filter((k) => !['text', 'detail', 'rooms', 'priority', 'startAt', 'endAt'].includes(k));
      if (unknown.length) return fail(422, 'validation_failed', 'Notice is not valid.', { errors: unknown.map((k) => ({ path: k, message: 'Cannot be changed' })) });
      const id = decodeURIComponent(url.pathname.split('/').pop() || '');
      return await idempotent(request, rawBody, kv, () => noticeCall(async () => reply(200, {
        notice: await updateNotice(id, body, auth.actor, { kv, now }),
      })));
    }

    if (route === 'notice' && m === 'DELETE') {
      const id = decodeURIComponent(url.pathname.split('/').pop() || '');
      return await idempotent(request, rawBody, kv, async () => {
        const n = await deleteNotice(id, auth.actor, { kv, now });
        if (!n) return fail(404, 'not_found', 'Unknown notice.');
        return reply(200, { notice: n });
      });
    }

    if (route === 'settings' && m === 'GET') {
      return reply(200, settingsBody(await (deps.readSettings || readSettings)({ env, maxAgeMs: 0, kv })));
    }

    if (route === 'settings' && m === 'PUT') {
      let body;
      try { body = JSON.parse(rawBody); } catch { return fail(400, 'bad_request', 'Body is not valid JSON.'); }
      return await idempotent(request, rawBody, kv, async () => {
        const current = await (deps.readSettings || readSettings)({ env, maxAgeMs: 0, kv });
        if (!Number.isInteger(body?.version)) return fail(400, 'bad_request', 'version (integer) is required.');
        if (body.version !== current.version) {
          return fail(409, 'version_conflict', `Settings changed since version ${body.version}.`, { current: settingsBody(current) });
        }
        const { errors, value } = validateSettings(body.settings);
        if (errors.length) return fail(422, 'validation_failed', 'Settings are not valid.', { errors });
        const { staticTexts, ...rest } = value;
        const next = {
          ...current,
          version: current.version + 1,
          updatedAt: new Date(now).toISOString(),
          updatedBy: auth.actor,
          settings: { ...current.settings, ...rest },
          staticTexts: staticTexts ? { ...(current.staticTexts || {}), ...staticTexts } : current.staticTexts,
        };
        await (deps.writeSettings || writeSettingsDoc)(next, { env, kv });
        return reply(200, settingsBody(next));
      });
    }

    // v1.2 draft (A.15): game messages per room, own Edge Config key, optimistic locking like settings.
    if (route === 'game-messages' && m === 'GET') {
      return reply(200, gameBody(await (deps.readGameMessages || readGameMessages)({ env, maxAgeMs: 0, kv })));
    }
    if (route === 'game-messages' && m === 'PUT') {
      let body;
      try { body = JSON.parse(rawBody); } catch { return fail(400, 'bad_request', 'Body is not valid JSON.'); }
      return await idempotent(request, rawBody, kv, async () => {
        const current = await (deps.readGameMessages || readGameMessages)({ env, maxAgeMs: 0, kv });
        if (!Number.isInteger(body?.version)) return fail(400, 'bad_request', 'version (integer) is required.');
        if (body.version !== current.version) {
          return fail(409, 'version_conflict', `Game messages changed since version ${body.version}.`, { current: gameBody(current) });
        }
        const { errors, value } = validateGameMessages(body.gameMessages);
        if (errors.length) return fail(422, 'validation_failed', 'Game messages are not valid.', { errors });
        const next = { version: current.version + 1, updatedAt: new Date(now).toISOString(), updatedBy: auth.actor, gameMessages: value, source: 'stored' };
        await (deps.writeEdgeItem || writeEdgeItem)(GAME_KEY, next, { env });
        await rememberGameMessages(next, { kv, env });
        return reply(200, gameBody(next));
      });
    }

    if (route === 'integrations' && m === 'GET') {
      return reply(200, { integrations: await readStatuses({ kv }), checkedAt: new Date(now).toISOString() });
    }

    return fail(404, 'not_found', 'No such admin route.');
  } catch (e) {
    if (e?.code === 'edge_config_write' && route === 'game-messages') {
      // The upsert was refused or failed: Edge Config keeps the previous document, so nothing changed.
      const full = [400, 403, 413].includes(e.status) ? ' The store may be full (Vercel plan limit); try shorter texts.' : '';
      return fail(503, 'settings_write_failed', `Game messages could not be saved (Edge Config ${e.status || 'unreachable'}). Nothing changed; the previous texts stay live.${full}`, {}, { 'Retry-After': '5' });
    }
    if (e?.code === 'edge_config_write') {
      return fail(503, 'settings_write_failed', `Settings could not be saved (Edge Config ${e.status || 'unreachable'}). Try again shortly.`, {}, { 'Retry-After': '5' });
    }
    console.error(JSON.stringify({ integration: 'admin', step: 'exception', error: sanitizeError(String(e?.message || e)).slice(0, 100) }));
    return fail(500, 'internal', 'Internal error.');
  }
}
