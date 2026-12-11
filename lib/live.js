// Live call state for the host desk (backlog B2, Rik 2026-12-11): which desk calls are ringing right now.
// Set on a Voys "ringing" event, cleared on "in-progress" or "ended". Each entry lives at most RING_TTL_SEC after
// its last ringing event, so a lost "ended" event cannot leave the page ringing.
//   live:ring:<call_id>  { number|null, startedAt }   TTL 2 min
//   live:ring            sorted set of call ids (cleaned on read)
// GET /api/live reads only this: no Quinbook or L1nda calls. A first name is added only when today's bookings are
// already in this instance's Quinbook cache.
import { getKv } from './kv.js';
import { samePhone } from './phone.js';
import { formatPhone } from './quinbook.js';

export const RING_TTL_SEC = 120;
const IDX = 'live:ring';
const key = (id) => `live:ring:${id}`;

export async function markRinging(kv, id, number, at) {
  const cur = await kv.get(key(id));
  await kv.set(key(id), { number: number || null, startedAt: cur?.startedAt || at }, { ttlSec: RING_TTL_SEC });
  if (!cur) await kv.zadd(IDX, Date.parse(at) || Date.now(), String(id));
}

export async function clearRinging(kv, id) {
  await kv.del(key(id));
  await kv.zrem(IDX, String(id));
}

export async function listRinging({ kv = getKv() } = {}) {
  const ids = await kv.zrange(IDX);
  if (!ids.length) return [];
  const vals = await kv.mget(ids.map(key));
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    if (vals[i]) out.push(vals[i]);
    else await kv.zrem(IDX, ids[i]);
  }
  return out.sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
}

// Payload for the page: display number and, when cached rows already match, the booker's first name.
export function liveView(ringing, cachedRows) {
  return ringing.map((r) => {
    const m = r.number && cachedRows ? cachedRows.find((b) => b.phone && samePhone(b.phone, r.number)) : null;
    return { number: r.number ? formatPhone(`00${r.number.slice(1)}`) : null, startedAt: r.startedAt, firstName: m?.firstName || null };
  });
}
