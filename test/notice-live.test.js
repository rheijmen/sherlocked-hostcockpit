// /live (Task 3, 2026-12-20): the yellow bar as a list with a Remove button per notice. Memory KV with a
// controllable clock; synthetic users and invented text only; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryKv } from '../lib/kv.js';
import { createNotice, listNotices, loadNoticeRecords, deleteNotice } from '../lib/notices.js';
import { handleNoticeUpdate } from '../lib/telegram.js';
import { liveView } from '../lib/notice-live.js';
import { HELP_TEXT } from '../lib/notice-bot.js';

const T0 = Date.parse('2026-12-20T10:00:00.000Z'); // 11:00 in Amsterdam
const H = 3600 * 1000;
const CHAT = -1001, MEMBER = 7001, OTHER_CHAT = -2002;
const config = { allowedChatId: CHAT };
const iso = (ms) => new Date(ms).toISOString();

function setup() {
  const kv = createMemoryKv({ now: () => T0 });
  const log = { sent: [], edited: [], answered: [] };
  const deps = { config, kv, now: T0, ai: async () => { throw new Error('no AI'); } };
  const io = {
    env: {},
    send: async (chat, text, o = {}) => { log.sent.push({ chat, text, ...o }); return 500 + log.sent.length; },
    edit: async (chat, id, text, o = {}) => { log.edited.push({ chat, id, text, ...o }); },
    answer: async (id, text) => { log.answered.push({ id, text }); },
    deps,
  };
  return { kv, log, io };
}
const post = (s, o = {}) => createNotice({ text: 'Lamp 3 flickers.', rooms: ['vault'], priority: 'normal', source: 'os', startAt: iso(T0 - H), endAt: iso(T0 + 5 * H), ...o }, { kv: s.kv, now: T0 });
let uid = 1000;
const cmd = (text, { chat = CHAT, type = 'supergroup', from = MEMBER, extra = {} } = {}) => ({ update_id: uid, message: { message_id: uid++, date: Math.floor(T0 / 1000), chat: { id: chat, type }, from: { id: from, first_name: 'Testa' }, text, ...extra } });
const tapUpdate = (id, { chat = CHAT, from = MEMBER, bot = false, data } = {}) => ({ update_id: uid++, callback_query: { id: `cq${uid}`, from: { id: from, is_bot: bot, first_name: 'Testa' }, message: { message_id: 600, chat: { id: chat, type: 'supergroup' } }, data: data ?? `l:${id}:rm` } });
const buttons = (m) => (m?.inline_keyboard || []).flat();

test('/live lists active and scheduled notices: faults first, then by start; room, text, until or from', async () => {
  const s = setup();
  const later = await post(s, { text: 'Scheduled lamp swap.', rooms: ['architect'], startAt: iso(T0 + 20 * H), endAt: iso(T0 + 30 * H) });
  const normal = await post(s, { text: 'Lamp 3 flickers.', rooms: ['vault'] });
  const fault = await post(s, { text: 'Door 2 is stuck.', rooms: [], priority: 'fault', startAt: iso(T0 - 2 * H), endAt: iso(T0 + 10 * H) });
  await post(s, { text: 'Old one.', startAt: iso(T0 - 5 * H), endAt: iso(T0 - H) }).catch(() => {}); // expired: rejected or not listed
  const out = await handleNoticeUpdate(cmd('/live'), s.io);
  assert.equal(s.log.sent.length, 1);
  const { text, replyMarkup, chat } = s.log.sent[0];
  assert.equal(chat, CHAT);
  const lines = text.split('\n').filter((l) => /^\d+\./.test(l));
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^1\. .*All rooms.*Door 2 is stuck\..*until solved/);
  assert.match(lines[1], /^2\. .*The Vault.*Lamp 3 flickers\..*until today 16:00/);
  assert.match(lines[2], /^3\. .*The Architect.*Scheduled lamp swap\..*from tomorrow 07:00 until tomorrow 17:00/);
  assert.deepEqual(buttons(replyMarkup).map((b) => b.text), ['Remove 1', 'Remove 2', 'Remove 3']);
  assert.deepEqual(buttons(replyMarkup).map((b) => b.callback_data), [`l:${fault.id}:rm`, `l:${normal.id}:rm`, `l:${later.id}:rm`]);
  assert.ok(buttons(replyMarkup).every((b) => Buffer.byteLength(b.callback_data) < 64));
  assert.ok(!/[\u2013\u2014]/.test(text), 'no em or en dashes');
  assert.equal(out.via, 'live');
});

test('/nu and /live@botname work; nothing live says so, without buttons', async () => {
  const s = setup();
  await handleNoticeUpdate(cmd('/nu'), s.io);
  await handleNoticeUpdate(cmd('/live@hostdesk_bot'), s.io);
  assert.equal(s.log.sent.length, 2);
  for (const m of s.log.sent) { assert.equal(m.text, 'Nothing in the yellow bar.'); assert.equal(m.replyMarkup, undefined); }
});

test('/live outside the allowed group: a private chat gets the redirect, another group is ignored', async () => {
  const s = setup();
  await post(s);
  await handleNoticeUpdate(cmd('/live', { chat: 55, type: 'private' }), s.io);
  assert.equal(s.log.sent.length, 1);
  assert.match(s.log.sent[0].text, /hostdesk bot/);
  assert.equal(s.log.sent[0].replyMarkup, undefined);
  await handleNoticeUpdate(cmd('/live', { chat: OTHER_CHAT }), s.io);
  assert.equal(s.log.sent.length, 1, 'another group: nothing sent');
});

test('Remove by a group member deletes the notice, records telegram:<uid>, rebuilds the list, answers', async () => {
  const s = setup();
  const a = await post(s, { text: 'Lamp 3 flickers.' });
  const b = await post(s, { text: 'Chest 2 is jammed.', rooms: ['alchemist'] });
  await handleNoticeUpdate(tapUpdate(a.id), s.io);
  assert.deepEqual((await listNotices({}, { kv: s.kv, now: T0 })).map((n) => n.id), [b.id]);
  const gone = (await listNotices({ status: 'all' }, { kv: s.kv, now: T0 })).find((n) => n.id === a.id);
  assert.equal(gone.deletedBy, `telegram:${MEMBER}`);
  assert.deepEqual(s.log.answered.map((x) => x.text), ['Removed.']);
  const e = s.log.edited[0];
  assert.equal(e.chat, CHAT); assert.equal(e.id, 600);
  assert.match(e.text, /Chest 2 is jammed\./); assert.ok(!/Lamp 3/.test(e.text));
  assert.deepEqual(buttons(e.replyMarkup).map((x) => x.callback_data), [`l:${b.id}:rm`]);
});

test('removing the last one leaves "Nothing in the yellow bar." and no buttons', async () => {
  const s = setup();
  const a = await post(s);
  await handleNoticeUpdate(tapUpdate(a.id), s.io);
  assert.equal(s.log.edited[0].text, 'Nothing in the yellow bar.');
  assert.equal(s.log.edited[0].replyMarkup, undefined);
});

test('already gone (deleted in OS, deleted before, expired, unknown): "Already removed." and the list is rebuilt', async () => {
  const s = setup();
  const a = await post(s, { text: 'Lamp 3 flickers.' });
  const b = await post(s, { text: 'Chest 2 is jammed.' });
  await deleteNotice(a.id, 'os:rik@example.invalid', { kv: s.kv, now: T0 });
  await handleNoticeUpdate(tapUpdate(a.id), s.io);
  assert.deepEqual(s.log.answered.map((x) => x.text), ['Already removed.']);
  assert.match(s.log.edited[0].text, /Chest 2/); assert.ok(!/Lamp 3/.test(s.log.edited[0].text));
  const rec = (await loadNoticeRecords({ kv: s.kv })).find((n) => n.id === a.id);
  assert.equal(rec.deletedBy, 'os:rik@example.invalid', 'a second remove does not overwrite who removed it');
  await handleNoticeUpdate(tapUpdate('ntc_DOESNOTEXIST'), s.io);
  assert.equal(s.log.answered[1].text, 'Already removed.');
  assert.equal((await listNotices({}, { kv: s.kv, now: T0 })).length, 1);
  assert.ok(b.id);
});

test('a tap from outside the allowed group, or from a bot, is answered and deletes nothing', async () => {
  const s = setup();
  const a = await post(s);
  await handleNoticeUpdate(tapUpdate(a.id, { chat: OTHER_CHAT }), s.io);
  await handleNoticeUpdate(tapUpdate(a.id, { bot: true }), s.io);
  assert.equal(s.log.answered.length, 2, 'every tap is answered');
  assert.equal(s.log.edited.length, 0);
  assert.equal((await listNotices({}, { kv: s.kv, now: T0 })).length, 1);
});

test('a malformed l: callback deletes nothing and is answered', async () => {
  const s = setup();
  const a = await post(s);
  for (const data of ['l:', `l:${a.id}`, `l:${a.id}:zz`, 'l:../x:rm']) await handleNoticeUpdate(tapUpdate(a.id, { data }), s.io);
  assert.equal(s.log.answered.length, 4);
  assert.equal((await listNotices({}, { kv: s.kv, now: T0 })).length, 1);
});

test('a long list stops before the Telegram limits and ends with "and N more in Sherlocked OS"', () => {
  const notices = Array.from({ length: 150 }, (_, i) => ({
    id: `ntc_${String(i).padStart(12, 'A')}`, text: `Notice number ${i} ${'x'.repeat(150)}`, rooms: ['vault'], priority: 'normal',
    startAt: iso(T0 - H), endAt: iso(T0 + H),
  }));
  const v = liveView(notices, T0);
  assert.ok(v.text.length <= 4096);
  assert.ok(buttons(v.replyMarkup).length <= 100);
  const shown = buttons(v.replyMarkup).length;
  assert.ok(shown > 0 && shown < 150);
  assert.match(v.text, new RegExp(`and ${150 - shown} more in Sherlocked OS`));
  const many = Array.from({ length: 300 }, (_, i) => ({ id: `ntc_${String(i).padStart(12, 'B')}`, text: 'Hi there', rooms: [], priority: 'normal', startAt: iso(T0 - H), endAt: iso(T0 + H) }));
  const w = liveView(many, T0);
  assert.ok(buttons(w.replyMarkup).length <= 100 && w.text.length <= 4096);
});

test('HELP_TEXT mentions /live and the type, tap, times flow; no dashes', () => {
  assert.match(HELP_TEXT, /\/live/);
  assert.match(HELP_TEXT, /type the notice, tap the rooms, then the times/i);
  assert.ok(!/[\u2013\u2014]/.test(HELP_TEXT));
});

test('two Remove taps at the same moment: exactly one says Removed., the other Already removed.', async () => {
  const s = setup();
  const n = await post(s);
  const [a, b] = await Promise.all([handleNoticeUpdate(tapUpdate(n.id, { from: MEMBER }), s.io), handleNoticeUpdate(tapUpdate(n.id, { from: MEMBER + 1 }), s.io)]);
  assert.deepEqual([a.removed, b.removed].sort(), [false, true]);
  assert.deepEqual(s.log.answered.map((x) => x.text).sort(), ['Already removed.', 'Removed.']);
  const [rec] = await listNotices({ status: 'all' }, { kv: s.kv, now: T0 });
  assert.equal(rec.deletedBy, `telegram:${[a, b][0].removed ? MEMBER : MEMBER + 1}`, 'deletedBy is the tap that won');
});
