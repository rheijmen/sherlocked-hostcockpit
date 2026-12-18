// Handover note between hosts (Rik, 2026-12-16). Behind HANDOVER_ENABLED=1, or ?demo=handover on a preview.
// A host leaves one short note on a room page at the end of the day; the next day that room page shows an envelope
// until someone opens it; after that the note stays as one item in that room's notices bar for the rest of the day.
// Staff text only (no phone, e-mail or link; house rule: no guest names). Upstash KV, hard expiry 48 h after writing.
import { getKv } from './kv.js';
import { textProblem } from './notice-bot.js';
import { amsterdamParts, addDays } from './time.js';
import { ROOM_IDS } from './rooms.js';
import { t } from './i18n.js';

export const HO_MAX = 300;
export const HO_TTL_SEC = 48 * 3600;
const DEMO_TTL_SEC = 3600;

export const handoverEnabled = (env = process.env, demo = null) => env.HANDOVER_ENABLED === '1' || (demo === 'handover' && env.VERCEL_ENV !== 'production');
const keyOf = (room, date, demo) => `${demo ? 'handover-demo' : 'handover'}:${room}:${date}`;

// Validation for a new note. Returns { error } or { text, from }.
export function checkNote(input) {
  const text = typeof input?.text === 'string' ? input.text.trim().replace(/[ \t]+/g, ' ') : '';
  if (!text) return { error: 'empty' };
  if (text.length > HO_MAX) return { error: 'too_long' };
  const problem = textProblem(text);
  if (problem) return { error: 'not_allowed', message: problem };
  const from = typeof input?.from === 'string' ? input.from.trim().slice(0, 40) : '';
  return { text, from: /^[\p{L}][\p{L} .'-]*$/u.test(from) ? from : '' };
}

export async function writeNote(room, input, { kv = getKv(), now = new Date(), demo = false } = {}) {
  if (!ROOM_IDS.includes(room)) return { error: 'unknown_room' };
  const date = amsterdamParts(now).date;
  if (typeof input?.text === 'string' && !input.text.trim()) { await kv.del(keyOf(room, date, demo)); return { deleted: true }; }
  const c = checkNote(input);
  if (c.error) return c;
  const note = { room, date, text: c.text, from: c.from, at: now.toISOString(), readAt: null };
  await kv.set(keyOf(room, date, demo), note, { ttlSec: demo ? DEMO_TTL_SEC : HO_TTL_SEC });
  return { note };
}

export async function outgoingNote(room, { kv = getKv(), now = new Date(), demo = false } = {}) {
  if (!ROOM_IDS.includes(room)) return null;
  return (await kv.get(keyOf(room, amsterdamParts(now).date, demo)).catch(() => null)) || null;
}

// The note for today: written yesterday (or the day before, within 48 h), not yet read, or read today.
export async function incomingNote(room, { kv = getKv(), now = new Date(), demo = false } = {}) {
  if (!ROOM_IDS.includes(room)) return null;
  const today = amsterdamParts(now).date;
  for (const d of [addDays(today, -1), addDays(today, -2)]) {
    const n = await kv.get(keyOf(room, d, demo)).catch(() => null);
    if (!n) continue;
    if (now.getTime() - Date.parse(n.at) > HO_TTL_SEC * 1000) continue;
    if (n.readAt && amsterdamParts(new Date(n.readAt)).date !== today) return null; // read on an earlier day: done
    return n;
  }
  if (demo) { // preview demo: a fake note from "yesterday", stored for an hour so reading it can be tried
    const at = new Date(now.getTime() - 16 * 3600 * 1000);
    const n = { room, date: addDays(today, -1), text: 'Everything ready for the Dutch reset. Nothing special. Have a good day!', from: 'Alex', at: at.toISOString(), readAt: null };
    await kv.set(keyOf(room, n.date, true), n, { ttlSec: DEMO_TTL_SEC });
    return n;
  }
  return null;
}

export async function markRead(room, opts = {}) {
  const { kv = getKv(), now = new Date(), demo = false } = opts;
  const n = await incomingNote(room, opts);
  if (!n) return null;
  if (!n.readAt) {
    n.readAt = now.toISOString();
    const left = demo ? DEMO_TTL_SEC : Math.max(60, HO_TTL_SEC - (now.getTime() - Date.parse(n.at)) / 1000);
    await kv.set(keyOf(room, n.date, demo), n, { ttlSec: left });
  }
  return n;
}

// "Put back in envelope" (Rik, 2026-12-18): today's note goes back to unread, so the next person gets the envelope
// again. Keeps the original 48-hour expiry (never extended). No note for today: null.
export async function markUnread(room, opts = {}) {
  const { kv = getKv(), now = new Date(), demo = false } = opts;
  const n = await incomingNote(room, opts);
  if (!n) return null;
  if (n.readAt) {
    n.readAt = null;
    const left = demo ? DEMO_TTL_SEC : Math.max(60, HO_TTL_SEC - (now.getTime() - Date.parse(n.at)) / 1000);
    await kv.set(keyOf(room, n.date, demo), n, { ttlSec: left });
  }
  return n;
}

// For the browser: no room or date internals, just what the page shows.
export const publicNote = (n) => (n ? { text: n.text, from: n.from || null, at: n.at, read: !!n.readAt } : null);

// After reading: one item in that room's notices bar for the rest of the day; tapping it reopens the note.
export function handoverNotice(n, lang = 'en') {
  return {
    id: 'handover', priority: 'normal', rooms: [n.room],
    text: n.from ? t('hoNoticeFrom', { name: n.from }, lang) : t('hoNotice', {}, lang),
    detail: { body: n.text, url: '' },
  };
}

// Notices for a room page plus the read handover note (nothing when the feature is off or not a room page).
export async function withHandoverNotice(notices, view, { env = process.env, demo = null, lang = 'en', kv, now } = {}) {
  if (!handoverEnabled(env, demo) || view?.kind !== 'room') return notices;
  const n = await incomingNote(view.id, { ...(kv ? { kv } : {}), ...(now ? { now } : {}), demo: demo === 'handover' }).catch(() => null);
  return n?.readAt ? [handoverNotice(n, lang), ...(notices || [])] : notices;
}
