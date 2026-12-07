// Run: node --test spikes/notices/   (synthetic updates only, no real chats or people)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUpdate, createStore, createServer, NOTICE_TTL_MS } from './notices.mjs';

const CHAT = -1001234567890;
let nextId = 1;
const upd = (text, extra = {}, date = 1_765_000_000) => ({ update_id: nextId, message: { message_id: nextId++, date, chat: { id: CHAT, type: 'supergroup' }, from: { id: 1, first_name: 'Testcaptain' }, text, ...extra } });

test('tags one room and all rooms', () => {
  assert.equal(parseUpdate(upd('/alle Koffiemachine kapot')).notice.target, 'all');
  assert.equal(parseUpdate(upd('/vault Lamp 3 flikkert')).notice.target, 'vault');
  assert.equal(parseUpdate(upd('/vault@SherlockedNoticesBot Lamp 3')).notice.target, 'vault');
  assert.equal(parseUpdate(upd('gewoon chatten')).action, 'ignore');
  assert.equal(parseUpdate(upd('/kelder iets')).action, 'ignore');
});

test('room page shows its own and all-room notices, faults first', () => {
  const s = createStore(() => 1_765_000_000_000 + 1000);
  s.apply(parseUpdate(upd('/alle Team-uitje vrijdag')));
  s.apply(parseUpdate(upd('/architect Puzzel 2 los')));
  s.apply(parseUpdate(upd('/storing vault Deur 2 klemt')));
  assert.deepEqual(s.forRoom('vault').map((n) => n.kind), ['fault', 'notice']);
  assert.equal(s.forRoom('architect').length, 2);
});

test('notice dropped after 48 h, fault stays until cleared', () => {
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

test('edit replaces, /weg as reply removes', () => {
  const s = createStore(() => 1_765_000_000_000);
  const u = upd('/vault Eerste versie');
  s.apply(parseUpdate(u));
  s.apply(parseUpdate({ update_id: 99, edited_message: { ...u.message, text: '/vault Tweede versie' } }));
  assert.equal(s.forRoom('vault')[0].text, 'Tweede versie');
  s.apply(parseUpdate(upd('/weg', { reply_to_message: { message_id: u.message.message_id } })));
  assert.equal(s.size(), 0);
});

test('endpoint rejects a wrong secret and accepts the right one', async () => {
  const srv = createServer({ secret: 'test-secret-not-real', allowedChatIds: [CHAT] }).listen(0);
  try {
  const base = `http://127.0.0.1:${srv.address().port}`;
  const post = (h, body) => fetch(`${base}/api/telegram`, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) });
  assert.equal((await post({}, upd('/alle x'))).status, 401);
  assert.equal((await post({ 'x-telegram-bot-api-secret-token': 'wrong' }, upd('/alle x'))).status, 401);
  const t0 = Date.now();
  assert.equal((await post({ 'x-telegram-bot-api-secret-token': 'test-secret-not-real' }, upd('/alle Hallo', {}, Math.floor(Date.now() / 1000)))).status, 200);
  const list = await (await fetch(`${base}/api/notices?room=vault`)).json();
  assert.equal(list[0].text, 'Hallo');
  assert.ok(Date.now() - t0 < 1000);
  const other = await post({ 'x-telegram-bot-api-secret-token': 'test-secret-not-real' }, { message: { ...upd('/alle spam').message, chat: { id: 42 } } });
  assert.equal(await other.text(), 'ignored');
  } finally { srv.closeAllConnections(); srv.close(); }
});
