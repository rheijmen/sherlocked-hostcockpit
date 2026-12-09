// Run: node --test spikes/notices/ai-step.test.mjs   (fake messages, mocked Make reply; no network)
import test from 'node:test';
import assert from 'node:assert/strict';
import { processUpdate, validateAiReply, callMake, RETRY_TEXT } from './ai-step.mjs';
import { createStore, REDIRECT_TEXT } from './notices.mjs';

const CHAT = -1001234567890, CAPTAIN = 2, ADMIN = 1, CS = 4, STRANGER = 3;
const config = { allowedChatId: CHAT, captainRooms: { [CAPTAIN]: ['vault'] }, csIds: [CS], adminIds: [ADMIN] };
let id = 100;
const msg = (uid, text, extra = {}) => ({ update_id: id, message: { message_id: id++, date: Math.floor(Date.now() / 1000), chat: { id: CHAT, type: 'supergroup' }, from: { id: uid, first_name: 'Test' }, text, ...extra } });
const aiReturns = (reply) => { const calls = []; const fn = async (p) => { calls.push(p); return reply; }; fn.calls = calls; return fn; };

test('plain words become one short line in the right room', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'fault', line: 'Vault: einddeur klemt, stevig duwen.', reason: 'fault report' });
  const out = await processUpdate(msg(CAPTAIN, 'de einddeur in de vault klemt weer een beetje, even stevig duwen'), { config, store, ai });
  assert.equal(out.accepted, true); assert.equal(out.via, 'ai');
  assert.deepEqual(ai.calls[0], { text: 'de einddeur in de vault klemt weer een beetje, even stevig duwen', sender_role: 'captain', allowed_rooms: ['vault'] });
  const [n] = store.forRoom('vault');
  assert.equal(n.kind, 'fault'); assert.equal(n.text, 'Vault: einddeur klemt, stevig duwen.');
  assert.match(out.replies[0], /Storing op het scherm \(The Vault/); assert.match(out.replies[0], /\/delete/);
});

test('AI may not pick a room outside the sender rights', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['alchemist'], kind: 'message', line: 'Alchemist: lamp kapot.', reason: '' });
  const out = await processUpdate(msg(CAPTAIN, 'lamp 2 is kapot'), { config, store, ai });
  assert.equal(out.accepted, false); assert.deepEqual(out.replies, [RETRY_TEXT]); assert.equal(store.size(), 0);
  const all = aiReturns({ is_notice: true, rooms: ['all'], kind: 'message', line: 'Alle kamers: koffie op.', reason: '' });
  assert.equal((await processUpdate(msg(CAPTAIN, 'koffie is op'), { config, store, ai: all })).accepted, false); // captain cannot reach all rooms
});

test('AI line must pass the fixed rules again', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'Vault: bel 0612345678 terug.', reason: '' });
  assert.equal((await processUpdate(msg(CAPTAIN, 'gast van 18:30 vroeg om terugbellen'), { config, store, ai })).accepted, false);
  assert.equal(store.size(), 0);
});

test('fixed rules run before the AI is ever called', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'message', line: 'x x x', reason: '' });
  await processUpdate(msg(CAPTAIN, 'bel de gast op 06-12345678'), { config, store, ai });
  await processUpdate(msg(STRANGER, 'vault lamp kapot'), { config, store, ai });
  await processUpdate(msg(CAPTAIN, 'zie https://example.com'), { config, store, ai });
  assert.equal(ai.calls.length, 0);
});

test('not a notice: nothing posted, redirect at most once per hour', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: false, rooms: [], kind: 'message', line: '', reason: 'personal chat' });
  const a = await processUpdate(msg(CAPTAIN, 'wie gaat er vanavond mee eten?'), { config, store, ai });
  const b = await processUpdate(msg(CAPTAIN, 'en morgen?'), { config, store, ai });
  assert.deepEqual(a.replies, [REDIRECT_TEXT]); assert.deepEqual(b.replies, []); assert.equal(store.size(), 0);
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
  const refused = await processUpdate(msg(CAPTAIN, '/alchemist lamp kapot'), { config, store, ai });
  assert.equal(refused.accepted, false); assert.match(refused.replies[0], /eigen kamer/);
});

test('customer service can reach all rooms; /weg removes every room of that message', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault', 'architect'], kind: 'message', line: 'Groep van 18:30 komt 20 min later.', reason: '' });
  const u = msg(CS, 'de groep van half 7 in vault en architect is 20 minuten later');
  assert.equal((await processUpdate(u, { config, store, ai })).accepted, true);
  assert.equal(store.size(), 2);
  await processUpdate(msg(CS, '/weg', { reply_to_message: { message_id: u.message.message_id } }), { config, store, ai });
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

test('a captain naming another room is refused before the AI runs', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'fault', line: 'Vault: lamp kapot.', reason: '' });
  const out = await processUpdate(msg(CAPTAIN, 'lamp in de alchemist is kapot'), { config, store, ai });
  assert.equal(out.accepted, false); assert.match(out.replies[0], /eigen kamer/);
  assert.equal(ai.calls.length, 0); assert.equal(store.size(), 0);
  assert.equal((await processUpdate(msg(CS, 'lamp in de alchemist is kapot'), { config, store, ai })).accepted, true); // CS may name any room
});

test('English control commands: /solved and /delete (Dutch ones still work)', async () => {
  const store = createStore();
  const ai = aiReturns({ is_notice: true, rooms: ['vault'], kind: 'fault', line: 'Vault: deur klemt.', reason: '' });
  const u = msg(CAPTAIN, 'de deur in de vault klemt');
  assert.equal((await processUpdate(u, { config, store, ai })).accepted, true);
  assert.equal(store.size(), 1);
  assert.equal((await processUpdate(msg(CAPTAIN, '/solved vault'), { config, store, ai })).accepted, true);
  assert.equal(store.size(), 0);
  assert.equal((await processUpdate(u, { config, store, ai })).accepted, true);
  await processUpdate(msg(CAPTAIN, '/delete', { reply_to_message: { message_id: u.message.message_id } }), { config, store, ai });
  assert.equal(store.size(), 0);
  assert.equal((await processUpdate(msg(ADMIN, '/solved all'), { config, store, ai })).accepted, true);
  assert.match((await processUpdate(msg(CAPTAIN, '/solved all'), { config, store, ai })).replies[0], /management/);
});
