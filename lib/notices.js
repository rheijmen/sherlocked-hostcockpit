// Notices store (element 13), one shared list for OS and Telegram (Rik, 2026-12-09: OS first, Telegram second).
// Priority: "fault" (stays until its end or until removed, max 14 days), "high" and "normal" (max 48 h, briefing decision 10).
// A notice can be scheduled (startAt in the future). Records are kept 24 h past their end so OS can show
// recent history (status=all); then the store drops them.
//
// SEAM: createNotice() / updateNotice() are the only entry points. The admin API (OS) calls them now;
// the Telegram webhook will call the same functions after its own rules.
import { getKv } from './kv.js';
import { ROOM_IDS } from './rooms.js';

export const PRIORITIES = ['fault', 'high', 'normal'];
export const SOURCES = ['os', 'telegram'];
export const NORMAL_MAX_MS = 48 * 3600 * 1000;
export const FAULT_MAX_MS = 14 * 24 * 3600 * 1000;
export const MAX_SCHEDULE_AHEAD_MS = 30 * 24 * 3600 * 1000;
export const MAX_TEXT = 200;
export const MAX_DETAIL = 600;
export const MAX_URL = 500;
const KEEP_AFTER_MS = 24 * 3600 * 1000;
const INDEX = 'ntc:index';
const RANK = { fault: 0, high: 1, normal: 2 };

const maxSpan = (priority) => (priority === 'fault' ? FAULT_MAX_MS : NORMAL_MAX_MS);

function newId() {
  const b = crypto.getRandomValues(new Uint8Array(10));
  return `ntc_${[...b].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 12).toUpperCase()}`;
}

export function statusOf(n, nowMs) {
  if (n.deletedAt) return 'deleted';
  if (Date.parse(n.endAt) <= nowMs) return 'expired';
  if (Date.parse(n.startAt) > nowMs) return 'scheduled';
  return 'active';
}

export function present(n, nowMs) {
  return {
    id: n.id, text: n.text, detail: n.detail || null, rooms: n.rooms, priority: n.priority, source: n.source,
    postedBy: n.postedBy, postedAt: n.postedAt, startAt: n.startAt, endAt: n.endAt,
    expiresAt: n.endAt, // v1 name, same value
    status: statusOf(n, nowMs),
    updatedAt: n.updatedAt || null, updatedBy: n.updatedBy || null,
    deletedAt: n.deletedAt || null, deletedBy: n.deletedBy || null,
  };
}

// Validates and normalises fields. `base` is the existing notice for an update.
// Returns { errors: [{path, message}], value }.
export function checkFields(input, { base = null, nowMs }) {
  const errors = [];
  const err = (path, message) => errors.push({ path, message });
  const has = (k) => input[k] !== undefined;
  const v = {};

  if (!base || has('text')) {
    const t = typeof input.text === 'string' ? input.text.trim().replace(/\s+/g, ' ') : '';
    if (!t) err('text', 'Required, 1 to 200 characters');
    else if (t.length > MAX_TEXT) err('text', 'At most 200 characters');
    v.text = t;
  }
  if (!base || has('rooms')) {
    const r = input.rooms ?? [];
    if (!Array.isArray(r)) err('rooms', 'Must be a list (empty = all rooms)');
    else {
      const bad = r.find((x) => !ROOM_IDS.includes(x));
      if (bad !== undefined) err('rooms', `Unknown room id: ${String(bad).slice(0, 30)}`);
      v.rooms = [...new Set(r)];
    }
  }
  if (!base || has('priority')) {
    const p = input.priority ?? 'normal';
    if (!PRIORITIES.includes(p)) err('priority', 'Must be fault, high or normal');
    v.priority = p;
  }
  if (!base && has('source') && !SOURCES.includes(input.source)) err('source', 'Must be os or telegram');
  // Detail (decision 23, A.16): short text plus an optional https link, shown when the host taps the notice.
  if (has('detail')) {
    const d = input.detail;
    if (d === null) v.detail = null;
    else if (!d || typeof d !== 'object' || Array.isArray(d)) err('detail', 'Must be an object { body, url } or null');
    else {
      const body = typeof d.body === 'string' ? d.body.replace(/\r/g, '').trim() : '';
      if (!body) err('detail.body', `Required, 1 to ${MAX_DETAIL} characters`);
      else if (body.length > MAX_DETAIL) err('detail.body', `At most ${MAX_DETAIL} characters`);
      let url = null;
      if (d.url != null && d.url !== '') {
        const u = String(d.url).trim();
        let ok = false;
        try { const p = new URL(u); ok = p.protocol === 'https:' && Boolean(p.hostname) && !p.username && !p.password; } catch { ok = false; }
        if (!ok) err('detail.url', 'Must be an https:// link');
        else if (u.length > MAX_URL) err('detail.url', `At most ${MAX_URL} characters`);
        url = u;
      }
      v.detail = { body, url };
    }
  }

  const time = (k) => {
    if (!has(k) || input[k] === null) return null;
    const ms = typeof input[k] === 'string' ? Date.parse(input[k]) : NaN;
    if (Number.isNaN(ms)) { err(k, 'Must be an ISO 8601 timestamp'); return undefined; }
    return ms;
  };
  const priority = v.priority ?? base?.priority ?? 'normal';
  let start = time('startAt');
  let end = time('endAt');
  if (start === null) start = base && !has('startAt') ? Date.parse(base.startAt) : nowMs;
  if (start !== undefined && start > nowMs + MAX_SCHEDULE_AHEAD_MS) err('startAt', 'At most 30 days ahead');
  if (end === null) {
    // No end given: keep the old end on an update if it still fits, otherwise the longest allowed span.
    const keep = base && !has('endAt') ? Date.parse(base.endAt) : null;
    end = keep && start !== undefined && keep > start && keep - start <= maxSpan(priority) ? keep : start + maxSpan(priority);
  }
  if (start !== undefined && end !== undefined) {
    if (end <= start) err('endAt', 'Must be after startAt');
    else if (end - start > maxSpan(priority)) err('endAt', priority === 'fault' ? 'A fault lasts at most 14 days' : 'A notice lasts at most 48 hours');
    else if (end <= nowMs) err('endAt', 'Must be in the future');
    v.startAt = new Date(start).toISOString();
    v.endAt = new Date(end).toISOString();
  }
  return { errors, value: v };
}

async function save(kv, n, now) {
  await kv.set(`ntc:${n.id}`, n, { ttlSec: (Date.parse(n.endAt) - now + KEEP_AFTER_MS) / 1000 });
}

export class NoticeError extends Error {
  constructor(code, message, details = {}) { super(message); this.code = code; this.details = details; }
}

export async function createNotice(input, { kv = getKv(), now = Date.now() } = {}) {
  const { errors, value } = checkFields(input, { nowMs: now });
  if (errors.length) throw new NoticeError('validation_failed', 'Notice is not valid.', { errors });
  const n = {
    id: newId(), ...value, source: input.source || 'os', postedBy: input.postedBy || null,
    // Telegram message ref ("<chat>:<message>[:<room>]") so the bot can edit or /weg its own notice. Not in the API.
    ...(typeof input.telegramRef === 'string' ? { telegramRef: input.telegramRef.slice(0, 80) } : {}),
    postedAt: new Date(now).toISOString(), updatedAt: null, updatedBy: null, deletedAt: null, deletedBy: null,
  };
  await save(kv, n, now);
  await kv.zadd(INDEX, now, n.id);
  return present(n, now);
}

export async function updateNotice(id, input, updatedBy, { kv = getKv(), now = Date.now() } = {}) {
  const n = await kv.get(`ntc:${id}`);
  if (!n) throw new NoticeError('not_found', 'Unknown notice.');
  if (n.deletedAt) throw new NoticeError('not_editable', 'This notice was removed.');
  const { errors, value } = checkFields(input, { base: n, nowMs: now });
  if (errors.length) throw new NoticeError('validation_failed', 'Notice is not valid.', { errors });
  Object.assign(n, value, { updatedAt: new Date(now).toISOString(), updatedBy });
  await save(kv, n, now);
  return present(n, now);
}

// Raw records (incl. telegramRef) for the Telegram bot's store adapter.
export async function loadNoticeRecords({ kv = getKv() } = {}) { return loadAll(kv); }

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

// status: active (live now), all (also scheduled, expired, deleted).
export async function listNotices({ status = 'active', limit = 50 } = {}, { kv = getKv(), now = Date.now() } = {}) {
  return (await loadAll(kv))
    .map((n) => present(n, now))
    .filter((n) => status === 'all' || n.status === 'active')
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt))
    .slice(0, limit);
}

// Live notices for a page showing these rooms (rooms [] = all rooms). Faults first, then high, then newest.
export async function noticesForRooms(roomIds, opts = {}) {
  return (await listNotices({ status: 'active', limit: 500 }, opts))
    .filter((n) => n.rooms.length === 0 || n.rooms.some((r) => roomIds.includes(r)))
    .sort((a, b) => (RANK[a.priority] - RANK[b.priority]) || b.postedAt.localeCompare(a.postedAt));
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
