// Draft flow for plain notices (Task 2, 2026-12-20): type a notice, tap rooms, then times. Memory KV with a
// controllable clock; synthetic users and invented text only; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMemoryKv } from '../lib/kv.js';
import { listNotices, loadNoticeRecords, FAULT_MAX_MS } from '../lib/notices.js';
import { amsterdamToMs } from '../lib/time.js';
import { startDraft, applyTap, applyText, draftView, draftForReply, setDraftMessage, parseTypedTime, DRAFT_TTL_MS } from '../lib/notice-drafts.js';
import { WEBHOOK_ALLOWED_UPDATES, sendTelegram, editTelegram, answerCallback } from '../lib/telegram.js';

const T0 = Date.parse('2026-12-20T10:00:00.000Z'); // 11:00 in Amsterdam
const H = 3600 * 1000;
const AUTHOR = 7001, OTHER = 7002, CHAT = -1001;
const ALL = ['alchemist', 'architect', 'vault', 'brainfog', 'all'];

function setup() {
  let clock = T0;
  const kv = createMemoryKv({ now: () => clock });
  return { kv, now: () => clock, at: (t) => { clock = t; } };
}
const begin = (s, extra = {}) => startDraft({
  authorId: AUTHOR, authorName: 'Testa', chatId: CHAT, messageId: 900, line: 'Vault: lamp 3 flickers.',
  suggestedRooms: ['vault'], allowedRooms: ALL, kind: 'message', ...extra,
}, { kv: s.kv, now: s.now() });
const tap = (s, d, action, who = AUTHOR) => applyTap(d.id, who, action, { kv: s.kv, now: s.now() });
const buttons = (view) => (view.replyMarkup?.inline_keyboard || []).flat();
const labels = (view) => buttons(view).map((b) => b.text);
const data = (view) => buttons(view).map((b) => b.callback_data);

test('local Amsterdam time to ms, also across both DST changes', () => {
  assert.equal(amsterdamToMs('2026-12-21', '09:00'), Date.parse('2026-12-21T08:00:00Z'));
  assert.equal(amsterdamToMs('2026-03-28', '12:00'), Date.parse('2026-03-28T11:00:00Z'));
  assert.equal(amsterdamToMs('2026-03-29', '12:00'), Date.parse('2026-03-29T10:00:00Z'));
  assert.equal(amsterdamToMs('2026-10-25', '12:00'), Date.parse('2026-10-25T11:00:00Z'));
  assert.equal(amsterdamToMs('2026-10-24', '23:59'), Date.parse('2026-10-24T21:59:00Z'));
});

test('a draft preselects the AI suggestion; r:vault toggles; next shows the time buttons', async () => {
  const s = setup();
  const d = await begin(s);
  assert.match(d.id, /^[A-Za-z0-9]{8}$/);
  assert.deepEqual(d.rooms, ['vault']);
  const v0 = draftView(d, { now: s.now() });
  assert.match(v0.text, /Vault: lamp 3 flickers\./);
  assert.ok(labels(v0).some((l) => /Vault/.test(l) && l.startsWith('\u2713')), 'the suggested room is ticked');
  assert.ok(data(v0).every((x) => Buffer.byteLength(x) < 64 && x.startsWith(`d:${d.id}:`)));
  assert.ok(labels(v0).includes('Next') && labels(v0).includes('Cancel'));
  const off = await tap(s, d, 'r:vault');
  assert.deepEqual(off.draft.rooms, []);
  const refused = await tap(s, d, 'next');
  assert.match(refused.answer, /room/i); assert.equal(refused.draft.step, 'rooms');
  await tap(s, d, 'r:vault'); await tap(s, d, 'r:architect');
  const next = await tap(s, d, 'next');
  assert.deepEqual(next.draft.rooms, ['vault', 'architect']);
  assert.deepEqual(labels(next.view), ['Now, 48 hours', 'Change times', 'Cancel']);
});

test('r:all clears single rooms and a room clears all; r:all only appears when allowed', async () => {
  const s = setup();
  const d = await begin(s);
  assert.deepEqual((await tap(s, d, 'r:all')).draft.rooms, ['all']);
  assert.deepEqual((await tap(s, d, 'r:alchemist')).draft.rooms, ['alchemist']);
  assert.ok(data(draftView(d)).includes(`d:${d.id}:r:all`));
  const limited = await begin(s, { allowedRooms: ['vault'] });
  assert.ok(!data(draftView(limited)).includes(`d:${limited.id}:r:all`));
  assert.ok(!data(draftView(limited)).includes(`d:${limited.id}:r:alchemist`));
  assert.ok((await tap(s, limited, 'r:all')).answer, 'a room outside the list is not taken');
});

test('now48 posts at once with startAt now, endAt now + 48 h and the chosen rooms', async () => {
  const s = setup();
  const d = await begin(s);
  await tap(s, d, 'r:brainfog');
  await tap(s, d, 'next');
  const out = await tap(s, d, 'now48');
  assert.ok(out.notice);
  const [n] = await listNotices({}, { kv: s.kv, now: s.now() });
  assert.equal(n.startAt, new Date(T0).toISOString());
  assert.equal(n.endAt, new Date(T0 + 48 * H).toISOString());
  assert.deepEqual(n.rooms, ['vault', 'brain-fog']);
  assert.equal(n.priority, 'normal'); assert.equal(n.source, 'telegram'); assert.equal(n.text, 'Vault: lamp 3 flickers.');
  assert.deepEqual(n.postedBy, { telegramUserId: AUTHOR, name: 'Testa' });
  const [rec] = await loadNoticeRecords({ kv: s.kv });
  assert.equal(rec.telegramRef, `${CHAT}:900`, 'a reply /delete to the original message still finds it');
  assert.match(out.view.text, /On screen \(The Vault, Sherlock's Brain Fog, 48 hours\)/);
  assert.equal(out.view.replyMarkup, null);
  assert.deepEqual(await tap(s, d, 'now48'), { refused: 'done' }, 'a second tap does not post again');
});

test('a fault suggestion makes Until solved the default; e:solved posts a fault capped at 14 days', async () => {
  const s = setup();
  const d = await begin(s, { kind: 'fault', suggestedRooms: ['all'] });
  const next = await tap(s, d, 'next');
  assert.deepEqual(labels(next.view), ['Until solved', 'Now, 48 hours', 'Change times', 'Cancel']);
  const out = await tap(s, d, 'e:solved');
  assert.ok(out.notice);
  const [n] = await listNotices({}, { kv: s.kv, now: s.now() });
  assert.equal(n.priority, 'fault'); assert.deepEqual(n.rooms, []);
  assert.ok(Date.parse(n.endAt) <= T0 + FAULT_MAX_MS);
  assert.match(out.view.text, /Fault on screen \(all rooms, stays until \/solved\)/);
});

test('change times: s:tom9 is 09:00 Amsterdam tomorrow; end of day; summary; post schedules it', async () => {
  const s = setup();
  const d = await begin(s);
  await tap(s, d, 'next');
  const start = await tap(s, d, 'times');
  assert.deepEqual(labels(start.view), ['Now', 'In 1 hour', 'Today 18:00', 'Tomorrow 09:00', 'Cancel']);
  const end = await tap(s, d, 's:tom9');
  assert.equal(end.draft.start, Date.parse('2026-12-21T08:00:00Z'));
  assert.deepEqual(labels(end.view), ['4 hours', 'End of day', '48 hours', 'Until solved', 'Cancel']);
  const sum = await tap(s, d, 'e:eod');
  assert.deepEqual(labels(sum.view), ['Post', 'Cancel']);
  const out = await tap(s, d, 'post');
  assert.ok(out.notice);
  const [n] = await listNotices({ status: 'all' }, { kv: s.kv, now: s.now() });
  assert.equal(n.status, 'scheduled');
  assert.equal(n.startAt, '2026-12-21T08:00:00.000Z');
  assert.equal(n.endAt, '2026-12-21T22:59:00.000Z');
  assert.match(out.view.text, /^Scheduled \(The Vault, tomorrow 09:00 until tomorrow 23:59\)/);
});

test('Today 18:00 in the past is refused; 4 hours is relative to the chosen start', async () => {
  const s = setup();
  s.at(Date.parse('2026-12-20T17:30:00Z')); // 18:30 Amsterdam
  const d = await begin(s);
  await tap(s, d, 'next'); await tap(s, d, 'times');
  const late = await tap(s, d, 's:18');
  assert.match(late.answer, /passed/); assert.equal(late.draft.step, 'start');
  await tap(s, d, 's:1h');
  await tap(s, d, 'e:4h');
  await tap(s, d, 'post');
  const [n] = await listNotices({ status: 'all' }, { kv: s.kv, now: s.now() });
  assert.equal(Date.parse(n.endAt) - Date.parse(n.startAt), 4 * H);
  assert.equal(n.startAt, '2026-12-20T18:30:00.000Z');
});

test('no 7 days: the button and action are gone; a typed end over 48 hours is refused, nothing posted', async () => {
  const s = setup();
  const d = await begin(s);
  await tap(s, d, 'next'); await tap(s, d, 'times');
  const end = await tap(s, d, 's:now');
  assert.ok(!data(end.view).includes(`d:${d.id}:e:7d`));
  assert.equal((await tap(s, d, 'e:7d')).draft.step, 'end', 'an old 7d tap changes nothing');
  const r = await applyText(d.id, AUTHOR, '23-12 10:00', { kv: s.kv, now: s.now() });
  assert.match(r.answer, /at most 48 hours/); assert.equal(r.draft.step, 'end');
  assert.equal((await listNotices({ status: 'all' }, { kv: s.kv, now: s.now() })).length, 0);
});

test('typed times: 18:00 today, 21-12 18:00 that date; past, too far and end before start are refused', async () => {
  const s = setup();
  const d = await begin(s);
  await tap(s, d, 'next'); await tap(s, d, 'times');
  assert.match((await applyText(d.id, AUTHOR, '09:00', { kv: s.kv, now: s.now() })).answer, /passed/);
  assert.match((await applyText(d.id, AUTHOR, '25-01 10:00', { kv: s.kv, now: s.now() })).answer, /30 days/);
  assert.match((await applyText(d.id, AUTHOR, '19-12 10:00', { kv: s.kv, now: s.now() })).answer, /^That time has passed\.$/, 'yesterday is not next year');
  assert.match((await applyText(d.id, AUTHOR, 'tonight', { kv: s.kv, now: s.now() })).answer, /18:00/);
  const a = await applyText(d.id, AUTHOR, '18:00', { kv: s.kv, now: s.now() });
  assert.equal(a.draft.start, Date.parse('2026-12-20T17:00:00Z')); assert.equal(a.draft.step, 'end');
  assert.match((await applyText(d.id, AUTHOR, '17:00', { kv: s.kv, now: s.now() })).answer, /after the start/);
  const b = await applyText(d.id, AUTHOR, '21-12 18:00', { kv: s.kv, now: s.now() });
  assert.equal(b.draft.step, 'confirm');
  await tap(s, d, 'post');
  const [n] = await listNotices({ status: 'all' }, { kv: s.kv, now: s.now() });
  assert.equal(n.startAt, '2026-12-20T17:00:00.000Z'); assert.equal(n.endAt, '2026-12-21T17:00:00.000Z');
  const d2 = await begin(s, { messageId: 901 });
  await tap(s, d2, 'next'); await tap(s, d2, 'times');
  const c = await applyText(d2.id, AUTHOR, '21-12 18:00', { kv: s.kv, now: s.now() });
  assert.equal(c.draft.start, Date.parse('2026-12-21T17:00:00Z'));
  assert.equal((await applyText(d2.id, OTHER, '22:00', { kv: s.kv, now: s.now() })).refused, 'not_author');
});

test('only the author can tap; after 30 minutes the draft has expired', async () => {
  const s = setup();
  const d = await begin(s);
  const other = await tap(s, d, 'r:vault', OTHER);
  assert.equal(other.refused, 'not_author'); assert.equal(other.draft.authorName, 'Testa');
  assert.deepEqual((await tap(s, d, 'r:vault')).draft.rooms, []);
  s.at(s.now() + DRAFT_TTL_MS + 1000);
  assert.deepEqual(await tap(s, d, 'next'), { refused: 'expired' });
});

test('cancel deletes the draft; the bot message id leads back to the draft', async () => {
  const s = setup();
  const d = await begin(s);
  await setDraftMessage(d, 4242, { kv: s.kv, now: s.now() });
  assert.equal((await draftForReply(CHAT, 4242, { kv: s.kv, now: s.now() })).id, d.id);
  const out = await tap(s, d, 'cancel');
  assert.match(out.view.text, /Cancelled/); assert.equal(out.view.replyMarkup, null);
  assert.equal(await draftForReply(CHAT, 4242, { kv: s.kv, now: s.now() }), null);
  assert.deepEqual(await tap(s, d, 'next'), { refused: 'expired' });
});

test('posting runs the duplicate check again', async () => {
  const s = setup();
  for (const m of [910, 911]) {
    const d = await begin(s, { messageId: m });
    await tap(s, d, 'next');
    const out = await tap(s, d, 'now48');
    if (m === 910) assert.ok(out.notice);
    else { assert.match(out.answer, /already on the screen/); assert.equal(out.notice, undefined); }
  }
  assert.equal((await listNotices({}, { kv: s.kv, now: s.now() })).length, 1);
});

test('telegram-setup asks Telegram for callback_query updates too', () => {
  assert.ok(WEBHOOK_ALLOWED_UPDATES.includes('callback_query'));
  assert.ok(WEBHOOK_ALLOWED_UPDATES.includes('message') && WEBHOOK_ALLOWED_UPDATES.includes('edited_message'));
  assert.match(readFileSync(new URL('../api/telegram-setup.js', import.meta.url), 'utf8'), /allowed_updates: WEBHOOK_ALLOWED_UPDATES/);
});

test('Telegram calls: send returns the message id and replies with buttons; edit ignores "not modified"', async () => {
  const env = { TELEGRAM_BOT_TOKEN: 'test-token-not-real' };
  const calls = [];
  const fake = (status, json) => async (url, opts) => { calls.push({ url, body: JSON.parse(opts.body) }); return { ok: status === 200, status, json: async () => json }; };
  const markup = { inline_keyboard: [[{ text: 'Next', callback_data: 'd:AAAAAAAA:next' }]] };
  assert.equal(await sendTelegram(CHAT, 'hi', { env, fetchImpl: fake(200, { ok: true, result: { message_id: 55 } }), replyMarkup: markup, replyTo: 9 }), 55);
  assert.match(calls[0].url, /\/sendMessage$/);
  assert.deepEqual(calls[0].body.reply_markup, markup); assert.equal(calls[0].body.reply_parameters.message_id, 9);
  await editTelegram(CHAT, 55, 'same', { env, fetchImpl: fake(400, { ok: false, description: 'Bad Request: message is not modified' }) });
  await assert.rejects(editTelegram(CHAT, 55, 'x', { env, fetchImpl: fake(400, { ok: false, description: 'Bad Request: message to edit not found' }) }));
  await answerCallback('cq1', 'Only Testa can choose here.', { env, fetchImpl: fake(200, { ok: true }) });
  assert.deepEqual(calls.at(-1).body, { callback_query_id: 'cq1', text: 'Only Testa can choose here.' });
});

test('a double tap posts once: the second tap, while the first is still posting, cannot confirm', async () => {
  const s = setup();
  const d = await begin(s);
  await tap(s, d, 'next');
  const [a, b] = await Promise.all([tap(s, d, 'now48'), tap(s, d, 'now48')]);
  assert.equal([a, b].filter((x) => x.notice).length, 1);
  assert.equal([a, b].filter((x) => x.refused === 'unconfirmed').length, 1, 'no notice id yet: the bot does not claim it is posted');
  assert.equal((await listNotices({}, { kv: s.kv, now: s.now() })).length, 1);
});

// ---- Task 3 review fixes ----
test('cancel claims the same done key as post: a claim already taken is refused and keeps the draft', async () => {
  const s = setup();
  const d = await begin(s);
  await s.kv.set(`tgdraftdone:${d.id}`, 'pending', { ttlSec: 600 }); // a post is in flight
  assert.deepEqual(await tap(s, d, 'cancel'), { refused: 'unconfirmed' });
  assert.ok(await s.kv.get(`tgdraft:${d.id}`), 'the draft is still there');
  const d2 = await begin(s);
  assert.match((await tap(s, d2, 'cancel')).view.text, /Cancelled/);
  assert.deepEqual(await tap(s, d2, 'post'), { refused: 'expired' }, 'after a cancel no post can follow on a stale copy');
});

test('a post that validation refuses sends the draft back to the end step with the reason', async () => {
  const s = setup();
  const d = await begin(s);
  await tap(s, d, 'next'); await tap(s, d, 'times'); await tap(s, d, 's:1h');
  await applyText(d.id, AUTHOR, '12:30', { kv: s.kv, now: s.now() });
  const stored = await s.kv.get(`tgdraft:${d.id}`);
  assert.equal(stored.step, 'confirm');
  s.at(T0 + 2 * H); // the planned end is now before "now": createNotice refuses the dates
  await s.kv.set(`tgdraft:${d.id}`, { ...stored, expiresAt: s.now() + 600000 }, { ttlSec: 600 });
  const r = await tap(s, d, 'post');
  assert.equal(r.notice, undefined);
  assert.match(r.answer, /after|future/i);
  assert.match(r.view.text, /Pick an end/);
  assert.equal((await s.kv.get(`tgdraft:${d.id}`)).step, 'end');
  assert.equal((await s.kv.get(`tgdraft:${d.id}`)).end, null);
  assert.equal((await listNotices({}, { kv: s.kv, now: s.now() })).length, 0);
  const again = await tap(s, d, 'e:4h');
  assert.equal(again.draft.step, 'confirm', 'the author can pick a new end and post');
  assert.ok((await tap(s, d, 'post')).notice);
});

test('an error after createNotice keeps the claim: a second tap cannot post twice', async () => {
  const s = setup();
  const d = await begin(s);
  await tap(s, d, 'next');
  const flaky = { ...s.kv, del: async (k) => { if (k.startsWith('tgdraft:')) throw new Error('kv down'); return s.kv.del(k); } };
  await assert.rejects(applyTap(d.id, AUTHOR, 'now48', { kv: flaky, now: s.now() }), /kv down/);
  assert.equal((await listNotices({}, { kv: s.kv, now: s.now() })).length, 1);
  assert.deepEqual(await tap(s, d, 'now48'), { refused: 'done' });
  assert.equal((await listNotices({}, { kv: s.kv, now: s.now() })).length, 1);
});

test('a typed date: a few days back has passed, a date far back is next year, a January date late in December is next year', () => {
  const dec20 = Date.parse('2026-12-20T10:00:00Z'), dec30 = Date.parse('2026-12-30T10:00:00Z');
  assert.deepEqual(parseTypedTime('19-12 10:00', dec20), { problem: 'That time has passed.' });
  assert.deepEqual(parseTypedTime('20-11 12:00', dec20), { problem: 'That time has passed.' }, 'just under 30 days back');
  assert.deepEqual(parseTypedTime('19-11 10:00', dec20), { problem: 'At most 30 days ahead.' }, 'more than 30 days back means next year');
  assert.deepEqual(parseTypedTime('02-01 10:00', dec30), { ms: amsterdamToMs('2027-01-02', '10:00') });
  assert.deepEqual(parseTypedTime('31-02 10:00', dec20), { problem: 'Use a time like 18:00 or 21-12 18:00.' });
});

test('a KV error before anything is posted: the next tap says it could not confirm, not "Already posted"', async () => {
  const s = setup();
  const d = await begin(s);
  await tap(s, d, 'next');
  let fail = true;
  const flaky = { ...s.kv, zrange: async (k) => { if (fail) { fail = false; throw new Error('kv down'); } return s.kv.zrange(k); } };
  await assert.rejects(applyTap(d.id, AUTHOR, 'now48', { kv: flaky, now: s.now() }), /kv down/);
  assert.equal((await listNotices({}, { kv: s.kv, now: s.now() })).length, 0, 'nothing was posted');
  assert.deepEqual(await tap(s, d, 'now48'), { refused: 'unconfirmed' });
  assert.equal((await listNotices({}, { kv: s.kv, now: s.now() })).length, 0);
});

test('the posting claim holds the notice id, so a late tap after the draft is gone still says posted', async () => {
  const s = setup();
  const d = await begin(s);
  await tap(s, d, 'next');
  const r = await tap(s, d, 'now48');
  assert.equal(await s.kv.get(`tgdraftdone:${d.id}`), r.notice.id);
  assert.deepEqual(await tap(s, d, 'now48'), { refused: 'done' });
  const c = await begin(s);
  await tap(s, c, 'cancel');
  assert.deepEqual(await tap(s, c, 'next'), { refused: 'expired' });
});
