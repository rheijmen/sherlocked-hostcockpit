// Room updates for Mrs. Hudson (decision 30, Rik 2026-12-16): staff information about a room, a third kind next
// to notice (48 hours) and fault (14 days). Kept 8 weeks, then dropped automatically. Shown at once; delete afterwards.
// Captured with  /update <room|all> <text>  in the existing notices group. No guest names (house rule), and the
// fixed rules of the notices bot apply: listed posters, captains for their own rooms, no phone, e-mail or link.
// Kept small on purpose: the source may become the Trello Maintenance board instead (docs/streams/hudson.md, question 15).
import { getKv } from './kv.js';
import { ROOMS, OFF_COCKPIT, offCockpitText, gate, textProblem } from './notice-bot.js';
import { toCockpitRoom } from './notice-bot-store.js';
import { hudsonEnabled } from './hudson.js';

export const UPDATE_TTL_SEC = 56 * 24 * 3600;
export const UPDATE_LIMITS = { minLen: 3, maxLen: 300, maxPerRoom: 50, dedupeMs: 10 * 60 * 1000 };
const INDEX = 'hud:updates';
const key = (id) => `hud:u:${id}`;
const where = (room) => (room === 'all' ? 'all rooms' : ROOMS[room] || room);

// ---- Store: one key per update with its own expiry, plus an index that is cleaned on read. ----
export async function listUpdates({ kv = getKv() } = {}) {
  const ids = await kv.zrange(INDEX);
  if (!ids.length) return [];
  const rows = await kv.mget(ids.map(key));
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    if (rows[i]) out.push(rows[i]); else await kv.zrem(INDEX, ids[i]); // expired: forget the index entry too
  }
  return out;
}
export async function saveUpdate(u, { kv = getKv(), now = Date.now() } = {}) {
  const left = Math.floor((Date.parse(u.postedAt) + UPDATE_TTL_SEC * 1000 - now) / 1000);
  if (left <= 0) return false;
  await kv.set(key(u.id), u, { ttlSec: left });
  await kv.zadd(INDEX, Date.parse(u.postedAt), u.id);
  return true;
}
export async function deleteUpdate(id, { kv = getKv() } = {}) {
  await kv.del(key(id));
  await kv.zrem(INDEX, id);
}

// ---- Telegram: /update and /delete on an update. Returns null when the message is not ours (notices bot goes on). ----
export function parseUpdateCommand(update) {
  const msg = update?.message || update?.edited_message;
  if (!msg || typeof msg.text !== 'string') return null;
  const m = msg.text.trim().match(/^\/([a-z]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  const cmd = m[1].toLowerCase();
  if ((cmd === 'delete' || cmd === 'weg') && msg.reply_to_message) return { action: 'delete', id: `${msg.chat.id}:${msg.reply_to_message.message_id}` };
  if (cmd !== 'update') return null;
  const [first = '', ...rest] = (m[2] || '').trim().split(/\s+/);
  const room = ['all', 'alle'].includes(first.toLowerCase()) ? 'all' : first.toLowerCase().replace(/[^a-z]/g, '');
  return { action: 'save', id: `${msg.chat.id}:${msg.message_id}`, room, text: rest.join(' ').trim(), edited: Boolean(update.edited_message) };
}

const USAGE = 'Use: /update room text, for example /update vault new lock on chest 2. Rooms: vault, architect, alchemist, brainfog, or all.';

export async function handleHudsonUpdate(update, { config, store, kv = getKv(), now = Date.now(), env = process.env } = {}) {
  // Off unless switched on. HUDSON_CAPTURE=1 saves updates while the panel stays hidden (HUDSON_ENABLED off),
  // so the list can fill before hosts see it. Both off: the notices bot answers as before.
  if (env.HUDSON_CAPTURE !== '1' && !hudsonEnabled(env)) return null;
  const cmd = parseUpdateCommand(update);
  if (!cmd) return null;
  const msg = update.message || update.edited_message;
  if (!['group', 'supergroup'].includes(msg.chat?.type) || msg.chat.id !== config.allowedChatId) return null;
  const refuse = (text) => ({ hudson: true, accepted: false, replies: text ? [text] : [] });

  if (cmd.action === 'delete') {
    const all = await listUpdates({ kv });
    const u = all.find((x) => x.id === cmd.id);
    if (!u) return null;                                  // not an update: let the notices bot handle /delete
    const g = await gate(msg, config, store, now);
    if (g.stop) return refuse(g.stop.silent ? '' : g.stop.reason);
    const { isAdmin, isCs, ownRooms, uid } = g.who;
    const own = u.authorId === uid || (u.room !== 'all' && ownRooms.map(toCockpitRoom).includes(u.room));
    if (!isAdmin && !isCs && !own) return refuse('You can only remove updates for your own room(s).');
    await deleteUpdate(u.id, { kv });
    return { hudson: true, accepted: true, kind: 'delete', target: u.room, replies: ['Update removed.'] };
  }

  const g = await gate(msg, config, store, now);
  if (g.stop) return refuse(g.stop.silent ? '' : g.stop.reason);
  const { isAdmin, isCs, ownRooms, role, uid } = g.who;
  if (msg.forward_origin || msg.forward_date) return refuse('Forwarded messages are not saved. Type the update yourself.');
  if (OFF_COCKPIT[cmd.room]) return refuse(offCockpitText(cmd.room).replace('Notice not posted.', 'Update not saved.'));
  if (cmd.room !== 'all' && !ROOMS[cmd.room]) return refuse(USAGE);
  if (cmd.room === 'all' && !isAdmin && !isCs) return refuse('/update all is for customer service and management only. Pick a room, e.g. /update vault text.');
  if (cmd.room !== 'all' && !isAdmin && !isCs && !ownRooms.includes(cmd.room))
    return refuse(`You can only post updates for your own room(s): ${ownRooms.map(where).join(', ')}.`);
  if (cmd.text.length < UPDATE_LIMITS.minLen) return refuse(USAGE);
  if (cmd.text.length > UPDATE_LIMITS.maxLen) return refuse(`Update is too long (max ${UPDATE_LIMITS.maxLen} characters). Please shorten it.`);
  const problem = textProblem(cmd.text);
  if (problem) return refuse(problem.replace('Notice not posted.', 'Update not saved.').replace('on the screen', 'in an update'));

  const room = cmd.room === 'all' ? 'all' : toCockpitRoom(cmd.room);
  const current = (await listUpdates({ kv })).filter((x) => x.room === room && x.id !== cmd.id);
  if (current.some((x) => x.text.toLowerCase() === cmd.text.toLowerCase() && now - Date.parse(x.postedAt) < UPDATE_LIMITS.dedupeMs)) return refuse('This update is already saved.');
  if (current.length >= UPDATE_LIMITS.maxPerRoom) return refuse(`${where(cmd.room)} already has ${UPDATE_LIMITS.maxPerRoom} updates (the maximum). Remove one first with /delete.`);

  // Stored: the text, the room, when, the poster's role and Telegram user id (for delete rights). No name.
  await saveUpdate({ id: cmd.id, room, text: cmd.text, postedAt: new Date((msg.date || Math.floor(now / 1000)) * 1000).toISOString(), by: role, authorId: uid, source: 'telegram' }, { kv, now });
  return { hudson: true, accepted: true, kind: 'update', target: room,
    replies: [`Update saved (${where(cmd.room)}, 8 weeks): "${cmd.text}" No guest names in updates. Wrong? Reply to your message with /delete.`] };
}
