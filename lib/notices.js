// Notices store (element 13). Short-lived by design:
// a normal notice expires 48 h after posting, a fault stays until cleared with a 14-day cap (briefing decision 10).
// Records are kept 24 h past expiry so OS can show recent history (status=all), then the store drops them.
//
// SEAM: createNotice() is the one entry point for new notices. Whether they come from the Telegram bot,
// from OS, or both is still open; whichever route is chosen calls createNotice() after its own rules.
import { getKv } from './kv.js';
import { ROOM_IDS } from './rooms.js';

export const NOTICE_TTL_MS = 48 * 3600 * 1000;
export const FAULT_MAX_MS = 14 * 24 * 3600 * 1000;
const KEEP_AFTER_MS = 24 * 3600 * 1000;
const INDEX = 'ntc:index';

function newId() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return `ntc_${[...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 12).toUpperCase()}`;
}

export function statusOf(n, nowMs) {
  if (n.deletedAt) return 'deleted';
  if (n.expiresAt && Date.parse(n.expiresAt) <= nowMs) return 'expired';
  return 'active';
}

function present(n, nowMs) {
  return {
    id: n.id, text: n.text, rooms: n.rooms, postedBy: n.postedBy, postedAt: n.postedAt,
    expiresAt: n.expiresAt, status: statusOf(n, nowMs), deletedAt: n.deletedAt || null, deletedBy: n.deletedBy || null,
    kind: n.kind,
  };
}

export async function createNotice({ text, rooms = [], postedBy = null, kind = 'notice', expiresAt = null },
  { kv = getKv(), now = Date.now() } = {}) {
  const t = String(text || '').trim();
  if (!t) throw new Error('empty notice');
  const bad = rooms.filter((r) => !ROOM_IDS.includes(r));
  if (bad.length) throw new Error(`unknown room: ${bad.join(', ')}`);
  const cap = now + (kind === 'fault' ? FAULT_MAX_MS : NOTICE_TTL_MS);
  const exp = Math.min(expiresAt ? Date.parse(expiresAt) : cap, cap);
  const n = {
    id: newId(), text: t.slice(0, 200), rooms: [...new Set(rooms)], postedBy, kind,
    postedAt: new Date(now).toISOString(), expiresAt: new Date(exp).toISOString(), deletedAt: null, deletedBy: null,
  };
  await kv.set(`ntc:${n.id}`, n, { ttlSec: (exp - now + KEEP_AFTER_MS) / 1000 });
  await kv.zadd(INDEX, now, n.id);
  return present(n, now);
}

async function loadAll(kv) {
  const ids = await kv.zrange(INDEX);
  const recs = await kv.mget(ids.map((id) => `ntc:${id}`));
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    if (recs[i]) out.push(recs[i]);
    else await kv.zrem(INDEX, ids[i]).catch(() => {}); // dropped by the store's expiry
  }
  return out;
}

export async function listNotices({ status = 'active', limit = 50 } = {}, { kv = getKv(), now = Date.now() } = {}) {
  return (await loadAll(kv))
    .map((n) => present(n, now))
    .filter((n) => status === 'all' || n.status === 'active')
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt))
    .slice(0, limit);
}

// Active notices for a page showing these rooms. A notice with rooms [] is for all rooms.
export async function noticesForRooms(roomIds, opts = {}) {
  return (await listNotices({ status: 'active', limit: 200 }, opts))
    .filter((n) => n.rooms.length === 0 || n.rooms.some((r) => roomIds.includes(r)))
    .sort((a, b) => ((b.kind === 'fault') - (a.kind === 'fault')) || b.postedAt.localeCompare(a.postedAt)); // faults first
}

// Soft delete. Deleting an already deleted notice is a success with the same record (contract A.3).
export async function deleteNotice(id, deletedBy, { kv = getKv(), now = Date.now() } = {}) {
  const key = `ntc:${id}`;
  const n = await kv.get(key);
  if (!n) return null;
  if (!n.deletedAt) {
    n.deletedAt = new Date(now).toISOString();
    n.deletedBy = deletedBy;
    await kv.set(key, n, { ttlSec: KEEP_AFTER_MS / 1000 });
  }
  return present(n, now);
}
