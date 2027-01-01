// Notices bot wired into the cockpit: store adapter over lib/notices.js, config, routing and secret check.
// Synthetic updates and fake ids only; memory KV; no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryKv } from '../lib/kv.js';
import { listNotices, noticesForRooms, createNotice } from '../lib/notices.js';
import { processUpdate, createStore } from '../lib/notice-bot.js';
import { createKvNoticeStore, noticeBotConfig } from '../lib/notice-bot-store.js';
import { handleTelegramUpdate, webhookAuthorised } from '../lib/telegram.js';

const CHAT = -1009999999999, CAPTAIN = 2, ADMIN = 1, CS = 4;
const config = { allowedChatId: CHAT, captainRooms: { [CAPTAIN]: ['vault', 'brainfog'] }, csIds: [CS], adminIds: [ADMIN] };
let id = 500000;
const msg = (uid, text, extra = {}) => ({ update_id: id, message: { message_id: id++, date: Math.floor(Date.now() / 1000), chat: { id: CHAT, type: 'supergroup' }, from: { id: uid, first_name: 'Test' }, text, ...extra } });
const down = async () => { throw new Error('ai down'); };
const setup = () => { const kv = createMemoryKv(); return { kv, store: createKvNoticeStore({ kv }) }; };

test('rooms not on the cockpit are refused: command, fault, plain words and AI answer', async () => {
  const store = createStore();
  for (const t of ['/timecrimes Lamp kapot', '/storing parlay Deur klemt', '/opgelost timecrimes']) {
    const out = await processUpdate(msg(ADMIN, t), { config, store, ai: down });
    assert.equal(out.accepted, false); assert.match(out.replies[0], /is not on the cockpit/);
  }
  const says = async () => ({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Lamp kapot.' });
  const plain = await processUpdate(msg(CS, 'lamp in time crimes is kapot'), { config, store, ai: says });
  assert.match(plain.replies[0], /Time Crimes is not on the cockpit/);
  const ai = async () => ({ is_notice: true, rooms: ['parlay'], kind: 'message', line: 'Parlay: lamp kapot.' });
  const viaAi = await processUpdate(msg(CS, 'lamp boven is kapot'), { config, store, ai });
  assert.match(viaAi.replies[0], /Parlay-1 is not on the cockpit/);
  assert.equal(store.size(), 0);
});

test('a Telegram notice lands in the shared notices list with cockpit room ids', async () => {
  const { kv, store } = setup();
  const out = await processUpdate(msg(CAPTAIN, '/brainfog Kist 2 klemt'), { config, store, ai: down });
  assert.equal(out.accepted, true);
  const [n] = await listNotices({}, { kv });
  assert.deepEqual(n.rooms, ['brain-fog']); assert.equal(n.source, 'telegram'); assert.equal(n.priority, 'normal');
  assert.deepEqual(n.postedBy, { telegramUserId: CAPTAIN, name: 'Test' });
  assert.equal(n.telegramRef, undefined, 'the message ref stays out of the API shape');
  assert.equal((await noticesForRooms(['brain-fog'], { kv })).length, 1);
  await processUpdate(msg(ADMIN, '/storing alle Wifi ligt eruit'), { config, store, ai: down });
  const all = await noticesForRooms(['vault'], { kv });
  assert.equal(all[0].priority, 'fault'); assert.deepEqual(all[0].rooms, []);
});

test('edit replaces, /weg removes, both through the shared list', async () => {
  const { kv, store } = setup();
  const u = msg(CAPTAIN, '/vault Eerste versie');
  await processUpdate(u, { config, store, ai: down });
  await processUpdate({ update_id: 1, edited_message: { ...u.message, text: '/vault Tweede versie' } }, { config, store, ai: down });
  const list = await listNotices({}, { kv });
  assert.equal(list.length, 1); assert.equal(list[0].text, 'Tweede versie'); assert.equal(list[0].updatedBy, `telegram:${CAPTAIN}`);
  const w = await processUpdate(msg(CAPTAIN, '/weg', { reply_to_message: { message_id: u.message.message_id } }), { config, store, ai: down });
  assert.equal(w.accepted, true);
  assert.equal((await listNotices({}, { kv })).length, 0);
  assert.equal((await listNotices({ status: 'all' }, { kv }))[0].deletedBy, `telegram:${CAPTAIN}`);
});

test('/opgelost clears the room from faults; an OS fault on two rooms keeps the other room', async () => {
  const { kv, store } = setup();
  await createNotice({ text: 'Stroom wisselt', rooms: ['vault', 'architect'], priority: 'fault', source: 'os', postedBy: { email: 'os@example.invalid' } }, { kv });
  await processUpdate(msg(CAPTAIN, '/storing vault Deur 2 klemt'), { config, store, ai: down });
  await processUpdate(msg(CAPTAIN, '/opgelost vault'), { config, store, ai: down });
  const left = await listNotices({}, { kv });
  assert.equal(left.length, 1); assert.deepEqual(left[0].rooms, ['architect']);
});

test('duplicates are seen across the shared list; the redirect is remembered for an hour', async () => {
  const { store } = setup();
  assert.equal((await processUpdate(msg(CAPTAIN, '/vault Lamp 3 kapot'), { config, store, ai: down })).accepted, true);
  assert.match((await processUpdate(msg(CAPTAIN, '/vault lamp 3 KAPOT'), { config, store, ai: down })).replies[0], /already on the screen/);
  assert.equal(await store.reminderDue(CAPTAIN), true);
  assert.equal(await store.reminderDue(CAPTAIN), false);
});

test('config: OS posters win over env, brain-fog maps to the bot key', () => {
  const env = { TELEGRAM_ALLOWED_CHAT_ID: String(CHAT), TELEGRAM_CAPTAIN_ROOMS: '7:vault', TELEGRAM_CS_IDS: '8', TELEGRAM_ADMIN_IDS: '9' };
  const fromEnv = noticeBotConfig({ settings: { posters: [] } }, env);
  assert.deepEqual(fromEnv, { allowedChatId: CHAT, captainRooms: { 7: ['vault'] }, csIds: [8], adminIds: [9], helpText: null });
  const doc = { settings: { posters: [
    { telegramUserId: 11, name: 'A', role: 'captain', rooms: ['brain-fog', 'vault'] },
    { telegramUserId: 12, name: 'B', role: 'customer_service', rooms: [] },
    { telegramUserId: 13, name: 'C', role: 'management', rooms: [] }] } };
  assert.deepEqual(noticeBotConfig(doc, env), { allowedChatId: CHAT, captainRooms: { 11: ['brainfog', 'vault'] }, csIds: [12], adminIds: [13], helpText: null });
  assert.equal(noticeBotConfig(doc, {}).allowedChatId, null);
});

test('routing: everything goes to the notices bot (no link commands any more), inactive without a chat id', async () => {
  const kv = createMemoryKv();
  const sent = [];
  const send = async (chatId, text) => { sent.push({ chatId, text }); };
  const env = { TELEGRAM_ALLOWED_CHAT_ID: String(CHAT) };
  const deps = { kv, config, ai: down, store: createKvNoticeStore({ kv }) };
  // private /koppel no longer links anything (host messaging removed, Rik 2026-12-11)
  const dm = msg(CAPTAIN, '/koppel'); dm.message.chat = { id: CAPTAIN, type: 'private' };
  const linked = await handleTelegramUpdate(dm, { env, send, deps });
  assert.doesNotMatch(JSON.stringify(linked ?? ''), /QR code/);
  assert.ok(sent.every((x) => !/QR code/.test(x.text)));
  assert.match(sent.at(-1).text, /hostdesk bot/, 'a private message gets the redirect instead');
  // group notice command reaches the notices bot and gets one reply in the group
  const out = await handleTelegramUpdate(msg(CAPTAIN, '/vault Lamp 3 flikkert'), { env, send, deps });
  assert.equal(out.accepted, true);
  assert.equal(sent.at(-1).chatId, CHAT); assert.match(sent.at(-1).text, /On screen: The Vault/);
  assert.equal((await listNotices({}, { kv })).length, 1);
  // a private non-link message gets the redirect, nothing stored
  const dm2 = msg(CAPTAIN, 'hoi'); dm2.message.chat = { id: CAPTAIN, type: 'private' };
  const r = await handleTelegramUpdate(dm2, { env, send, deps });
  assert.equal(r.accepted, false); // redirect already sent once this hour
  // without TELEGRAM_ALLOWED_CHAT_ID the pipeline stays off
  const before = sent.length;
  const off = await handleTelegramUpdate(msg(CAPTAIN, '/vault Iets anders'), { env: {}, send, deps: { kv, ai: down, settings: { settings: { posters: [] } } } });
  assert.equal(off, null); assert.equal(sent.length, before);
});

test('webhook secret: missing, short or wrong is refused', () => {
  const req = (h) => new Request('https://example.invalid/api/telegram', { method: 'POST', headers: h });
  const env = { TELEGRAM_WEBHOOK_SECRET: 'test-secret-not-real-1234' };
  assert.equal(webhookAuthorised(req({}), env), false);
  assert.equal(webhookAuthorised(req({ 'x-telegram-bot-api-secret-token': 'wrong' }), env), false);
  assert.equal(webhookAuthorised(req({ 'x-telegram-bot-api-secret-token': 'short' }), { TELEGRAM_WEBHOOK_SECRET: 'short' }), false);
  assert.equal(webhookAuthorised(req({ 'x-telegram-bot-api-secret-token': 'test-secret-not-real-1234' }), env), true);
});

test('/help and /regels send the house rules from OS, else the built-in text', async () => {
  const { HELP_TEXT } = await import('../lib/notice-bot.js');
  const store = createStore();
  const withRules = { ...config, helpText: 'Huisregels uit OS, versie 3.' };
  assert.deepEqual((await processUpdate(msg(CAPTAIN, '/help'), { config: withRules, store, ai: down })).replies, ['Huisregels uit OS, versie 3.']);
  assert.deepEqual((await processUpdate(msg(CAPTAIN, '/regels'), { config: withRules, store, ai: down })).replies, ['Huisregels uit OS, versie 3.']);
  assert.deepEqual((await processUpdate(msg(CAPTAIN, '/help'), { config, store, ai: down })).replies, [HELP_TEXT]);
  assert.equal(noticeBotConfig({ settings: { posters: [] }, staticTexts: { noticeRules: { version: 1, text: 'R' } } }, {}).helpText, 'R');
});

test('unbound group: one log line with chat id and type only, nothing sent', async () => {
  const lines = [];
  const orig = console.log;
  console.log = (l) => lines.push(l);
  const sent = [];
  try {
    const u = msg(CAPTAIN, '/vault Lamp kapot');
    const r = await handleTelegramUpdate(u, { env: {}, send: async (c, t) => sent.push(t), deps: { kv: createMemoryKv(), ai: down, settings: { settings: { posters: [] } } } });
    assert.equal(r, null);
  } finally { console.log = orig; }
  assert.equal(sent.length, 0);
  const l = JSON.parse(lines.find((x) => x.includes('unbound-chat')));
  assert.deepEqual(l, { integration: 'telegram', step: 'unbound-chat', chatId: CHAT, chatType: 'supergroup' });
});

test('bound bot: a message from another group logs its id; /help with an empty poster list is answered', async () => {
  const lines = [];
  const orig = console.log;
  console.log = (l) => lines.push(l);
  const sent = [];
  const empty = { allowedChatId: CHAT, captainRooms: {}, csIds: [], adminIds: [] };
  try {
    const u = msg(99, '/help'); u.message.chat = { id: -1009876543210, type: 'supergroup' };
    await handleTelegramUpdate(u, { env: {}, send: async (c, t) => sent.push({ c, t }), deps: { kv: createMemoryKv(), ai: down, config: empty } });
    await handleTelegramUpdate(msg(99, '/help'), { env: {}, send: async (c, t) => sent.push({ c, t }), deps: { kv: createMemoryKv(), ai: down, config: empty } });
  } finally { console.log = orig; }
  assert.deepEqual(JSON.parse(lines.find((x) => x.includes('unbound-chat'))), { integration: 'telegram', step: 'unbound-chat', chatId: -1009876543210, chatType: 'supergroup' });
  assert.equal(sent.length, 1, 'only the allowed group gets an answer');
  assert.equal(sent[0].c, CHAT); assert.match(sent[0].t, /house rules/);
});

test('a sender on no list in the allowed group posts like anyone else; nothing is logged about them', async () => {
  const lines = [];
  const orig = console.log;
  console.log = (l) => lines.push(l);
  const store = createKvNoticeStore({ kv: createMemoryKv() });
  let out;
  try {
    out = await processUpdate(msg(777, '/vault Lamp kapot'), { config, store, ai: down });
  } finally { console.log = orig; }
  assert.equal(out.accepted, true);
  assert.equal(lines.filter((l) => l.includes('unknown-sender')).length, 0);
});

test('accepted notice: one log line with via, kind and target, no text', async () => {
  const lines = [];
  const orig = console.log;
  console.log = (l) => lines.push(l);
  try {
    await handleTelegramUpdate(msg(CAPTAIN, '/fault vault Deur 2 klemt'), { env: {}, send: async () => {}, deps: { kv: createMemoryKv(), ai: down, config } });
  } finally { console.log = orig; }
  const l = JSON.parse(lines.find((x) => x.includes('"accepted"')));
  assert.deepEqual(l, { integration: 'telegram', step: 'accepted', via: 'fallback', kind: 'fault', target: 'vault' });
});

test('a Telegram fault renders with the Fault label, like an OS fault', async () => {
  const { renderNotices } = await import('../lib/render.js');
  const kv = createMemoryKv();
  await processUpdate(msg(CAPTAIN, '/fault vault Deur 2 klemt'), { config, store: createKvNoticeStore({ kv }), ai: down });
  const html = renderNotices(await noticesForRooms(['vault'], { kv }), 'en');
  assert.match(html, /<div class="notice fault on"><span class="ntc-tag">Fault<\/span> Deur 2 klemt<\/div>/);
});

// ---- Draft flow end to end (2026-12-20): plain words, room buttons, times, typed reply, /delete ----
import { loadNoticeRecords } from '../lib/notices.js';

const aiSays = (reply) => async () => reply;
function harness() {
  const kv = createMemoryKv();
  const sent = [], edits = [], answers = [];
  let botMsg = 7000;
  const send = async (chatId, text, opts = {}) => { sent.push({ chatId, text, ...opts }); return ++botMsg; };
  const edit = async (chatId, messageId, text, opts = {}) => { edits.push({ chatId, messageId, text, ...opts }); };
  const answer = async (id, text) => { answers.push({ id, text }); };
  const ai = aiSays({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Vault: lamp 3 flickers.', reason: '' });
  const deps = { kv, config, ai, store: createKvNoticeStore({ kv }) };
  const run = (u) => handleTelegramUpdate(u, { env: {}, send, edit, answer, deps });
  let cqId = 1;
  const tap = (uid, dataStr, messageId = botMsg, chatId = CHAT) => run({ update_id: 1, callback_query: { id: `cq${cqId++}`, from: { id: uid, first_name: 'Tapper' }, message: { message_id: messageId, chat: { id: chatId, type: 'supergroup' } }, data: dataStr } });
  return { kv, sent, edits, answers, run, tap, deps, botId: () => botMsg };
}

test('draft flow: plain words get room buttons as a reply; only the author taps; now48 posts; /delete still removes it', async () => {
  const h = harness();
  const u = msg(CAPTAIN, 'lamp 3 in the vault flickers');
  const out = await h.run(u);
  assert.equal(out.accepted, false); assert.ok(out.draftId);
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].replyTo, u.message.message_id);
  assert.match(h.sent[0].text, /Draft: "Vault: lamp 3 flickers\."/);
  const datas = h.sent[0].replyMarkup.inline_keyboard.flat().map((b) => b.callback_data);
  assert.ok(datas.includes(`d:${out.draftId}:r:architect`));
  assert.equal((await listNotices({}, { kv: h.kv })).length, 0, 'nothing on screen before the author chooses');

  await h.tap(ADMIN, `d:${out.draftId}:r:architect`);
  assert.deepEqual(h.answers.at(-1), { id: 'cq1', text: 'Only Test can choose here.' });
  assert.equal(h.edits.length, 0);

  await h.tap(CAPTAIN, `d:${out.draftId}:r:architect`);
  await h.tap(CAPTAIN, `d:${out.draftId}:next`);
  assert.match(h.edits.at(-1).text, /When\?/); assert.equal(h.edits.at(-1).messageId, h.botId());
  await h.tap(CAPTAIN, `d:${out.draftId}:now48`);
  assert.match(h.edits.at(-1).text, /^On screen \(The Vault, The Architect, 48 hours\)/);
  assert.equal(h.edits.at(-1).replyMarkup, undefined, 'the buttons go away');
  assert.equal(h.answers.length, 4, 'every tap is answered');
  const [n] = await listNotices({}, { kv: h.kv });
  assert.deepEqual(n.rooms.sort(), ['architect', 'vault']);
  assert.equal((await loadNoticeRecords({ kv: h.kv }))[0].telegramRef, `${CHAT}:${u.message.message_id}`);

  const edits = h.edits.length;
  await h.tap(CAPTAIN, `d:${out.draftId}:now48`);
  assert.equal(h.answers.at(-1).text, 'Already posted.');
  assert.equal(h.edits.length, edits, 'a late tap keeps the confirmation line');
  await h.tap(CAPTAIN, 'd:ZZZZZZZZ:next');
  assert.equal(h.answers.at(-1).text, 'This draft expired. Send it again.');
  assert.equal(h.edits.at(-1).text, 'This draft expired. Send it again.');

  await h.run(msg(CAPTAIN, '/delete', { reply_to_message: { message_id: u.message.message_id } }));
  assert.equal((await listNotices({}, { kv: h.kv })).length, 0);
});

test('draft flow: a typed reply sets the time; others and commands pass by; wrong chat and malformed l: taps are only answered', async () => {
  const h = harness();
  h.deps.now = Date.parse('2026-12-20T10:00:00Z'); // 11:00 in Amsterdam, so 18:00 is later today
  const out = await h.run(msg(CAPTAIN, 'lamp 3 in the vault flickers'));
  const bot = h.botId();
  await h.tap(CAPTAIN, `d:${out.draftId}:next`);
  await h.tap(CAPTAIN, `d:${out.draftId}:times`);
  const typed = await h.run(msg(CAPTAIN, '18:00', { reply_to_message: { message_id: bot } }));
  assert.equal(typed.via, 'draft'); assert.deepEqual(typed.replies, []);
  assert.match(h.edits.at(-1).text, /Start: today 18:00\. Pick an end/);
  const editsBefore = h.edits.length;
  const other = await h.run(msg(ADMIN, '18:00', { reply_to_message: { message_id: bot } }));
  assert.equal(h.edits.length, editsBefore, 'another member cannot type the time');
  assert.notEqual(other.via, 'draft');
  const bad = await h.run(msg(CAPTAIN, 'soon', { reply_to_message: { message_id: bot } }));
  assert.equal(bad.via, 'draft'); assert.match(h.sent.at(-1).text, /18:00 or 21-12 18:00/);

  const answered = h.answers.length;
  assert.equal(await h.tap(CAPTAIN, `d:${out.draftId}:cancel`, bot, -1009876543210), null);
  assert.equal(await h.tap(CAPTAIN, 'l:ntc_X'), null);
  assert.equal(await h.tap(CAPTAIN, 'garbage'), null);
  assert.equal(h.answers.length, answered + 3, 'ignored taps are answered too');
  await h.tap(CAPTAIN, `d:${out.draftId}:cancel`);
  assert.match(h.edits.at(-1).text, /Cancelled/);
});

test('draft flow: a scheduled notice (Change times) is removed by a reply /delete before it starts', async () => {
  const T = Date.parse('2026-12-20T10:00:00Z');
  const kv = createMemoryKv({ now: () => T });
  const sent = [];
  let botMsg = 8000;
  const deps = { kv, now: T, config, store: createKvNoticeStore({ kv, now: () => T }), ai: aiSays({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Vault: new code tomorrow.', reason: '' }) };
  const run = (u) => handleTelegramUpdate(u, { env: {}, send: async (c, t) => { sent.push(t); return ++botMsg; }, edit: async () => {}, answer: async () => {}, deps });
  const tap = (a) => run({ update_id: 1, callback_query: { id: 'cq', from: { id: CAPTAIN }, message: { message_id: botMsg, chat: { id: CHAT, type: 'supergroup' } }, data: `d:${out.draftId}:${a}` } });
  const u = msg(CAPTAIN, 'the vault gets a new code tomorrow');
  const out = await run(u);
  for (const a of ['next', 'times', 's:tom9', 'e:4h', 'post']) await tap(a);
  const [n] = await listNotices({ status: 'all' }, { kv, now: T });
  assert.equal(n.status, 'scheduled');
  const del = await run(msg(CAPTAIN, '/delete', { reply_to_message: { message_id: u.message.message_id } }));
  assert.equal(del.accepted, true);
  const [gone] = await listNotices({ status: 'all' }, { kv, now: T });
  assert.ok(gone.deletedAt, 'deleted before it ever reached the screen');
});

test('a tap on a draft whose posting could not be confirmed says so and points to /live', async () => {
  const h = harness();
  const out = await h.run(msg(CAPTAIN, 'lamp 3 in the vault flickers'));
  await h.tap(CAPTAIN, `d:${out.draftId}:next`);
  await h.kv.set(`tgdraftdone:${out.draftId}`, 'pending', { ttlSec: 600 }); // a claim without a notice id
  await h.tap(CAPTAIN, `d:${out.draftId}:now48`);
  assert.equal(h.answers.at(-1).text, 'Could not confirm. Check /live.');
  assert.equal((await listNotices({}, { kv: h.kv })).length, 0);
});

test('the draft message fails to send: the author gets a plain fallback and the draft is dropped', async () => {
  const h = harness();
  const sent = [];
  const send = async (chatId, text, opts = {}) => { sent.push({ text, ...opts }); if (opts.replyMarkup) throw new Error('Telegram HTTP 400'); return 9001; };
  const u = msg(CAPTAIN, 'lamp 3 in the vault flickers');
  const out = await handleTelegramUpdate(u, { env: {}, send, edit: async () => {}, answer: async () => {}, deps: h.deps });
  assert.equal(sent.length, 2);
  assert.equal(sent[1].text, 'Could not show the buttons. Try again, or use a room command like /vault text.');
  assert.equal(sent[1].replyTo, u.message.message_id); assert.equal(sent[1].replyMarkup, undefined);
  assert.equal(out.draftId, undefined);
  assert.equal((await listNotices({}, { kv: h.kv })).length, 0);
  assert.ok(out.droppedDraftId, 'the orphan draft id is reported');
  assert.equal(await h.kv.get(`tgdraft:${out.droppedDraftId}`), null);
});

test('the fallback itself failing is swallowed: no throw, the draft is still dropped', async () => {
  const h = harness();
  const send = async () => { throw new Error('Telegram down'); };
  const out = await handleTelegramUpdate(msg(CAPTAIN, 'lamp 3 in the vault flickers'), { env: {}, send, edit: async () => {}, answer: async () => {}, deps: h.deps });
  assert.ok(out.droppedDraftId);
  assert.equal(await h.kv.get(`tgdraft:${out.droppedDraftId}`), null);
});
