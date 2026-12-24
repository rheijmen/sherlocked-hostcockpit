// Ported from spikes/notices/notices.test.mjs (synthetic updates only, no real chats or people).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUpdate, createStore, checkRules, gate, NOTICE_TTL_MS, LIMITS, HELP_TEXT, REDIRECT_TEXT } from '../lib/notice-bot.js';

const CHAT = -1001234567890;
let nextId = 1;
const upd = (text, extra = {}, date = 1_765_000_000) => ({ update_id: nextId, message: { message_id: nextId++, date, chat: { id: CHAT, type: 'supergroup' }, from: { id: 1, first_name: 'Testcaptain' }, text, ...extra } });

test('tags one room and all rooms', async () => {
  assert.equal(parseUpdate(upd('/alle Koffiemachine kapot')).notice.target, 'all');
  assert.equal(parseUpdate(upd('/vault Lamp 3 flikkert')).notice.target, 'vault');
  assert.equal(parseUpdate(upd('/vault@SherlockedNoticesBot Lamp 3')).notice.target, 'vault');
  assert.equal(parseUpdate(upd('gewoon chatten')).action, 'ignore');
  assert.equal(parseUpdate(upd('/kelder iets')).action, 'ignore');
});

test('room page shows its own and all-room notices, faults first', async () => {
  const s = createStore(() => 1_765_000_000_000 + 1000);
  s.apply(parseUpdate(upd('/alle Team-uitje vrijdag')));
  s.apply(parseUpdate(upd('/architect Puzzel 2 los')));
  s.apply(parseUpdate(upd('/storing vault Deur 2 klemt')));
  assert.deepEqual(s.forRoom('vault').map((n) => n.kind), ['fault', 'notice']);
  assert.equal(s.forRoom('architect').length, 2);
});

test('notice dropped after 48 h, fault stays until cleared', async () => {
  let t = 1_765_000_000_000;
  const s = createStore(() => t);
  s.apply(parseUpdate(upd('/alle Iets')));
  s.apply(parseUpdate(upd('/storing alchemist Slot 4 hapert')));
  t += NOTICE_TTL_MS - 1000; assert.equal(s.size(), 2);
  t += 2000; assert.equal(s.size(), 1);                       // notice gone after 48 h
  assert.equal(s.forRoom('alchemist')[0].kind, 'fault');
  s.apply(parseUpdate(upd('/opgelost alchemist')));
  assert.equal(s.size(), 0);
});

test('edit replaces, /weg as reply removes', async () => {
  const s = createStore(() => 1_765_000_000_000);
  const u = upd('/vault Eerste versie');
  s.apply(parseUpdate(u));
  s.apply(parseUpdate({ update_id: 99, edited_message: { ...u.message, text: '/vault Tweede versie' } }));
  assert.equal(s.forRoom('vault')[0].text, 'Tweede versie');
  s.apply(parseUpdate(upd('/weg', { reply_to_message: { message_id: u.message.message_id } })));
  assert.equal(s.size(), 0);
});

// ---- rules and filter ----
const CAPTAIN = 2, ADMIN = 1, STRANGER = 3, CS = 4;
const cfg = { allowedChatId: CHAT, captainRooms: { [CAPTAIN]: ['vault', 'architect'] }, csIds: [CS], adminIds: [ADMIN] };
const as = (uid, text, extra = {}) => { const u = upd(text, extra, Math.floor(Date.now() / 1000)); u.message.from.id = uid; return u; };
const check = async (u, store = createStore()) => checkRules(u, parseUpdate(u), cfg, store);

test('only the allowed group, and no bots: everyone in it may post (Rik, 2026-12-20)', async () => {
  assert.equal((await check(as(STRANGER, '/vault Lamp kapot'))).ok, true, 'not on any list, still posts');
  const other = as(CAPTAIN, '/vault Lamp kapot'); other.message.chat.id = 42;
  assert.equal((await check(other)).silent, true);
  const bot = as(CAPTAIN, '/vault Lamp kapot'); bot.message.from.is_bot = true;
  assert.equal((await check(bot)).ok, false);
  assert.equal((await check(as(CAPTAIN, '/vault Lamp kapot'))).ok, true);
});

test('plain chat gets the redirect once per hour, a typo gets help', async () => {
  const s = createStore();
  assert.equal((await check(as(CAPTAIN, 'wie heeft de sleutel?'), s)).reason, REDIRECT_TEXT);
  assert.equal((await check(as(CAPTAIN, 'en de lamp?'), s)).silent, true);       // no spam within the hour
  assert.equal((await check(as(STRANGER, 'hoi allemaal'), s)).reason, REDIRECT_TEXT);   // any member gets the redirect once
  const typo = (await check(as(CAPTAIN, '/valt Lamp kapot')));
  assert.notEqual(typo.silent, true); assert.match(typo.reason, /help/);
});

test('/help gives the house rules to anyone in the allowed group; other chats get nothing', async () => {
  const h = (await check(as(CAPTAIN, '/help')));
  assert.equal(h.help, true); assert.equal(h.reason, HELP_TEXT);
  assert.equal((await check(as(STRANGER, '/help'))).reason, HELP_TEXT);
  assert.doesNotMatch(HELP_TEXT, /captain|own room/i, 'no captain wording in the house rules');
  const other = as(STRANGER, '/help'); other.message.chat.id = 42;
  assert.equal((await check(other)).silent, true);
});

test('every member may use /alle, /solved all and any room', async () => {
  for (const uid of [STRANGER, CAPTAIN, CS, ADMIN]) {
    assert.equal((await check(as(uid, '/alle Telefoon ligt eruit, bel via mobiel'))).ok, true, `/alle ${uid}`);
    assert.equal((await check(as(uid, '/opgelost alle'))).ok, true, `/solved all ${uid}`);
    assert.equal((await check(as(uid, '/alchemist Groep van 18:30 komt later'))).ok, true, `any room ${uid}`);
  }
});

test('gate: a member of the allowed group gets every room plus all; bots and other chats stay out', async () => {
  const g = await gate(as(STRANGER, '/vault x').message, cfg, createStore());
  assert.deepEqual(g.who, { uid: STRANGER, role: 'member', allowedRooms: ['alchemist', 'architect', 'vault', 'brainfog', 'all'] });
  const bot = as(STRANGER, '/vault x'); bot.message.from.is_bot = true;
  assert.equal((await gate(bot.message, cfg, createStore())).stop.reason, 'from a bot');
  const other = as(STRANGER, '/vault x'); other.message.chat.id = 42;
  assert.equal((await gate(other.message, cfg, createStore())).stop.reason, 'wrong chat');
  const dm = as(STRANGER, '/vault x'); dm.message.chat = { id: STRANGER, type: 'private' };
  assert.equal((await gate(dm.message, cfg, createStore())).stop.reason, REDIRECT_TEXT);
  const anon = as(STRANGER, '/vault x'); delete anon.message.from;
  assert.deepEqual((await gate(anon.message, cfg, createStore())).stop, { ok: false, silent: true, reason: 'no sender' });
});

test('privacy and content filter', async () => {
  assert.match((await check(as(CAPTAIN, '/vault Bel klant terug op 06-12345678'))).reason, /phone numbers/);
  assert.match((await check(as(CAPTAIN, '/vault Mail jan@example.com'))).reason, /e-mail/);
  assert.match((await check(as(CAPTAIN, '/vault Zie https://example.com'))).reason, /links/);
  assert.match((await check(as(CAPTAIN, '/vault ok'))).reason, /too short/);
  assert.match((await check(as(CAPTAIN, '/vault ' + 'x'.repeat(LIMITS.maxLen + 1)))).reason, /too long/);
  assert.match((await check(as(CAPTAIN, '/vault Iets', { forward_origin: { type: 'user' } }))).reason, /Forwarded/);
  assert.equal((await check(as(CAPTAIN, '/vault Om 18:30 komt de monteur, kamer 2'))).ok, true); // times are fine
});

test('no duplicates, max notices per room', async () => {
  const s = createStore();
  const post = async (txt) => { const u = as(CAPTAIN, txt); const r = parseUpdate(u); const v = await checkRules(u, r, cfg, s); if (v.ok) s.apply(r); return v; };
  assert.equal((await post('/vault Lamp 3 kapot')).ok, true);
  assert.match((await post('/vault lamp 3 KAPOT')).reason, /already on the screen/);
  for (let i = 2; i <= LIMITS.maxPerRoom; i++) assert.equal((await post(`/vault Melding ${i}`)).ok, true);
  assert.match((await post('/vault Nog een')).reason, /Remove one first/);
  assert.equal((await post('/architect Andere eigen kamer kan nog')).ok, true);
});

test('private chat: redirect reply, nothing stored, once per sender per hour', async () => {
  let t0 = Date.now();
  const s = createStore(() => t0);
  const dm = (uid, text) => { const u = as(uid, text); u.message.chat = { id: uid, type: 'private' }; return u; };
  const v1 = await checkRules(dm(CAPTAIN, '/vault Lamp kapot'), parseUpdate(dm(CAPTAIN, '/vault Lamp kapot')), cfg, s, t0);
  assert.equal(v1.ok, false); assert.equal(v1.reason, REDIRECT_TEXT);
  assert.equal(s.size(), 0);                                                         // a DM never becomes a notice
  assert.equal((await checkRules(dm(CAPTAIN, 'hoi'), parseUpdate(dm(CAPTAIN, 'hoi')), cfg, s, t0 + 1000)).silent, true);
  assert.equal((await checkRules(dm(STRANGER, 'hoi'), parseUpdate(dm(STRANGER, 'hoi')), cfg, s, t0)).reason, REDIRECT_TEXT);
  assert.equal((await checkRules(dm(CAPTAIN, 'hoi'), parseUpdate(dm(CAPTAIN, 'hoi')), cfg, s, t0 + LIMITS.reminderMs)).reason, REDIRECT_TEXT);
});

test('no room restriction: a member posts, clears and removes in any room', async () => {
  const s = createStore();
  const run = async (uid, text, extra) => { const u = as(uid, text, extra); const r = parseUpdate(u); const v = await checkRules(u, r, cfg, s); if (v.ok) s.apply(r); return { v, u }; };
  assert.equal((await run(STRANGER, '/vault Lamp kapot')).v.ok, true);
  assert.equal((await run(STRANGER, '/alchemist Slot hapert')).v.ok, true);
  assert.equal((await run(STRANGER, '/storing alchemist Slot 4 klemt')).v.ok, true);
  assert.equal((await run(STRANGER, '/opgelost alchemist')).v.ok, true);
  const csPost = await run(CS, '/alchemist Groep komt later');
  assert.equal((await run(STRANGER, '/weg', { reply_to_message: { message_id: csPost.u.message.message_id } })).v.ok, true);
  assert.deepEqual(s.forRoom(null).map((n) => n.text).sort(), ['Lamp kapot', 'Slot hapert']);
});


// ---- AI step ----
// Ported from spikes/notices/ai-step.test.mjs (fake messages, mocked Make reply; no network).
import { processUpdate, validateAiReply, callMake, RETRY_TEXT } from '../lib/notice-bot.js';

const config = { allowedChatId: CHAT, captainRooms: { [CAPTAIN]: ['vault'] }, csIds: [CS], adminIds: [ADMIN] };
let id = 100000;
const msg = (uid, text, extra = {}) => ({ update_id: id, message: { message_id: id++, date: Math.floor(Date.now() / 1000), chat: { id: CHAT, type: 'supergroup' }, from: { id: uid, first_name: 'Test' }, text, ...extra } });
const aiReturns = (reply) => { const calls = []; const fn = async (p) => { calls.push(p); return reply; }; fn.calls = calls; return fn; };

test('plain words become a draft with one short line and the AI room; nothing is posted yet', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'fault', line: 'Vault: einddeur klemt, stevig duwen.', reason: 'fault report' });
  const out = await processUpdate(msg(CAPTAIN, 'de einddeur in de vault klemt weer een beetje, even stevig duwen'), { config, store, ai });
  assert.equal(out.accepted, false); assert.equal(out.via, 'ai'); assert.deepEqual(out.replies, []);
  assert.deepEqual(ai.calls[0], { text: 'de einddeur in de vault klemt weer een beetje, even stevig duwen', sender_role: 'management', allowed_rooms: ['alchemist', 'architect', 'vault', 'brainfog', 'all'] });
  assert.deepEqual(out.draft, { line: 'Vault: einddeur klemt, stevig duwen.', suggestedRooms: ['vault'], kind: 'fault', allowedRooms: ['alchemist', 'architect', 'vault', 'brainfog', 'all'] });
  assert.equal(store.size(), 0, 'the author picks rooms and times first');
});

test('an edited plain message starts no draft and is not posted again; the AI is not asked', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Vault: lamp kapot.', reason: '' });
  const u = msg(CAPTAIN, 'lamp in de vault is kapot');
  const out = await processUpdate({ update_id: 1, edited_message: u.message }, { config, store, ai });
  assert.deepEqual(out.replies, []); assert.equal(out.draft, undefined); assert.equal(ai.calls.length, 0);
});

test('AI may suggest any room or all rooms, but not an unknown room', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['alchemist'], kind: 'message', line: 'Alchemist: lamp kapot.', reason: '' });
  assert.deepEqual((await processUpdate(msg(CAPTAIN, 'lamp 2 is kapot'), { config, store, ai })).draft.suggestedRooms, ['alchemist']);
  const all = aiReturns({ is_notice: true, rooms: ['all'], kind: 'message', line: 'Alle kamers: koffie op.', reason: '' });
  assert.deepEqual((await processUpdate(msg(STRANGER, 'koffie is op'), { config, store, ai: all })).draft.suggestedRooms, ['all']);
  const bad = aiReturns({ is_notice: true, rooms: ['cellar'], kind: 'message', line: 'Kelder: nat.', reason: '' });
  const refused = await processUpdate(msg(STRANGER, 'kelder staat onder water'), { config, store, ai: bad });
  assert.equal(refused.accepted, false); assert.deepEqual(refused.replies, [RETRY_TEXT]); assert.equal(refused.draft, undefined);
  assert.equal(store.size(), 0);
});

test('AI line must pass the fixed rules again', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Vault: bel 0612345678 terug.', reason: '' });
  assert.equal((await processUpdate(msg(CAPTAIN, 'gast van 18:30 vroeg om terugbellen'), { config, store, ai })).accepted, false);
  assert.equal(store.size(), 0);
});

test('the AI never sees a phone number, e-mail address or link; a notice with one is refused after the verdict', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Vault: bel de gast.', reason: '' });
  const a = await processUpdate(msg(CAPTAIN, 'bel de gast op 06-12345678'), { config, store, ai });
  const b = await processUpdate(msg(CAPTAIN, 'zie https://example.com/x en mail test@example.com'), { config, store, ai });
  assert.equal(ai.calls.length, 2);
  for (const c of ai.calls) { assert.doesNotMatch(c.text, /12345678|example\.com|@/); }
  assert.match(a.replies[0], /privacy/); assert.match(b.replies[0], /privacy|links/);
  assert.equal(a.draft, undefined); assert.equal(store.size(), 0);
});

test('ordinary chat stays quiet: "ok" three times gets no reply and does not reach the AI', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: false, rooms: [], kind: 'message', line: '', reason: 'chat' });
  for (const t of ['ok', 'ok', 'ok', 'ja', '\u{1F44D}']) {
    const out = await processUpdate(msg(CAPTAIN, t), { config, store, ai });
    assert.deepEqual(out.replies, []); assert.equal(out.draft, undefined);
  }
  assert.equal(ai.calls.length, 0);
});

test('AI down: two plain messages from one member get exactly one retry reply', async () => {
  const store = createStore();
  const down = async () => { throw new Error('timeout'); };
  const a = await processUpdate(msg(CAPTAIN, 'einddeur klemt'), { config, store, ai: down });
  const b = await processUpdate(msg(CAPTAIN, 'lamp 3 is kapot'), { config, store, ai: down });
  assert.deepEqual([...a.replies, ...b.replies], [RETRY_TEXT]);
  const bad = aiReturns({ nonsense: true }); // an invalid answer counts the same, per sender
  assert.deepEqual((await processUpdate(msg(CAPTAIN, 'nog een bericht'), { config, store, ai: bad })).replies, []);
  assert.deepEqual((await processUpdate(msg(STRANGER, 'nog een bericht'), { config, store, ai: bad })).replies, [RETRY_TEXT]);
});

test('chat with a phone number that the AI calls no notice gets no reply', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: false, rooms: [], kind: 'message', line: '', reason: 'chat' });
  const a = await processUpdate(msg(CAPTAIN, 'mijn nieuwe nummer is 06-12345678, sla maar op'), { config, store, ai });
  const c = await processUpdate(msg(CAPTAIN, 'ik speel vanavond zelf time crimes'), { config, store, ai });
  assert.deepEqual([...a.replies, ...c.replies], []);
  assert.equal(ai.calls.length, 2);
});

test('overlong plain chat is silent and never reaches the AI', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Vault: lamp kapot.', reason: '' });
  const a = await processUpdate(msg(CAPTAIN, 'lamp kapot in de vault '.repeat(30)), { config, store, ai });
  const b = await processUpdate(msg(CAPTAIN, 'lang verhaal '.repeat(50)), { config, store, ai });
  assert.deepEqual([...a.replies, ...b.replies], []); assert.equal(a.draft, undefined);
  assert.equal(ai.calls.length, 0);
});

test('a forwarded plain message never reaches the AI; its refusal comes at most once per sender per hour', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Vault: lamp kapot.', reason: '' });
  const fwd = { forward_origin: { type: 'user', date: 1 } };
  const a = await processUpdate(msg(CAPTAIN, 'lamp in de vault is kapot', fwd), { config, store, ai });
  const b = await processUpdate(msg(CAPTAIN, 'nog een doorgestuurd bericht', { forward_date: 1 }), { config, store, ai });
  const c = await processUpdate(msg(STRANGER, 'lamp in de vault is kapot', fwd), { config, store, ai });
  assert.deepEqual(a.replies, ['Forwarded messages do not go on the screen. Type the notice yourself.']);
  assert.deepEqual(b.replies, []); assert.equal(c.replies.length, 1);
  assert.equal(ai.calls.length, 0);
});

test('not a notice: nothing posted and no reply, the group is a staff chat (2026-12-20)', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: false, rooms: [], kind: 'message', line: '', reason: 'personal chat' });
  const a = await processUpdate(msg(CAPTAIN, 'wie gaat er vanavond mee eten?'), { config, store, ai });
  const b = await processUpdate(msg(CAPTAIN, 'en morgen?'), { config, store, ai });
  assert.deepEqual(a.replies, []); assert.deepEqual(b.replies, []); assert.equal(store.size(), 0);
});

test('AI down or slow: plain words get a retry message, a room command posts the original', async () => {
  const store = createStore();
  const down = async () => { throw new Error('timeout'); };
  const plain = await processUpdate(msg(CAPTAIN, 'einddeur klemt'), { config, store, ai: down });
  assert.equal(plain.accepted, false); assert.deepEqual(plain.replies, [RETRY_TEXT]);
  const cmd = await processUpdate(msg(CAPTAIN, '/vault Einddeur klemt, stevig duwen'), { config, store, ai: down });
  assert.equal(cmd.accepted, true); assert.equal(cmd.via, 'fallback');
  assert.equal(store.forRoom('vault')[0].text, 'Einddeur klemt, stevig duwen');
});

test('a room command keeps its room and kind; the AI only rewrites the line', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Vault: deur 2 klemt.', reason: '' });
  const out = await processUpdate(msg(CAPTAIN, '/storing vault deur 2 klemt een beetje'), { config, store, ai });
  assert.equal(out.via, 'ai'); assert.deepEqual(ai.calls[0].allowed_rooms, ['vault']);
  const [n] = store.forRoom('vault'); assert.equal(n.kind, 'fault'); assert.equal(n.text, 'Vault: deur 2 klemt.');
  const other = await processUpdate(msg(CAPTAIN, '/alchemist lamp kapot'), { config, store, ai });
  assert.equal(other.accepted, true, 'no own-room restriction any more');
});

test('the AI may suggest several rooms at once for the draft', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault', 'architect'], kind: 'message', line: 'Groep van 18:30 komt 20 min later.', reason: '' });
  const out = await processUpdate(msg(STRANGER, 'de groep van half 7 in vault en architect is 20 minuten later'), { config, store, ai });
  assert.deepEqual(out.draft.suggestedRooms, ['vault', 'architect']);
  assert.equal(store.size(), 0);
});

test('validateAiReply rejects malformed answers', () => {
  const rooms = ['vault', 'all'];
  assert.equal(validateAiReply(null, rooms).valid, false);
  assert.equal(validateAiReply({ is_notice: 'yes' }, rooms).valid, false);
  assert.equal(validateAiReply({ is_notice: true, rooms: [], kind: 'message', line: 'abc def' }, rooms).valid, false);
  assert.equal(validateAiReply({ is_notice: true, rooms: ['vault'], kind: 'urgent', line: 'abc def' }, rooms).valid, false);
  assert.equal(validateAiReply({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'x'.repeat(201) }, rooms).valid, false);
  assert.deepEqual(validateAiReply({ is_notice: true, rooms: ['all', 'vault'], kind: 'message', line: 'Alle kamers: test.' }, rooms).rooms, ['all']);
});

test('callMake: sends the key header, strips fences, times out', async () => {
  let seen;
  const fakeFetch = async (url, opts) => { seen = opts; return { ok: true, text: async () => '```json\n{"is_notice":false,"rooms":[],"kind":"message","line":"","reason":"chat"}\n```' }; };
  const r = await callMake({ text: 'hoi', sender_role: 'captain', allowed_rooms: ['vault'] }, { url: 'https://example.invalid/hook', apiKey: 'test-key-not-real', fetchImpl: fakeFetch });
  assert.equal(r.is_notice, false); assert.equal(seen.headers['x-make-apikey'], 'test-key-not-real');
  const slowFetch = (url, opts) => new Promise((_, reject) => opts.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  await assert.rejects(callMake({}, { url: 'x', apiKey: 'k', timeoutMs: 50, fetchImpl: slowFetch }));
  const accepted = async () => ({ ok: true, text: async () => 'Accepted' }); // Make without a Webhook response module
  await assert.rejects(callMake({}, { url: 'x', apiKey: 'k', fetchImpl: accepted }));
});

test('a member may name any room in plain words', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['alchemist'], kind: 'fault', line: 'Alchemist: lamp kapot.', reason: '' });
  const out = await processUpdate(msg(CAPTAIN, 'lamp in de alchemist is kapot'), { config, store, ai });
  assert.deepEqual(out.draft.suggestedRooms, ['alchemist']); assert.equal(out.draft.kind, 'fault');
});

test('English control commands: /solved and /delete (Dutch ones still work)', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'fault', line: 'Vault: deur klemt.', reason: '' });
  const u = msg(CAPTAIN, '/fault vault de deur klemt');
  assert.equal((await processUpdate(u, { config, store, ai })).accepted, true);
  assert.equal(store.size(), 1);
  assert.equal((await processUpdate(msg(CAPTAIN, '/solved vault'), { config, store, ai })).accepted, true);
  assert.equal(store.size(), 0);
  assert.equal((await processUpdate(u, { config, store, ai })).accepted, true);
  await processUpdate(msg(CAPTAIN, '/delete', { reply_to_message: { message_id: u.message.message_id } }), { config, store, ai });
  assert.equal(store.size(), 0);
  assert.equal((await processUpdate(msg(ADMIN, '/solved all'), { config, store, ai })).accepted, true);
  assert.equal((await processUpdate(msg(CAPTAIN, '/solved all'), { config, store, ai })).accepted, true);
});

test('English names /fault and /all; Dutch /storing, /alle, /opgelost, /weg and the "alle" argument stay as aliases', async () => {
  const p = (t) => parseUpdate(msg(ADMIN, t));
  assert.equal(p('/fault vault Deur klemt').notice.kind, 'fault');
  assert.equal(p('/fault all Wifi weg').notice.target, 'all');
  assert.equal(p('/fault alle Wifi weg').notice.target, 'all');
  assert.equal(p('/storing vault Deur klemt').notice.kind, 'fault');
  assert.equal(p('/all Koffie op').notice.target, 'all');
  assert.equal(p('/alle Koffie op').notice.target, 'all');
  assert.deepEqual(p('/opgelost alle'), { action: 'clearFaults', target: 'all' });
  assert.equal(parseUpdate(msg(ADMIN, '/weg', { reply_to_message: { message_id: 5 } })).action, 'remove');
  const down = async () => { throw new Error('x'); };
  const store = createStore();
  const all = await processUpdate(msg(CAPTAIN, '/all Iedereen opletten'), { config, store, ai: down });
  assert.match(all.replies[0], /^On screen: all rooms, 48 hours\./);
  const fault = await processUpdate(msg(CAPTAIN, '/fault vault Deur klemt'), { config, store, ai: down });
  assert.match(fault.replies[0], /Stays until \/solved\./); assert.match(fault.replies[0], /with \/delete\./);
  assert.ok(!/\/(alle|storing|opgelost|weg)\b/.test(HELP_TEXT), 'help lists English commands only');
  assert.match(HELP_TEXT, /today or tomorrow/); assert.match(HELP_TEXT, /max 200 characters/);
});

