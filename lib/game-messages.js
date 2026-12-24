// Game messages per room (Rik, 2026-12-14; editable in OS since 2026-12-15, decision 22, admin API A.15).
// The texts come from OS through PUT /game-messages and live in Edge Config under their own key. The cockpit reads
// that stored copy at render time (never OS) and falls back to the built-in texts below when it is missing or invalid.
// The cockpit sends nothing and stores nothing about guests; the contact modal fills the text and the QR.
//
// Message: { id, label, text, whenText, timing: { type: before_start|after_start|manual, minutes, turboMinutes }, requires }
// Placeholders: {start_time} = booked start HH:MM (filled in); {meet_time} = start + the room's first after_start
// offset (turboMinutes on a Turbo day), Rik 2026-12-16; {team_codename} = typed by the host (requires).
import { readEdgeConfigItem } from './edge-config.js';
import { getKv } from './kv.js';
import { ROOM_IDS } from './rooms.js';

export const GAME_KEY = 'game_messages';
export const LIMITS = { messagesPerRoom: 6, textMax: 1200, labelMax: 20, whenTextMax: 120, documentMaxBytes: 24000, minutesMax: 600 };
export const PLACEHOLDERS = ['start_time', 'meet_time', 'team_codename'];

// Built-in texts: Rik's, verbatim (English). Used until OS stores a document.
export const DEFAULT_ROOMS = {
  vault: [
    { id: 'invite', label: 'Invite', whenText: '', timing: { type: 'before_start', minutes: 60 }, requires: [],
      text: 'Team, you have been selected as an elite crew of professional thieves for a special assignment. Be at the 5th floor of the Bijenkorf Q-park parking lot at {meet_time} precisely and await further instructions.\nPlease confirm this message.' },
    // Assumption confirmed as the rule to keep (Rik, 2026-12-14): start + 3 on normal days, at the start on Turbo days.
    { id: 'start', label: 'Start', whenText: '', timing: { type: 'after_start', minutes: 3, turboMinutes: 0 }, requires: [],
      text: 'Are you in position?' },
    { id: 'codename', label: 'Codename', whenText: 'Send after the team replies', timing: { type: 'manual' }, requires: [],
      text: 'Good. what codename will you be using for this mission?' },
    { id: 'walkie', label: 'Walkie', whenText: 'Send after they give their codename: the last message before walkie-talkie contact', timing: { type: 'manual' }, requires: ['team_codename'],
      text: 'Alright, Team {team_codename} Call me Alpha. Go to the 4th floor. Find RLBJ65. Inside the trunk you will find a safer way to communicate. Contact me with it once you have found it. Be aware that the clock is ticking...' },
  ],
  architect: [],
  alchemist: [
    { id: 'invite', label: 'Invite', whenText: 'When to send: [to decide]', timing: { type: 'manual' }, requires: [],
      text: "Dear Alchemists,\n\nVery soon, when the rare planetary alignment that's currently forming reaches its zenith, our lady Mary Sidney will at long last attempt the perilous ritual of Ascension.\n\nCareful divination has revealed that you and your companions appear to be the energetically ideal protectors to guard the centerpiece during this hazardous and volatile ceremony. A high honour, and not without risk.\n\nI'll share with you some background information. It's only fair that you know what you're getting yourselves into.\n\nPlease be at Beursplein 1 at {start_time} and wait to be picked up.\n\nKind regards,\n\nM.C.\nAssistant to Lady Sidney\n\nPs it may be wise to visit the lavatory before the ritual, as any excess fluids present may disturb the delicate balance of waves, atoms and frequencies in Lady Sidney's lab." },
  ],
  'brain-fog': [],
};
export const GAME_MESSAGES = DEFAULT_ROOMS; // old name, kept for callers

export const hasGameMessages = (room, rooms = DEFAULT_ROOMS) => Boolean(rooms?.[room]?.length);

// Validate a gameMessages body from OS. Returns { errors, value } with value = { rooms } (all known rooms present).
export function validateGameMessages(gm) {
  const errors = [];
  const err = (path, message) => errors.push({ path, message });
  const rooms = {};
  if (!gm || typeof gm !== 'object' || Array.isArray(gm) || !gm.rooms || typeof gm.rooms !== 'object' || Array.isArray(gm.rooms)) {
    err('rooms', 'Must be an object with one list per room');
    return { errors, value: null };
  }
  for (const k of Object.keys(gm.rooms)) if (!ROOM_IDS.includes(k)) err(`rooms.${k}`, 'Unknown room');
  for (const room of ROOM_IDS) {
    const list = gm.rooms[room] ?? [];
    if (!Array.isArray(list)) { err(`rooms.${room}`, 'Must be a list'); continue; }
    if (list.length > LIMITS.messagesPerRoom) err(`rooms.${room}`, `At most ${LIMITS.messagesPerRoom} messages`);
    const ids = new Set();
    rooms[room] = list.slice(0, LIMITS.messagesPerRoom).map((m, i) => {
      const p = `rooms.${room}[${i}]`;
      if (!m || typeof m !== 'object' || Array.isArray(m)) { err(p, 'Must be an object'); return null; }
      const id = String(m.id ?? '');
      if (!/^[a-z0-9_-]{1,40}$/.test(id)) err(`${p}.id`, '1 to 40 characters a-z 0-9 _ -');
      else if (ids.has(id)) err(`${p}.id`, 'Must be unique within the room');
      ids.add(id);
      const label = typeof m.label === 'string' ? m.label.trim() : '';
      if (!label || label.length > LIMITS.labelMax) err(`${p}.label`, `1 to ${LIMITS.labelMax} characters`);
      const text = typeof m.text === 'string' ? m.text.replace(/\r/g, '') : '';
      if (!text.trim() || text.length > LIMITS.textMax) err(`${p}.text`, `1 to ${LIMITS.textMax} characters`);
      const whenText = m.whenText == null ? '' : String(m.whenText).trim();
      if (whenText.length > LIMITS.whenTextMax) err(`${p}.whenText`, `At most ${LIMITS.whenTextMax} characters`);
      const t = m.timing || {};
      const timing = { type: t.type };
      if (!['before_start', 'after_start', 'manual'].includes(t.type)) err(`${p}.timing.type`, 'Must be before_start, after_start or manual');
      const okMin = (v) => Number.isInteger(v) && v >= 0 && v <= LIMITS.minutesMax;
      if (t.type === 'before_start' || t.type === 'after_start') {
        if (!okMin(t.minutes)) err(`${p}.timing.minutes`, `Whole minutes 0 to ${LIMITS.minutesMax}`);
        timing.minutes = t.minutes;
        if (t.turboMinutes != null) {
          if (!okMin(t.turboMinutes)) err(`${p}.timing.turboMinutes`, `Whole minutes 0 to ${LIMITS.minutesMax}`);
          timing.turboMinutes = t.turboMinutes;
        }
      }
      const requires = m.requires == null ? [] : m.requires;
      if (!Array.isArray(requires) || requires.some((r) => r !== 'team_codename')) err(`${p}.requires`, 'Only "team_codename" can be required');
      return { id, label, text, whenText, timing, requires: Array.isArray(requires) ? [...new Set(requires)] : [] };
    });
  }
  const value = { rooms };
  if (!errors.length && Buffer.byteLength(JSON.stringify(value)) > LIMITS.documentMaxBytes) {
    err('rooms', `The texts together are too long (max ${LIMITS.documentMaxBytes} bytes)`);
  }
  return { errors, value: errors.length ? null : value };
}

export function builtinDoc() {
  return { version: 0, updatedAt: null, updatedBy: null, gameMessages: { rooms: DEFAULT_ROOMS }, source: 'builtin' };
}

const LATEST = 'game_messages:latest';
let cache = { at: 0, doc: null };

// The stored document, or the built-in texts. Never throws: the page renders without it.
export async function readGameMessages({ env = process.env, fetchImpl = fetch, maxAgeMs = 30_000, nowMs = Date.now(), kv = null } = {}) {
  if (cache.doc && nowMs - cache.at < maxAgeMs) return cache.doc;
  let doc = null;
  try { doc = await readEdgeConfigItem(GAME_KEY, { env, fetchImpl }); } catch { doc = null; }
  if (maxAgeMs === 0) {
    const latest = await (kv || getKv(env)).get(LATEST).catch(() => null);
    for (const cand of [latest, cache.doc]) if (cand?.gameMessages && cand.source === 'stored' && (!doc || (cand.version || 0) > (doc.version || 0))) doc = cand;
  }
  let out = builtinDoc();
  if (doc && typeof doc === 'object' && doc.gameMessages) {
    const { errors, value } = validateGameMessages(doc.gameMessages);
    if (!errors.length) out = { version: Number(doc.version) || 0, updatedAt: doc.updatedAt || null, updatedBy: doc.updatedBy || null, gameMessages: value, source: 'stored' };
  }
  cache = { at: nowMs, doc: out };
  return out;
}

export function rememberGameMessages(doc, { kv = null, env = process.env } = {}) {
  cache = { at: Date.now(), doc };
  return (kv || getKv(env)).set(LATEST, doc, { ttlSec: 300 }).catch(() => {});
}
export function clearGameMessagesCache() { cache = { at: 0, doc: null }; }

// The functions below are also sent to the browser (Function.toString), so they stay self-contained.

// "2026-12-12T19:00:00" + minutes -> "HH:MM" (local wall-clock strings, no time zones).
export function gmClock(startIso, plusMin) {
  const [h, m] = String(startIso).slice(11, 16).split(':').map(Number);
  let t = ((h * 60 + m + plusMin) % 1440 + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

// Fill the start time; the codename only when given (else the placeholder stays, so the host sees it).
export function gmFill(msg, startIso, name, meetMin) {
  let s = msg.text.split('{start_time}').join(gmClock(startIso, 0)).split('{meet_time}').join(gmClock(startIso, meetMin || 0));
  if (name) s = s.split('{team_codename}').join(name);
  return s;
}

// {meet_time} offset: the room's first after_start message (turboMinutes on a Turbo day); 0 when there is none.
export function gmMeet(list, turbo) {
  const m = (list || []).find((x) => (x.timing || {}).type === 'after_start');
  if (!m) return 0;
  const w = m.timing;
  return turbo && w.turboMinutes != null ? w.turboMinutes : w.minutes || 0;
}

// Minute offset from the start at which a message is due, or null when it is not clock-driven.
export function gmAt(msg, turbo) {
  const w = msg.timing || {};
  if (w.type === 'before_start') return -w.minutes;
  if (w.type === 'after_start') return turbo && w.turboMinutes != null ? w.turboMinutes : w.minutes;
  return null;
}

// The message due now: the last clock-driven one whose time has come (or the first while it is still ahead),
// only from an hour before the first one until the game is over (gameMinutes after the start). Else null.
export function gmDue(list, startIso, nowIso, turbo, gameMinutes) {
  const mins = (iso) => { const d = String(iso); return (Date.parse(d.slice(0, 10) + 'T00:00:00Z') / 60000) + Number(d.slice(11, 13)) * 60 + Number(d.slice(14, 16)); };
  const diff = mins(nowIso) - mins(startIso);
  const timed = list.map((m, i) => ({ i, at: gmAt(m, turbo) })).filter((x) => x.at != null).sort((a, b) => a.at - b.at);
  if (!timed.length || diff < timed[0].at - 60 || diff > (gameMinutes || 90)) return null;
  let due = timed[0].i;
  for (const x of timed) if (diff >= x.at) due = x.i;
  return due;
}
