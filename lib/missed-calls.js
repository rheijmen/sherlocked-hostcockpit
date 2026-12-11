// Missed calls to the host desk (MVP element 14), from Voys call notifications (spike test 4).
//
// Rule (proven on live data 2026-12-10/11): a call is missed when it is inbound, dialled to a host desk
// number (env HOST_DESK_NUMBERS), reaches status "ended", and no "in-progress" event was seen for that
// call_id, whatever the reason. Calls that go to voicemail or a closed-hours message end "completed"
// without an in-progress, so they count as missed.
//
// Storage (Upstash KV, 48 h TTL), minimal:
//   vcall:<call_id>   { a: answered?, at: first event time }  call state, desk calls only
//   missed:<call_id>  { callId, at, number, reason }          number is E.164 or null (withheld)
//   missed:index      sorted set of call_ids by time
// Events for other numbers are dropped on arrival, unread and unstored. No caller names, no targets,
// no recordings. Booking matches are made at display time from live Quinbook data; nothing is copied.
import { getKv } from './kv.js';
import { normalisePhone, samePhone } from './phone.js';

export const MISSED_TTL_SEC = 48 * 3600;
const INDEX = 'missed:index';
const norm = (s) => String(s || '').toLowerCase().replace(/[\s_]+/g, '-');

export function deskNumbers(env = process.env) {
  return String(env.HOST_DESK_NUMBERS || '').split(',').map((s) => normalisePhone(s)).filter(Boolean);
}

// Withheld callers: Voys sends no usable number. Anything without 8+ digits counts as withheld.
export function callerNumber(p) {
  return normalisePhone(p?.caller?.number) || null;
}

// Handle one Voys event. Returns a short verdict for logs (never a number).
export async function ingestVoysEvent(p, { kv = getKv(), desks = deskNumbers() } = {}) {
  if (!p || typeof p !== 'object' || !p.call_id) return 'ignored:shape';
  const status = norm(p.status);
  if (!['created', 'ringing', 'in-progress', 'ended'].includes(status)) return `ignored:${status || 'none'}`;
  if (norm(p.direction) !== 'inbound') return 'ignored:direction';
  const dialled = normalisePhone(p.destination?.number);
  if (!desks.length || !dialled || !desks.includes(dialled)) return 'ignored:not-desk';

  const key = `vcall:${p.call_id}`;
  const cur = (await kv.get(key)) || { a: false, at: p.timestamp || new Date().toISOString() };
  if (status === 'in-progress') {
    cur.a = true;
    await kv.set(key, cur, { ttlSec: MISSED_TTL_SEC });
    // Same number called back and was answered: its earlier missed calls are handled.
    const cleared = await clearMissedFor(callerNumber(p), { kv });
    return cleared ? `answered:cleared-${cleared}` : 'answered';
  }
  if (status !== 'ended') {
    await kv.set(key, cur, { ttlSec: MISSED_TTL_SEC });
    return `seen:${status}`;
  }
  await kv.del(key);
  if (cur.a) return 'ended:answered';
  const rec = { callId: String(p.call_id), at: cur.at, number: callerNumber(p), reason: norm(p.reason) || null };
  await kv.set(`missed:${rec.callId}`, rec, { ttlSec: MISSED_TTL_SEC });
  await kv.zadd(INDEX, Date.parse(rec.at) || Date.now(), rec.callId);
  return 'missed';
}

async function clearMissedFor(number, { kv }) {
  if (!number) return 0;
  const list = await listMissed({ kv, maxAgeMs: MISSED_TTL_SEC * 1000 });
  let n = 0;
  for (const m of list) {
    if (m.number && samePhone(m.number, number)) { await kv.del(`missed:${m.callId}`); await kv.zrem(INDEX, m.callId); n++; }
  }
  return n;
}

// Missed calls, newest first, no older than maxAgeMs. Expired records are dropped from the index.
export async function listMissed({ kv = getKv(), now = Date.now(), maxAgeMs = 24 * 3600e3 } = {}) {
  const ids = await kv.zrange(INDEX);
  if (!ids.length) return [];
  const recs = await kv.mget(ids.map((id) => `missed:${id}`));
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    const r = recs[i];
    if (!r) { await kv.zrem(INDEX, ids[i]).catch(() => {}); continue; }
    if (now - Date.parse(r.at) <= maxAgeMs) out.push(r);
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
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
  const secret = env.VOYS_WEBHOOK_SECRET;
  const given = decodeURIComponent(new URL(request.url).pathname.split('/').filter(Boolean).pop() || '');
  if (!secret || secret.length < 24) { log(503, 'secret_not_configured'); return new Response('not configured', { status: 503 }); }
  if (!safeEqual(given, secret)) { log(404, 'bad_secret'); return new Response('not found', { status: 404 }); }
  if (request.method !== 'POST') { log(405, 'method'); return new Response('method not allowed', { status: 405, headers: { Allow: 'POST' } }); }
  if (!ipInCidrs(ip, voysCidrs(env))) { log(403, 'source_ip'); return new Response('forbidden', { status: 403 }); }
  const p = await request.json().catch(() => null);
  if (!p) { log(400, 'bad_json'); return new Response('bad request', { status: 400 }); }
  try {
    const verdict = await ingestVoysEvent(p, { kv, desks: deskNumbers(env) });
    if (verdict === 'missed' || verdict.startsWith('answered')) console.log(JSON.stringify({ integration: 'voys', step: verdict }));
    if (record) await record(true);
    return new Response('ok');
  } catch (e) {
    log(500, 'store_failed');
    if (record) await record(false, 'store failed');
    return new Response('error', { status: 500 });
  }
}
