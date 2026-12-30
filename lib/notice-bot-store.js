// Store adapter: the notices bot (lib/notice-bot.js) speaks the spike's store shape; this maps it onto the
// one shared notices list in lib/notices.js (the same list OS writes). Bot room keys <-> cockpit ids:
// brainfog <-> brain-fog; "all" <-> rooms []. A Telegram notice remembers its message ref (telegramRef)
// so an edit replaces it and /weg removes it. Only active notices count for duplicates and the room cap.
import { getKv } from './kv.js';
import { createNotice, updateNotice, deleteNotice, loadNoticeRecords, statusOf } from './notices.js';
import { LIMITS } from './notice-bot.js';

const TO_COCKPIT = { brainfog: 'brain-fog' };
const FROM_COCKPIT = { 'brain-fog': 'brainfog' };
export const toCockpitRoom = (r) => TO_COCKPIT[r] || r;
export const fromCockpitRoom = (r) => FROM_COCKPIT[r] || r;

const matches = (ref, id) => typeof ref === 'string' && (ref === id || ref.startsWith(`${id}:`));

function botShape(n) {
  const target = n.rooms.length === 0 ? 'all' : n.rooms.length === 1 ? fromCockpitRoom(n.rooms[0]) : 'multi';
  return { id: n.telegramRef || n.id, cockpitId: n.id, kind: n.priority === 'fault' ? 'fault' : 'notice', target, rooms: n.rooms, text: n.text, postedAt: Date.parse(n.postedAt) };
}

export function createKvNoticeStore({ kv = getKv(), now = () => Date.now() } = {}) {
  const opts = () => ({ kv, now: now() });
  const active = async () => (await loadNoticeRecords({ kv })).filter((n) => statusOf(n, now()) === 'active');
  // A reply /delete also reaches a notice that is scheduled but not on screen yet (draft flow, 2026-12-20).
  const pending = async () => (await loadNoticeRecords({ kv })).filter((n) => ['active', 'scheduled'].includes(statusOf(n, now())));
  return {
    async apply(result) {
      if (result.action === 'upsert') {
        const n = result.notice;
        const fields = { text: n.text, rooms: n.target === 'all' ? [] : [toCockpitRoom(n.target)], priority: n.kind === 'fault' ? 'fault' : 'normal' };
        const prev = (await active()).find((x) => x.telegramRef === n.id);
        if (prev) return updateNotice(prev.id, fields, `telegram:${n.authorId}`, opts());
        return createNotice({ ...fields, source: 'telegram', postedBy: { telegramUserId: n.authorId, name: n.author }, telegramRef: n.id }, opts());
      }
      if (result.action === 'remove') {
        for (const x of await pending()) if (matches(x.telegramRef, result.id)) await deleteNotice(x.id, `telegram:${result.by}`, opts());
      }
      if (result.action === 'clearFaults') {
        const room = toCockpitRoom(result.target);
        for (const x of await active()) {
          if (x.priority !== 'fault') continue;
          if (result.target === 'all') await deleteNotice(x.id, 'telegram', opts());
          else if (x.rooms.includes(room)) {
            // A fault on several rooms only loses this room; a single-room fault is removed.
            if (x.rooms.length === 1) await deleteNotice(x.id, 'telegram', opts());
            else await updateNotice(x.id, { rooms: x.rooms.filter((r) => r !== room) }, 'telegram', opts());
          }
        }
      }
      return null;
    },
    async forRoom(room) {
      const c = room == null ? null : toCockpitRoom(room);
      return (await active())
        .filter((n) => c == null || n.rooms.length === 0 || n.rooms.includes(c))
        .map(botShape)
        .sort((a, b) => (a.kind === b.kind ? b.postedAt - a.postedAt : a.kind === 'fault' ? -1 : 1));
    },
    async size() { return (await active()).length; },
    async get(id) { const n = (await active()).find((x) => matches(x.telegramRef, id)); return n ? botShape(n) : undefined; },
    // True (and recorded for an hour) if this sender has not had the redirect reply in the last hour.
    async unknownSenderDue(uid) { return kv.set(`tgunk:${uid}`, 1, { ttlSec: LIMITS.reminderMs / 1000, nx: true }); },
    async reminderDue(uid) { return kv.set(`tgrem:${uid}`, 1, { ttlSec: LIMITS.reminderMs / 1000, nx: true }); },
  };
}

// Who may post: OS settings.posters first (cockpit room ids), env as fallback (spike format).
export function noticeBotConfig(settingsDoc, env = process.env) {
  const ids = (v) => String(v || '').split(',').map((x) => Number(x.trim())).filter((x) => Number.isSafeInteger(x) && x > 0);
  const posters = settingsDoc?.settings?.posters || [];
  let captainRooms = {}, csIds = [], adminIds = [];
  if (posters.length) {
    for (const p of posters) {
      if (p.role === 'captain') captainRooms[p.telegramUserId] = (p.rooms || []).map(fromCockpitRoom);
      if (p.role === 'customer_service') csIds.push(p.telegramUserId);
      if (p.role === 'management') adminIds.push(p.telegramUserId);
    }
  } else {
    // TELEGRAM_CAPTAIN_ROOMS format: "111:vault,alchemist;222:architect"
    captainRooms = Object.fromEntries(String(env.TELEGRAM_CAPTAIN_ROOMS || '').split(';').filter(Boolean)
      .map((e) => { const [id, rooms] = e.split(':'); return [Number(id), (rooms || '').split(',').map((r) => fromCockpitRoom(r.trim())).filter(Boolean)]; }));
    csIds = ids(env.TELEGRAM_CS_IDS);
    adminIds = ids(env.TELEGRAM_ADMIN_IDS);
  }
  const chat = Number(env.TELEGRAM_ALLOWED_CHAT_ID);
  const rules = settingsDoc?.staticTexts?.noticeRules?.text;
  return { allowedChatId: Number.isSafeInteger(chat) && chat !== 0 ? chat : null, captainRooms, csIds, adminIds, helpText: typeof rules === 'string' && rules.trim() ? rules : null };
}
