// Room updates for Mrs. Hudson (decision 30): /update capture, fixed rules, 8-week store, delete. Invented data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryKv } from '../lib/kv.js';
import { createStore } from '../lib/notice-bot.js';
import { handleHudsonUpdate, parseUpdateCommand, listUpdates, saveUpdate, deleteUpdate, UPDATE_TTL_SEC } from '../lib/hudson-updates.js';
import { handleNoticeUpdate } from '../lib/telegram.js';
import { loadHudson, updatesFor } from '../lib/hudson.js';
import { GET } from '../api/hudson.js';

const CHAT = -1001;
const T0 = Date.parse('2026-12-16T12:00:00.000Z');
const DAY = 24 * 3600 * 1000;
const ON = { HUDSON_ENABLED: '1' };
const config = { allowedChatId: CHAT, captainRooms: { 11: ['vault'], 12: ['brainfog'] }, csIds: [21], adminIds: [31], helpText: null };
let mid = 100;
const msg = (uid, text, extra = {}) => ({ message: { message_id: ++mid, date: Math.floor(T0 / 1000), chat: { id: CHAT, type: 'supergroup' }, from: { id: uid, first_name: 'Testa' }, text, ...extra } });
const setup = () => { let now = T0; const kv = createMemoryKv({ now: () => now }); return { kv, store: createStore(), at: (t) => { now = t; }, now: () => now }; };
const run = (s, update, env = ON) => handleHudsonUpdate(update, { config, store: s.store, kv: s.kv, now: s.now(), env });

test('a captain posts an update for the own room: saved, confirmed, shown at once', async () => {
  const s = setup();
  const out = await run(s, msg(11, '/update vault New lock on chest 2, code card in the drawer'));
  assert.equal(out.accepted, true);
  assert.match(out.replies[0], /^Update saved \(The Vault, 8 weeks\): "New lock on chest 2, code card in the drawer" No guest names/);
  const [u] = await listUpdates({ kv: s.kv });
  assert.deepEqual({ room: u.room, text: u.text, by: u.by, source: u.source }, { room: 'vault', text: 'New lock on chest 2, code card in the drawer', by: 'captain', source: 'telegram' });
  assert.ok(!('author' in u) && !JSON.stringify(u).includes('Testa'), 'no name is stored');
  const shown = updatesFor(await listUpdates({ kv: s.kv }), ['vault'], T0);
  assert.equal(shown.length, 1);
  assert.ok(!('authorId' in shown[0]), 'the Telegram user id never leaves the server');
});

test('off by default: /update is left to the notices bot and nothing is stored', async () => {
  const s = setup();
  assert.equal(await run(s, msg(11, '/update vault Something new here'), {}), null);
  assert.deepEqual(await listUpdates({ kv: s.kv }), []);
});

test('not ours: other commands, plain text, another chat, a private chat', async () => {
  const s = setup();
  assert.equal(await run(s, msg(11, '/vault door sticks')), null);
  assert.equal(await run(s, msg(11, 'just chatting')), null);
  assert.equal(await run(s, msg(11, '/update vault text here', { chat: { id: -999, type: 'supergroup' } })), null);
  assert.equal(await run(s, msg(11, '/update vault text here', { chat: { id: 11, type: 'private' } })), null);
  assert.equal(parseUpdateCommand({}), null);
});

test('only listed posters; unknown senders get no reply and nothing is stored', async () => {
  const s = setup();
  const out = await run(s, msg(99, '/update vault I am not on the list'));
  assert.deepEqual([out.accepted, out.replies], [false, []]);
  assert.deepEqual(await listUpdates({ kv: s.kv }), []);
});

test('captains post for their own rooms only; /update all is for customer service and management', async () => {
  const s = setup();
  assert.match((await run(s, msg(11, '/update architect Projector replaced'))).replies[0], /only post updates for your own room\(s\): The Vault/);
  assert.match((await run(s, msg(11, '/update all New walkies at every desk'))).replies[0], /customer service and management only/);
  assert.equal((await run(s, msg(21, '/update architect Projector replaced'))).accepted, true);
  assert.equal((await run(s, msg(31, '/update alle New walkies at every desk'))).accepted, true);
  assert.equal((await run(s, msg(12, '/update brainfog Door bell fixed'))).accepted, true);
  assert.deepEqual((await listUpdates({ kv: s.kv })).map((u) => u.room).sort(), ['all', 'architect', 'brain-fog']);
});

test('fixed rules: no phone number, e-mail address or link, no forwards, length limits, known rooms', async () => {
  const s = setup();
  for (const [text, re] of [
    ['/update vault Call 06 12345678 about the lock', /No phone numbers or e-mail addresses/],
    ['/update vault Mail someone@example.com', /No phone numbers or e-mail addresses/],
    ['/update vault See https://www.example.com/x', /No links in an update\. Update not saved\./],
    [`/update vault ${'x'.repeat(301)}`, /too long \(max 300/],
    ['/update vault', /^Use: \/update room text/],
    ['/update', /^Use: \/update room text/],
    ['/update cellar Something happened', /^Use: \/update room text/],
    ['/update timecrimes New prop', /Time Crimes is not on the cockpit\. Update not saved\./],
  ]) {
    const out = await run(s, msg(31, text));
    assert.equal(out.accepted, false, text);
    assert.match(out.replies[0], re, text);
  }
  assert.match((await run(s, msg(31, '/update vault Forwarded thing', { forward_date: 1 }))).replies[0], /Forwarded messages are not saved/);
  assert.deepEqual(await listUpdates({ kv: s.kv }), []);
});

test('the same update twice within ten minutes is refused; an edit replaces the text', async () => {
  const s = setup();
  const first = msg(11, '/update vault Hint screen is dimmer now');
  await run(s, first);
  assert.match((await run(s, msg(11, '/update vault hint screen is dimmer now'))).replies[0], /already saved/);
  const edit = { edited_message: { ...first.message, text: '/update vault Hint screen is brighter now' } };
  assert.equal((await run(s, edit)).accepted, true);
  assert.deepEqual((await listUpdates({ kv: s.kv })).map((u) => u.text), ['Hint screen is brighter now']);
});

test('kept eight weeks, then gone from the store by itself', async () => {
  const s = setup();
  await run(s, msg(11, '/update vault New lock on chest 2'));
  assert.equal(UPDATE_TTL_SEC, 56 * 24 * 3600);
  s.at(T0 + 55 * DAY);
  assert.equal((await listUpdates({ kv: s.kv })).length, 1);
  s.at(T0 + 56 * DAY + 1000);
  assert.deepEqual(await listUpdates({ kv: s.kv }), []);
  assert.deepEqual(await s.kv.zrange('hud:updates'), [], 'the index entry is cleaned up too');
  assert.equal(await saveUpdate({ id: 'old', room: 'vault', text: 'Too old to keep', postedAt: new Date(T0 - 57 * DAY).toISOString() }, { kv: s.kv, now: T0 }), false);
});

test('/delete as a reply removes an update: the poster, the room captain, customer service or management', async () => {
  const s = setup();
  const post = msg(21, '/update vault Walkie on the charger please');
  await run(s, post);
  const reply = (uid) => msg(uid, '/delete', { reply_to_message: { message_id: post.message.message_id } });
  assert.match((await run(s, reply(12))).replies[0], /only remove updates for your own room/);
  assert.equal((await listUpdates({ kv: s.kv })).length, 1);
  const out = await run(s, reply(11));
  assert.deepEqual([out.accepted, out.replies], [true, ['Update removed.']]);
  assert.deepEqual(await listUpdates({ kv: s.kv }), []);
  await run(s, post);
  assert.equal((await run(s, reply(31))).accepted, true, 'management can always delete');
  assert.equal(await run(s, msg(31, '/delete', { reply_to_message: { message_id: 1 } })), null, '/delete on something else goes to the notices bot');
  await deleteUpdate('missing', { kv: s.kv });
});

test('wired into the Telegram webhook: reply sent, the notices bar is not touched', async () => {
  const s = setup();
  const sent = [];
  const out = await handleNoticeUpdate(msg(11, '/update vault New lock on chest 2'), { env: { ...ON, TELEGRAM_ALLOWED_CHAT_ID: String(CHAT) }, send: async (chat, text) => { sent.push([chat, text]); }, deps: { config, store: s.store, kv: s.kv, ai: async () => { throw new Error('the AI must not be called'); } } });
  assert.equal(out.hudson, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], CHAT);
  assert.equal(await s.store.size(), 0, 'no notice was created');
  assert.equal((await listUpdates({ kv: s.kv })).length, 1);
});

test('switched off, the webhook behaves exactly as before for /update', async () => {
  const s = setup();
  const sent = [];
  const out = await handleNoticeUpdate(msg(11, '/update vault New lock on chest 2'), { env: {}, send: async (c, t) => { sent.push(t); }, deps: { config, store: s.store, kv: s.kv, ai: async () => ({}) } });
  assert.ok(!out.hudson);
  assert.match(sent[0], /Not understood: unknown command \/update/);
  assert.deepEqual(await listUpdates({ kv: s.kv }), []);
});

test('the panel API shows stored updates when switched on, and only demo data with the demo flag', async () => {
  const s = setup();
  await run(s, msg(11, '/update vault New lock on chest 2'));
  const get = async (qs, env) => (await (await GET(new Request(`https://cockpit.test/api/hudson?${qs}`), { env, now: T0, kv: s.kv })).json());
  assert.deepEqual((await get('view=vault', ON)).updates.map((u) => u.text), ['New lock on chest 2']);
  assert.deepEqual((await get('view=architect', ON)).updates, []);
  assert.ok((await get('view=vault&demo=hudson', { VERCEL_ENV: 'preview' })).updates.every((u) => u.id.startsWith('demo-')));
  assert.deepEqual((await loadHudson({ kv: { zrange: async () => { throw new Error('store down'); } } })).updates, [], 'a store failure gives an empty list');
});

test('HUDSON_CAPTURE saves updates while the panel and its API stay off', async () => {
  const s = setup();
  const env = { HUDSON_CAPTURE: '1', VERCEL_ENV: 'production' };
  assert.equal((await run(s, msg(11, '/update vault New lock on chest 2'), env)).accepted, true);
  assert.equal((await listUpdates({ kv: s.kv })).length, 1);
  assert.equal((await GET(new Request('https://cockpit.test/api/hudson?view=vault'), { env, now: T0, kv: s.kv })).status, 404);
});
