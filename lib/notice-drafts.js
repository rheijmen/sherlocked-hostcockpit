// Draft flow for plain notices in the hostdesk group (Rik, 2026-12-20): someone types a notice, the AI rewrites
// it into one line, the bot answers with room buttons, then "Now, 48 hours" (or "Until solved" for a fault) or
// "Change times". Only the author can tap. A draft lives 30 minutes after its last change (KV key tgdraft:<id>);
// the bot's own message id points back to it (tgdraftmsg:<chat>:<message>) so a typed reply like 18:00 lands.
// Posting goes through createNotice (lib/notices.js), with the per-room duplicate and cap checks of the bot.
// Callback data: d:<draftId>:<action>, always under 64 bytes. Actions: r:<room>, r:all, next, now48, times,
// s:now|1h|18|tom9, e:4h|eod|48h|solved, post, cancel.
import { getKv } from './kv.js';
import { createNotice, NoticeError, FAULT_MAX_MS, NORMAL_MAX_MS, MAX_SCHEDULE_AHEAD_MS } from './notices.js';
import { ROOMS, LIMITS } from './notice-bot.js';
import { toCockpitRoom, createKvNoticeStore } from './notice-bot-store.js';
import { amsterdamParts, amsterdamToMs, addDays } from './time.js';

export const DRAFT_TTL_MS = 30 * 60 * 1000;
const H = 3600 * 1000;
const draftKey = (id) => `tgdraft:${id}`;
const msgKey = (chatId, messageId) => `tgdraftmsg:${chatId}:${messageId}`;
// Claimed once per draft on posting or cancel, so a double tap posts once. Value: 'pending' while posting, the
// notice id once posted, 'cancelled' after Cancel.
const doneKey = (id) => `tgdraftdone:${id}`;
const CLAIM_TTL = DRAFT_TTL_MS / 1000;
// What an existing claim means for a tap: posted, cancelled (just gone), or unknown (an error may have come before
// or after posting, so the bot cannot say which).
const claimRefusal = (v) => (typeof v === 'string' && v.startsWith('ntc_') ? 'done' : v === 'cancelled' ? 'expired' : 'unconfirmed');
const ID_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SHORT = { alchemist: 'Alchemist', architect: 'Architect', vault: 'Vault', brainfog: 'Brain Fog', all: 'All rooms' };
const END_REL = { '4h': 4 * H, '48h': 48 * H }; // no 7 days: a normal notice lasts at most 48 h, longer is Until solved
const where = (room) => (room === 'all' ? 'all rooms' : ROOMS[room] || room);
const btn = (d, text, action) => ({ text, callback_data: `d:${d.id}:${action}` });

function newDraftId() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return [...b].map((x) => ID_CHARS[x % ID_CHARS.length]).join('');
}

async function save(kv, d, now) {
  d.expiresAt = now + DRAFT_TTL_MS;
  await kv.set(draftKey(d.id), d, { ttlSec: DRAFT_TTL_MS / 1000 });
  if (d.botMessageId != null) await kv.set(msgKey(d.chatId, d.botMessageId), d.id, { ttlSec: DRAFT_TTL_MS / 1000 });
}
export async function discardDraft(d, { kv = getKv() } = {}) { await drop(kv, d); }
async function drop(kv, d) {
  await kv.del(draftKey(d.id));
  if (d.botMessageId != null) await kv.del(msgKey(d.chatId, d.botMessageId));
}
async function load(kv, id, now) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9]{8}$/.test(id)) return null;
  const d = await kv.get(draftKey(id));
  return d && d.expiresAt > now ? d : null;
}

export async function startDraft({ authorId, authorName, chatId, messageId, line, suggestedRooms = [], allowedRooms = [], kind = 'message' }, { kv = getKv(), now = Date.now() } = {}) {
  const rooms = suggestedRooms.filter((r) => allowedRooms.includes(r));
  const d = {
    id: newDraftId(), chatId, messageId, authorId, authorName: authorName || 'the author', line,
    kind: kind === 'fault' ? 'fault' : 'message', rooms: rooms.includes('all') ? ['all'] : rooms, allowedRooms,
    step: 'rooms', start: null, end: null, botMessageId: null, expiresAt: 0,
  };
  await save(kv, d, now);
  return d;
}

// Remember the bot's draft message, so taps edit it and a typed reply to it finds the draft.
export async function setDraftMessage(d, botMessageId, { kv = getKv(), now = Date.now() } = {}) {
  d.botMessageId = botMessageId;
  await save(kv, d, now);
  return d;
}

export async function draftForReply(chatId, botMessageId, { kv = getKv(), now = Date.now() } = {}) {
  const id = await kv.get(msgKey(chatId, botMessageId));
  return id ? load(kv, id, now) : null;
}

// ---- Times (all wall-clock times are Amsterdam) ----
const dateOf = (ms) => amsterdamParts(new Date(ms)).date;
const timeOf = (ms) => amsterdamParts(new Date(ms)).time.slice(0, 5);
export function fmt(ms, now) {
  const day = dateOf(ms), today = dateOf(now);
  if (day === today) return `today ${timeOf(ms)}`;
  if (day === addDays(today, 1)) return `tomorrow ${timeOf(ms)}`;
  return `${day.slice(8, 10)}-${day.slice(5, 7)} ${timeOf(ms)}`;
}
const startOf = (d, now) => (d.start == null ? now : Math.max(d.start, now));
function endOf(d, start) {
  if (!d.end) return start + NORMAL_MAX_MS;
  if (d.end.solved) return start + FAULT_MAX_MS;
  if (d.end.rel) return start + d.end.rel;
  return d.end.at;
}

// Check an end against a start; returns a short reason or null.
function endProblem(end, start) {
  if (end.solved) return null;
  const ms = end.rel ? start + end.rel : end.at;
  if (ms <= start) return 'The end must be after the start.';
  if (ms - start > NORMAL_MAX_MS) return 'A notice lasts at most 48 hours. Pick Until solved for longer.';
  return null;
}

function startChoice(code, now) {
  if (code === 'now') return { start: null };
  if (code === '1h') return { start: now + H };
  if (code === '18') {
    const ms = amsterdamToMs(dateOf(now), '18:00');
    return ms <= now ? { problem: '18:00 has passed today. Pick another start.' } : { start: ms };
  }
  if (code === 'tom9') return { start: amsterdamToMs(addDays(dateOf(now), 1), '09:00') };
  return { problem: 'Unknown choice.' };
}

function endChoice(code, start) {
  if (code === 'solved') return { end: { solved: true } };
  if (END_REL[code]) return { end: { rel: END_REL[code] } };
  if (code === 'eod') return { end: { at: amsterdamToMs(dateOf(start), '23:59') } };
  return { problem: 'Unknown choice.' };
}

// "18:00" (today) or "21-12 18:00" (this year; next year if that date lies more than 30 days back, "passed" if
// less). Returns { ms } or { problem }.
export function parseTypedTime(text, now) {
  const t = String(text || '').trim();
  const usage = { problem: 'Use a time like 18:00 or 21-12 18:00.' };
  let m = t.match(/^(\d{1,2})[:.](\d{2})$/);
  let date;
  let hh, mm;
  if (m) { date = dateOf(now); [hh, mm] = [Number(m[1]), Number(m[2])]; }
  else {
    m = t.match(/^(\d{1,2})-(\d{1,2})\s+(\d{1,2})[:.](\d{2})$/);
    if (!m) return usage;
    const [dd, mo] = [Number(m[1]), Number(m[2])];
    [hh, mm] = [Number(m[3]), Number(m[4])];
    const today = dateOf(now);
    let year = Number(today.slice(0, 4));
    const iso = (y) => `${y}-${String(mo).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
    const valid = (dt) => { const c = new Date(`${dt}T12:00:00Z`); return !Number.isNaN(c.getTime()) && c.toISOString().slice(0, 10) === dt; };
    if (!valid(iso(year)) || hh > 23 || mm > 59) return usage;
    if (iso(year) < today) {
      // A few days back is a typo or a late reply, not next year: at most 30 days back says "passed".
      const thisYear = amsterdamToMs(iso(year), `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
      if (now - thisYear <= MAX_SCHEDULE_AHEAD_MS) return { problem: 'That time has passed.' };
      year += 1;
    }
    date = iso(year);
    if (!valid(date)) return usage; // 29-02 rolled into a year without it
  }
  if (hh > 23 || mm > 59) return usage;
  const ms = amsterdamToMs(date, `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
  if (ms <= now) return { problem: 'That time has passed.' };
  if (ms > now + MAX_SCHEDULE_AHEAD_MS) return { problem: 'At most 30 days ahead.' };
  return { ms };
}

// ---- View ----
function header(d) {
  const rooms = d.rooms.length ? d.rooms.map(where).join(', ') : 'none yet';
  return `Draft: "${d.line}"\nRooms: ${rooms}`;
}

export function draftView(d, { now = Date.now() } = {}) {
  const cancel = btn(d, 'Cancel', 'cancel');
  if (d.step === 'rooms') {
    const keys = [...Object.keys(ROOMS), 'all'].filter((r) => d.allowedRooms.includes(r));
    const rows = [];
    for (let i = 0; i < keys.length; i += 2) rows.push(keys.slice(i, i + 2).map((r) => btn(d, `${d.rooms.includes(r) ? '\u2713 ' : ''}${SHORT[r]}`, `r:${r}`)));
    rows.push([btn(d, 'Next', 'next'), cancel]);
    return { text: `${header(d)}\nTap the rooms, then Next.`, replyMarkup: { inline_keyboard: rows } };
  }
  if (d.step === 'when') {
    // A fault suggestion offers Until solved first; Now, 48 hours stays available. Otherwise one default.
    const now48 = btn(d, 'Now, 48 hours', 'now48'), solved = btn(d, 'Until solved', 'e:solved');
    const first = d.kind === 'fault' ? [solved, now48] : [now48];
    return { text: `${header(d)}\nWhen?`, replyMarkup: { inline_keyboard: [first, [btn(d, 'Change times', 'times')], [cancel]] } };
  }
  if (d.step === 'start') {
    return {
      text: `${header(d)}\nPick a start, or reply to this message with a time (18:00 or 21-12 18:00).`,
      replyMarkup: { inline_keyboard: [[btn(d, 'Now', 's:now'), btn(d, 'In 1 hour', 's:1h')], [btn(d, 'Today 18:00', 's:18'), btn(d, 'Tomorrow 09:00', 's:tom9')], [cancel]] },
    };
  }
  if (d.step === 'end') {
    const from = d.start == null ? 'now' : fmt(d.start, now);
    return {
      text: `${header(d)}\nStart: ${from}. Pick an end, or reply to this message with a time.`,
      replyMarkup: { inline_keyboard: [
        [btn(d, '4 hours', 'e:4h'), btn(d, 'End of day', 'e:eod'), btn(d, '48 hours', 'e:48h')],
        [btn(d, 'Until solved', 'e:solved')], [cancel]] },
    };
  }
  // confirm
  const start = startOf(d, now);
  const from = d.start == null ? 'now' : fmt(start, now);
  const until = d.end?.solved ? 'until solved' : `until ${fmt(endOf(d, start), now)}`;
  return { text: `${header(d)}\nFrom ${from} ${until}.`, replyMarkup: { inline_keyboard: [[btn(d, 'Post', 'post'), cancel]] } };
}

function postedText(d, n, now) {
  const rooms = d.rooms.map(where).join(', ');
  const tail = `"${d.line}" Wrong? Reply to your message with /delete.`;
  if (n.priority === 'fault') return `Fault on screen (${rooms}, stays until /solved): ${tail}`;
  const start = Date.parse(n.startAt), end = Date.parse(n.endAt);
  if (start > now) return `Scheduled (${rooms}, ${fmt(start, now)} until ${fmt(end, now)}): ${tail}`;
  return `On screen (${rooms}, ${end - start === NORMAL_MAX_MS ? '48 hours' : `until ${fmt(end, now)}`}): ${tail}`;
}

// ---- Posting ----
export async function finishDraft(d, { kv = getKv(), now = Date.now() } = {}) {
  const start = startOf(d, now);
  const end = endOf(d, start);
  const store = createKvNoticeStore({ kv, now: () => now });
  const refused = [];
  for (const room of d.rooms) {
    const visible = await store.forRoom(room === 'all' ? null : room);
    const own = visible.filter((x) => (room === 'all' ? x.target === 'all' : x.rooms.includes(toCockpitRoom(room))));
    if (visible.some((x) => x.text.toLowerCase() === d.line.toLowerCase() && now - x.postedAt < LIMITS.dedupeMs)) refused.push(`${where(room)}: already on the screen`);
    else if (own.length >= LIMITS.maxPerRoom) refused.push(`${where(room)}: already ${LIMITS.maxPerRoom} notices (the maximum), remove one first`);
  }
  if (refused.length) throw new NoticeError('refused', `Not posted: ${refused.join('; ')}.`);
  const notice = await createNotice({
    text: d.line, rooms: d.rooms.includes('all') ? [] : d.rooms.map(toCockpitRoom),
    priority: d.end?.solved ? 'fault' : 'normal',
    startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(),
    source: 'telegram', postedBy: { telegramUserId: d.authorId, name: d.authorName },
    telegramRef: `${d.chatId}:${d.messageId}`,
  }, { kv, now });
  await kv.set(doneKey(d.id), notice.id, { ttlSec: CLAIM_TTL }); // a later tap can now say "Already posted"
  await drop(kv, d);
  return notice;
}

async function post(kv, d, now) {
  if (!(await kv.set(doneKey(d.id), 'pending', { ttlSec: CLAIM_TTL, nx: true }))) return { refused: claimRefusal(await kv.get(doneKey(d.id))) };
  try {
    const notice = await finishDraft(d, { kv, now });
    return { draft: d, notice, view: { text: postedText(d, notice, now), replyMarkup: null } };
  } catch (e) {
    // Any other error may come after createNotice succeeded: keep the claim, so a second tap cannot post twice.
    // A claim still 'pending' then answers "Could not confirm" rather than "Already posted".
    if (!(e instanceof NoticeError)) throw e;
    await kv.del(doneKey(d.id)); // refused before anything was posted: the author may try again
    const reason = e.code === 'validation_failed' ? (e.details?.errors?.[0]?.message || e.message) : e.message;
    if (e.code === 'validation_failed') {
      // The dates no longer fit (e.g. the end is now before the start): back to the step that can fix it.
      const paths = (e.details?.errors || []).map((x) => x.path);
      if (paths.includes('endAt')) { d.step = 'end'; d.end = null; await save(kv, d, now); }
      else if (paths.includes('startAt')) { d.step = 'start'; d.start = null; d.end = null; await save(kv, d, now); }
    }
    return { draft: d, view: draftView(d, { now }), answer: reason.slice(0, 190) };
  }
}

// One tap on a draft button. Returns { refused: 'not_author' | 'expired' | 'done' | 'unconfirmed' } or
// { draft, view, answer?, notice? }. 'done': the draft was already posted (a double or late tap); the confirmation
// line stays as it is. 'unconfirmed': posting was claimed but no notice id was stored (an error, or a tap still in
// flight), so the bot cannot say whether it is on the screen.
export async function applyTap(draftId, tapperId, action, { kv = getKv(), now = Date.now() } = {}) {
  const d = await load(kv, draftId, now);
  if (!d) {
    const claim = /^[A-Za-z0-9]{8}$/.test(String(draftId)) && (await kv.get(doneKey(draftId)));
    return { refused: claim ? claimRefusal(claim) : 'expired' }; // a cancelled draft is just gone
  }
  if (tapperId !== d.authorId) return { refused: 'not_author', draft: d };
  const stay = (answer = '') => ({ draft: d, view: draftView(d, { now }), answer });
  const changed = async () => { await save(kv, d, now); return { draft: d, view: draftView(d, { now }), answer: '' }; };
  const a = String(action || '');

  if (a === 'cancel') {
    // Cancel and Post share one claim, so they cannot both win: a Post in flight keeps its confirmation.
    if (!(await kv.set(doneKey(d.id), 'cancelled', { ttlSec: CLAIM_TTL, nx: true }))) return { refused: claimRefusal(await kv.get(doneKey(d.id))) };
    await drop(kv, d); return { draft: d, view: { text: 'Cancelled. Nothing posted.', replyMarkup: null }, answer: 'Cancelled.' };
  }
  if (d.step === 'rooms' && a.startsWith('r:')) {
    const room = a.slice(2);
    if (!d.allowedRooms.includes(room) || !(ROOMS[room] || room === 'all')) return stay('That room is not available.');
    if (d.rooms.includes(room)) d.rooms = d.rooms.filter((r) => r !== room);
    else d.rooms = room === 'all' ? ['all'] : [...d.rooms.filter((r) => r !== 'all'), room];
    return changed();
  }
  if (d.step === 'rooms' && a === 'next') {
    if (!d.rooms.length) return stay('Pick at least one room first.');
    d.step = 'when';
    return changed();
  }
  if (d.step === 'when' && a === 'now48') { d.start = null; d.end = { rel: NORMAL_MAX_MS }; return post(kv, d, now); }
  if (d.step === 'when' && a === 'times') { d.step = 'start'; return changed(); }
  if (d.step === 'start' && a.startsWith('s:')) {
    const c = startChoice(a.slice(2), now);
    if (c.problem) return stay(c.problem);
    d.start = c.start; d.step = 'end';
    return changed();
  }
  if ((d.step === 'when' || d.step === 'end') && a.startsWith('e:')) {
    if (d.step === 'when') d.start = null;
    const start = startOf(d, now);
    const c = endChoice(a.slice(2), start);
    const problem = c.problem || endProblem(c.end, start);
    if (problem) return stay(problem);
    d.end = c.end;
    if (d.step === 'when') return post(kv, d, now);
    d.step = 'confirm';
    return changed();
  }
  if (d.step === 'confirm' && a === 'post') return post(kv, d, now);
  return stay(); // a stale or unknown button: nothing changes
}

// A typed start or end (reply to the draft message by its author while choosing a start or end).
// Returns { refused } or { draft, view } or { draft, answer } (the reason, sent as a reply).
export async function applyText(draftId, authorId, text, { kv = getKv(), now = Date.now() } = {}) {
  const d = await load(kv, draftId, now);
  if (!d) return { refused: 'expired' };
  if (authorId !== d.authorId) return { refused: 'not_author', draft: d };
  if (d.step !== 'start' && d.step !== 'end') return { refused: 'not_choosing', draft: d };
  const t = parseTypedTime(text, now);
  if (t.problem) return { draft: d, answer: t.problem };
  if (d.step === 'start') { d.start = t.ms; d.step = 'end'; }
  else {
    const problem = endProblem({ at: t.ms }, startOf(d, now));
    if (problem) return { draft: d, answer: problem };
    d.end = { at: t.ms }; d.step = 'confirm';
  }
  await save(kv, d, now);
  return { draft: d, view: draftView(d, { now }) };
}
