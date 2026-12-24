// /live (Rik, 2026-12-20): the yellow bar as a list in the hostdesk group, one Remove button per notice.
// Anyone in the group may remove. Callback data: l:<noticeId>:rm. The view is rebuilt in the same message after
// every tap, so what is shown is what is on the bar (OS may delete notices too: an already gone notice is no error).
import { getKv } from './kv.js';
import { loadNoticeRecords, statusOf, present, deleteNotice } from './notices.js';
import { ROOMS } from './notice-bot.js';
import { fromCockpitRoom } from './notice-bot-store.js';
import { fmt } from './notice-drafts.js';

export const EMPTY_TEXT = 'Nothing in the yellow bar.';
const MAX_BUTTONS = 100;   // Telegram: buttons per message
const MAX_CHARS = 4000;    // Telegram: 4096 per message, with some room to spare
const PER_ROW = 4;
const REMOVE_CLAIM_SEC = 60; // ntcrm:<id>, so a double tap removes once

const where = (rooms) => (!rooms?.length ? 'All rooms' : rooms.map((r) => ROOMS[fromCockpitRoom(r)] || r).join(', '));

function line(n, i, now) {
  const start = Date.parse(n.startAt), end = Date.parse(n.endAt);
  const when = n.priority === 'fault'
    ? (start > now ? `from ${fmt(start, now)} until solved` : 'until solved')
    : (start > now ? `from ${fmt(start, now)} until ${fmt(end, now)}` : `until ${fmt(end, now)}`);
  return `${i + 1}. ${n.priority === 'fault' ? 'Fault, ' : ''}${where(n.rooms)}: ${n.text} (${when})`;
}

// notices: presented notices (lib/notices.js present()), live or scheduled. Returns { text, replyMarkup }.
export function liveView(notices, now = Date.now()) {
  if (!notices.length) return { text: EMPTY_TEXT, replyMarkup: null };
  const head = 'On the yellow bar:';
  const moreText = (n) => `and ${n} more in Sherlocked OS`;
  const lines = [];
  let used = head.length;
  for (let i = 0; i < notices.length && i < MAX_BUTTONS; i++) {
    const l = line(notices[i], i, now);
    // keep room for the "and N more" line in case this is not the last one
    if (used + l.length + 1 + moreText(notices.length - i).length + 1 > MAX_CHARS && i < notices.length - 1) break;
    if (used + l.length + 1 > MAX_CHARS) break;
    lines.push(l); used += l.length + 1;
  }
  const shown = lines.length;
  const text = [head, ...lines, ...(shown < notices.length ? [moreText(notices.length - shown)] : [])].join('\n');
  const rows = [];
  for (let i = 0; i < shown; i += PER_ROW) {
    rows.push(notices.slice(i, Math.min(i + PER_ROW, shown)).map((n, j) => ({ text: `Remove ${i + j + 1}`, callback_data: `l:${n.id}:rm` })));
  }
  return { text, replyMarkup: { inline_keyboard: rows } };
}

// Live and scheduled notices, faults first, then by start time.
export async function loadLive({ kv = getKv(), now = Date.now() } = {}) {
  return (await loadNoticeRecords({ kv }))
    .filter((n) => ['active', 'scheduled'].includes(statusOf(n, now)))
    .map((n) => present(n, now))
    .sort((a, b) => ((a.priority === 'fault' ? 0 : 1) - (b.priority === 'fault' ? 0 : 1)) || Date.parse(a.startAt) - Date.parse(b.startAt) || a.postedAt.localeCompare(b.postedAt));
}

export async function currentLiveView({ kv = getKv(), now = Date.now() } = {}) {
  return liveView(await loadLive({ kv, now }), now);
}

// One Remove tap. Returns { removed: true } or { removed: false } (already gone: deleted in OS or by someone else, expired, unknown).
export async function removeLive(id, uid, { kv = getKv(), now = Date.now() } = {}) {
  if (!/^ntc_[A-Za-z0-9]{1,30}$/.test(String(id))) return { removed: false };
  const rec = (await loadNoticeRecords({ kv })).find((n) => n.id === id);
  if (!rec || !['active', 'scheduled'].includes(statusOf(rec, now))) return { removed: false };
  // Two taps at the same moment both see the notice live: only the one that claims it removes it.
  if (!(await kv.set(`ntcrm:${id}`, 1, { ttlSec: REMOVE_CLAIM_SEC, nx: true }))) return { removed: false };
  try { await deleteNotice(id, `telegram:${uid}`, { kv, now }); }
  catch (e) { await kv.del(`ntcrm:${id}`).catch(() => {}); throw e; }
  return { removed: true };
}
