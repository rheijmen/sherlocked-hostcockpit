// Host desk hotline (MVP element 14, decision 17): inbound calls to the desk number and voicemails, 48 h.
// Calls come from Voys call notifications (spike test 4); voicemails from Make (POST /api/voicemail/<secret>).
//
// Call rule (proven on live data 2026-12-10/11, refined 2026-12-11 with Rik's dial plan): an inbound call to a host
// desk number (env HOST_DESK_NUMBERS) that reaches "ended" is ANSWERED when an "in-progress" event was seen for its
// call_id, MISSED when at least one "ringing" event was seen but no in-progress (whatever the reason; voicemail
// ends "completed"), and NOT STORED when no phone ever rang (IVR announcement options, out-of-hours message).
// Who answered is never stored. A missed call followed by an answered call from the same number stays
// visible, marked calledBack.
//
// Storage (Upstash KV, 48 h TTL), minimal:
//   vcall:<call_id>      { a: answered?, at }                        call state while a desk call runs
//   hl:call:<call_id>    { kind:'call', id, at, number|null, status, reason, calledBack? }
//   hl:vm:<id>           { kind:'voicemail', id, at, number|null, transcript }
//   hl:index             sorted set of "call:<id>" / "vm:<id>" by time
// Events for other numbers are dropped on arrival, unread and unstored. No caller names, no targets,
// no recordings, no e-mails. Booking matches are made at display time from live Quinbook data.
import { getKv } from './kv.js';
import { normalisePhone, samePhone } from './phone.js';
import { markRinging, clearRinging, phoneTargets } from './live.js';

export const HOTLINE_TTL_SEC = 48 * 3600;
export const MISSED_TTL_SEC = HOTLINE_TTL_SEC; // old name, kept for callers
const INDEX = 'hl:index';
const norm = (s) => String(s || '').toLowerCase().replace(/[\s_]+/g, '-');
const ttlLeft = (at, now = Date.now()) => Math.min(HOTLINE_TTL_SEC, Math.max(60, Math.floor(HOTLINE_TTL_SEC - (now - Date.parse(at)) / 1000)));

export function deskNumbers(env = process.env) {
  return String(env.HOST_DESK_NUMBERS || '').split(',').map((s) => normalisePhone(s)).filter(Boolean);
}

// Withheld callers: Voys sends no usable number. Anything without 8+ digits counts as withheld.
export function callerNumber(p) {
  return normalisePhone(p?.caller?.number) || null;
}

async function putEntry(kv, member, rec) {
  await kv.set(`hl:${member}`, rec, { ttlSec: ttlLeft(rec.at) });
  await kv.zadd(INDEX, Date.parse(rec.at) || Date.now(), member);
}

// Handle one Voys event. Returns a short verdict for logs (never a number).
export async function ingestVoysEvent(p, { kv = getKv(), desks = deskNumbers() } = {}) {
  if (!p || typeof p !== 'object' || !p.call_id) return 'ignored:shape';
  const status = norm(p.status);
  if (!['created', 'ringing', 'in-progress', 'ended'].includes(status)) return `ignored:${status || 'none'}`;
  const dir = norm(p.direction);
  if (dir === 'outbound') return ingestOutbound(p, status, { kv, desks });
  if (dir !== 'inbound') return 'ignored:direction';
  const dialled = normalisePhone(p.destination?.number);
  if (!desks.length || !dialled || !desks.includes(dialled)) return 'ignored:not-desk';

  const key = `vcall:${p.call_id}`;
  const cur = (await kv.get(key)) || { a: false, at: p.timestamp || new Date().toISOString() };
  // Live state for the page (ringing until answered or ended).
  if (status === 'ringing') {
    const targets = phoneTargets(p.destination);
    await markRinging(kv, p.call_id, callerNumber(p), cur.at, targets);
    // Our own phones only (account number / name), so HOST_DESK_PHONES can be filled from a test call.
    console.log(JSON.stringify({ integration: 'voys', step: 'ringing-targets', targets }));
  }
  else if (status === 'in-progress' || status === 'ended') await clearRinging(kv, p.call_id);
  if (status !== 'ended') {
    if (status === 'in-progress') cur.a = true;
    if (status === 'ringing') cur.r = true;
    await kv.set(key, cur, { ttlSec: HOTLINE_TTL_SEC });
    return status === 'in-progress' ? 'answering' : `seen:${status}`;
  }
  await kv.del(key);
  // No phone ever rang (IVR options 3/4/5/"Overig", out-of-hours announcement): nothing to call back, not stored.
  if (!cur.a && !cur.r) return 'ignored:never-rang';
  const rec = { kind: 'call', id: String(p.call_id), at: cur.at, number: callerNumber(p), status: cur.a ? 'answered' : 'missed', reason: norm(p.reason) || null };
  await putEntry(kv, `call:${rec.id}`, rec);
  if (rec.status === 'answered') {
    const n = await markCalledBack(rec, { kv });
    return n ? `answered:called-back-${n}` : 'answered';
  }
  return 'missed';
}

// Outgoing call from the desk (caller = a desk number, Rik 2026-12-11): stored as status "outgoing" ("we called
// back") and it marks that number's earlier missed calls as called back. Whether Voys reports the desk number as
// caller on outbound calls from the Beurs phones is NOT yet seen live; other outbound calls are dropped unread.
async function ingestOutbound(p, status, { kv, desks }) {
  const from = normalisePhone(p.caller?.number);
  if (!desks.length || !from || !desks.includes(from)) return 'ignored:not-desk';
  const key = `vcall:${p.call_id}`;
  const cur = (await kv.get(key)) || { a: false, at: p.timestamp || new Date().toISOString() };
  if (status !== 'ended') {
    if (status === 'in-progress') cur.a = true;
    await kv.set(key, cur, { ttlSec: HOTLINE_TTL_SEC });
    return `seen:out-${status}`;
  }
  await kv.del(key);
  const to = normalisePhone(p.destination?.number);
  if (!to) return 'ignored:no-number';
  const rec = { kind: 'call', id: String(p.call_id), at: cur.at, number: to, status: 'outgoing', reason: norm(p.reason) || null, connected: cur.a };
  await putEntry(kv, `call:${rec.id}`, rec);
  const n = await markCalledBack(rec, { kv });
  return n ? `outgoing:called-back-${n}` : 'outgoing';
}

// An answered call from a number marks that number's earlier missed calls as called back.
async function markCalledBack(answered, { kv }) {
  if (!answered.number) return 0;
  let n = 0;
  for (const e of await listHotline({ kv, now: Date.parse(answered.at) || Date.now(), maxAgeMs: HOTLINE_TTL_SEC * 1000 })) {
    if (e.kind === 'call' && e.status === 'missed' && !e.calledBack && e.number && samePhone(e.number, answered.number) && Date.parse(e.at) < Date.parse(answered.at)) {
      await kv.set(`hl:call:${e.id}`, { ...e, calledBack: true }, { ttlSec: ttlLeft(e.at) });
      n++;
    }
  }
  return n;
}

// Voicemail entry from Make: { at?, number?, transcript }. Returns the stored record.
export const TRANSCRIPT_MAX = 2000;
export async function addVoicemail(input, { kv = getKv(), now = new Date(), id = crypto.randomUUID() } = {}) {
  const transcript = String(input?.transcript ?? '').replace(/\r/g, '').trim().slice(0, TRANSCRIPT_MAX);
  if (!transcript) throw Object.assign(new Error('transcript required'), { status: 400 });
  const atMs = Date.parse(input?.at);
  const at = Number.isFinite(atMs) && atMs <= now.getTime() + 5 * 60e3 && atMs > now.getTime() - HOTLINE_TTL_SEC * 1000 ? new Date(atMs).toISOString() : now.toISOString();
  const rec = { kind: 'voicemail', id: String(id), at, number: normalisePhone(input?.number) || null, transcript };
  await putEntry(kv, `vm:${rec.id}`, rec);
  return rec;
}

// Hotline entries (calls and voicemails), newest first, no older than maxAgeMs. Expired ones leave the index.
export async function listHotline({ kv = getKv(), now = Date.now(), maxAgeMs = 24 * 3600e3 } = {}) {
  const members = await kv.zrange(INDEX);
  if (!members.length) return [];
  const recs = await kv.mget(members.map((m) => `hl:${m}`));
  const out = [];
  for (let i = 0; i < members.length; i++) {
    const r = recs[i];
    if (!r) { await kv.zrem(INDEX, members[i]).catch(() => {}); continue; }
    if (now - Date.parse(r.at) <= maxAgeMs) out.push(r);
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}
export const listMissed = listHotline; // old name

// History for one number (person card): its calls and voicemails of the last 48 h.
export async function historyFor(number, { kv = getKv(), now = Date.now() } = {}) {
  if (!normalisePhone(number)) return [];
  return (await listHotline({ kv, now, maxAgeMs: HOTLINE_TTL_SEC * 1000 })).filter((e) => e.number && samePhone(e.number, number));
}

// Source check: Voys call events come from 195.35.114.0/23 (seen live 2026-12-10). Override with VOYS_SOURCE_CIDRS.
export function ipInCidrs(ip, cidrs) {
  const toInt = (s) => { const p = String(s).split('.').map(Number); return p.length === 4 && p.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0 : null; };
  let s = String(ip || '').trim();
  if (s.startsWith('::ffff:')) s = s.slice(7);
  const v = toInt(s);
  if (v == null) return false;
  return cidrs.some((c) => {
    const [base, bits] = c.split('/');
    const b = toInt(base); const n = Number(bits);
    if (b == null || !(n >= 0 && n <= 32)) return false;
    const mask = n === 0 ? 0 : (~0 << (32 - n)) >>> 0;
    return ((v & mask) >>> 0) === ((b & mask) >>> 0);
  });
}
export const VOYS_CIDRS = ['195.35.114.0/23'];
export function voysCidrs(env = process.env) {
  const list = String(env.VOYS_SOURCE_CIDRS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.length ? list : VOYS_CIDRS;
}

// Constant-time string compare (same length check leaks only the length).
export function safeEqual(a, b) {
  const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b));
  if (x.length !== y.length || x.length === 0) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
}

// The webhook: POST /api/voys/<secret>. Exempt from the IP whitelist (lib/access.js); guarded by the
// secret path segment AND the Voys source range. Voys does not sign posts. Logs every non-2xx with a reason
// and never a number or e-mail address.
export async function handleVoysWebhook(request, { env = process.env, ip = '', kv = getKv(), record = null } = {}) {
  const log = (status, reason) => console.log(JSON.stringify({ integration: 'voys', status, reason }));
  const secret = String(env.VOYS_WEBHOOK_SECRET || '').trim(); // a pasted value may carry a space or newline
  const given = decodeURIComponent(new URL(request.url).pathname.split('/').filter(Boolean).pop() || '').trim();
  if (!secret || secret.length < 24) { log(503, 'secret_not_configured'); return new Response('not configured', { status: 503 }); }
  if (!safeEqual(given, secret)) { log(404, 'bad_secret'); return new Response('not found', { status: 404 }); }
  if (request.method !== 'POST') { log(405, 'method'); return new Response('method not allowed', { status: 405, headers: { Allow: 'POST' } }); }
  if (!ipInCidrs(ip, voysCidrs(env))) { log(403, 'source_ip'); return new Response('forbidden', { status: 403 }); }
  const p = await request.json().catch(() => null);
  if (!p) { log(400, 'bad_json'); return new Response('bad request', { status: 400 }); }
  try {
    const verdict = await ingestVoysEvent(p, { kv, desks: deskNumbers(env) });
    if (verdict === 'missed' || verdict.startsWith('answered') || verdict.startsWith('outgoing')) console.log(JSON.stringify({ integration: 'voys', step: verdict }));
    if (record) await record(true);
    return new Response('ok');
  } catch (e) {
    log(500, 'store_failed');
    if (record) await record(false, 'store failed');
    return new Response('error', { status: 500 });
  }
}

// Voicemail intake: POST /api/voicemail/<VOICEMAIL_WEBHOOK_SECRET>, JSON { at?, number?, transcript }.
// Make calls it (route comes later). Exempt from the IP whitelist (Make's servers), guarded by the secret path.
// Never logs the number or the text.
export async function handleVoicemailWebhook(request, { env = process.env, kv = getKv() } = {}) {
  const log = (status, reason) => console.log(JSON.stringify({ integration: 'make', step: 'voicemail', status, reason }));
  const secret = String(env.VOICEMAIL_WEBHOOK_SECRET || '').trim();
  const given = decodeURIComponent(new URL(request.url).pathname.split('/').filter(Boolean).pop() || '').trim();
  if (!secret || secret.length < 24) { log(503, 'secret_not_configured'); return new Response('not configured', { status: 503 }); }
  if (!safeEqual(given, secret)) { log(404, 'bad_secret'); return new Response('not found', { status: 404 }); }
  if (request.method !== 'POST') { log(405, 'method'); return new Response('method not allowed', { status: 405, headers: { Allow: 'POST' } }); }
  const raw = await request.text().catch(() => '');
  if (raw.length > 20000) { log(413, 'too_large'); return new Response('too large', { status: 413 }); }
  let body = null; try { body = JSON.parse(raw); } catch { /* below */ }
  if (!body || typeof body !== 'object') { log(400, 'bad_json'); return new Response('bad request', { status: 400 }); }
  try {
    await addVoicemail(body, { kv });
    console.log(JSON.stringify({ integration: 'make', step: 'voicemail', status: 200 }));
    return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json' } });
  } catch (e) {
    if (e.status === 400) { log(400, 'transcript_required'); return new Response('transcript required', { status: 400 }); }
    log(500, 'store_failed'); return new Response('error', { status: 500 });
  }
}
