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

// Our own phones that ring for a call (Voys destination.target / targets): account number and name only, never a
// phone number (a target can be a forward to a personal mobile). These are Sherlocked devices, not customer data.
export function phoneTargets(dest) {
  const list = [].concat(dest?.targets || [], dest?.target || []).filter((t) => t && typeof t === 'object');
  const out = new Set();
  for (const t of list) for (const v of [t.account_number, t.name]) if (v != null && String(v).trim()) out.add(String(v).trim());
  return [...out];
}

// Which room's phone is which (Rik, 2026-12-11: a call lights up only in the room whose phone rings).
// env HOST_DESK_PHONES = "vault=<account or name>|<other>,architect=<...>" (case-insensitive match). One phone may serve
// several rooms: "vault=202,architect=202,alchemist=203" (Rik, 2026-12-14).
// Empty: not configured yet, every room shows the call.
export function phoneRooms(env = process.env) {
  const map = new Map();
  for (const part of String(env.HOST_DESK_PHONES || '').split(',')) {
    const [room, ids] = part.split('=');
    if (!room || !ids) continue;
    for (const id of ids.split('|')) {
      const k = id.trim().toLowerCase();
      if (!k) continue;
      if (!map.has(k)) map.set(k, new Set());
      map.get(k).add(room.trim()); // one phone can serve several rooms (202 = Vault and Architect)
    }
  }
  return map;
}

export function roomsFor(targets, map) {
  return [...new Set((targets || []).flatMap((t) => [...(map.get(String(t).toLowerCase()) || [])]))];
}

export async function markRinging(kv, id, number, at, targets = []) {
  const cur = await kv.get(key(id));
  const all = [...new Set([...(cur?.targets || []), ...targets])];
  await kv.set(key(id), { number: number || null, startedAt: cur?.startedAt || at, targets: all }, { ttlSec: RING_TTL_SEC });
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
// room: the page's room. With a phone map, only calls ringing on that room's phone; without one, all calls.
export function liveView(ringing, cachedRows, { room = null, map = new Map() } = {}) {
  const mine = map.size && room ? ringing.filter((r) => roomsFor(r.targets, map).includes(room)) : ringing;
  return mine.map((r) => {
    const m = r.number && cachedRows ? cachedRows.find((b) => b.phone && samePhone(b.phone, r.number)) : null;
    return { number: r.number ? formatPhone(`00${r.number.slice(1)}`) : null, startedAt: r.startedAt, firstName: m?.firstName || null };
  });
}
