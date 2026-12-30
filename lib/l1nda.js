// L1nda roster client. Read-only (GET only). Route proven in spike test 3:
//   GET /api/metrics/layers/{layer}/employees/?from=D&to=D&include_shifts=true
// Header: "Authorization: ApiKey <L1NDA_API_KEY>". Rooms are layers (ids in lib/rooms.js).
// Privacy: keep only first name, L1nda employee id, room, start and end. Cost fields, contract and last names are dropped here.
import { ROOMS, L1NDA_RESET_LAYER_ID } from './rooms.js';

const BASE = 'https://sherlocked.l1nda.nl';

export function toShifts(json, room) {
  const emps = json?.data?.employees || [];
  const out = [];
  for (const e of emps) {
    const firstName = e.employee?.first_name ? String(e.employee.first_name).trim() : null;
    const employeeId = Number.isSafeInteger(e.employee?.id) ? e.employee.id : null; // only to look up a Telegram contact
    for (const s of e.shifts || []) {
      if (!s.datetime_from || !s.datetime_to) continue;
      out.push({ room, firstName, employeeId, date: s.date, start: s.datetime_from, end: s.datetime_to });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export function createL1nda({ env = process.env, fetchImpl = fetch, nowMs = () => Date.now(), base = BASE } = {}) {
  const cache = new Map(); // `${layer}|${from}|${to}` -> { at, shifts }

  async function layerShifts(layerId, room, from, to, maxAgeMs) {
    const key = `${layerId}|${from}|${to}`;
    const hit = cache.get(key);
    if (hit && nowMs() - hit.at < maxAgeMs) return { shifts: hit.shifts, fresh: false };
    const headers = env.L1NDA_API_KEY ? { Authorization: `ApiKey ${env.L1NDA_API_KEY}` } : {};
    const res = await fetchImpl(`${base}/api/metrics/layers/${layerId}/employees/?from=${from}&to=${to}&include_shifts=true`,
      { headers, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`L1nda layer HTTP ${res.status}`);
    const shifts = toShifts(await res.json(), room);
    cache.set(key, { at: nowMs(), shifts });
    return { shifts, fresh: true };
  }

  // Shifts for the given rooms (plus the reset layer) from `from` to `to` (inclusive dates).
  // 2 minute cache per instance (2026-12-20: with 10 minutes two instances showed different rosters after a change).
  // The returned list carries a non-enumerable `fresh` flag: true when any layer was fetched now (for logging).
  async function shiftsFor(roomIds, from, to, { maxAgeMs = 2 * 60_000 } = {}) {
    const jobs = roomIds.map((r) => layerShifts(ROOMS[r].l1ndaLayerId, r, from, to, maxAgeMs));
    jobs.push(layerShifts(L1NDA_RESET_LAYER_ID, 'reset', from, to, maxAgeMs));
    const parts = await Promise.all(jobs);
    const out = parts.flatMap((p) => p.shifts);
    Object.defineProperty(out, 'fresh', { value: parts.some((p) => p.fresh), enumerable: false });
    return out;
  }

  return { shiftsFor };
}

let shared = null;
export function getL1nda() { return (shared ||= createL1nda()); }
