// Run: node --test spikes/notices/   (synthetic updates only, no real chats or people)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseUpdate, createStore, createServer, checkRules, NOTICE_TTL_MS, LIMITS, HELP_TEXT, REDIRECT_TEXT } from './notices.mjs';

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
  const replies = [];
  const config = { allowedChatId: CHAT, captainRooms: {}, adminIds: [1] };
  const srv = createServer({ secret: 'test-secret-not-real', config, reply: (m, txt) => replies.push(txt) }).listen(0);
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
  assert.deepEqual(await other.json(), { accepted: false });
  assert.match(replies[0], /alle kamers/);
  } finally { srv.closeAllConnections(); srv.close(); }
});

// ---- rules and filter ----
const CAPTAIN = 2, ADMIN = 1, STRANGER = 3, CS = 4;
const cfg = { allowedChatId: CHAT, captainRooms: { [CAPTAIN]: ['vault', 'architect'] }, csIds: [CS], adminIds: [ADMIN] };
const as = (uid, text, extra = {}) => { const u = upd(text, extra, Math.floor(Date.now() / 1000)); u.message.from.id = uid; return u; };
const check = (u, store = createStore()) => checkRules(u, parseUpdate(u), cfg, store);

test('only the allowed group and listed senders', () => {
  assert.equal(check(as(STRANGER, '/vault Lamp kapot')).silent, true);
  const other = as(CAPTAIN, '/vault Lamp kapot'); other.message.chat.id = 42;
  assert.equal(check(other).silent, true);
  const bot = as(CAPTAIN, '/vault Lamp kapot'); bot.message.from.is_bot = true;
  assert.equal(check(bot).ok, false);
  assert.equal(check(as(CAPTAIN, '/vault Lamp kapot')).ok, true);
});

test('plain chat gets the redirect once per hour, a typo gets help', () => {
  const s = createStore();
  assert.equal(check(as(CAPTAIN, 'wie heeft de sleutel?'), s).reason, REDIRECT_TEXT);
  assert.equal(check(as(CAPTAIN, 'en de lamp?'), s).silent, true);       // no spam within the hour
  assert.equal(check(as(STRANGER, 'hoi allemaal'), s).silent, true);    // not on a list: silent in the group
  const typo = check(as(CAPTAIN, '/valt Lamp kapot'));
  assert.notEqual(typo.silent, true); assert.match(typo.reason, /help/);
});

test('/help gives the house rules, strangers get nothing', () => {
  const h = check(as(CAPTAIN, '/help'));
  assert.equal(h.help, true); assert.equal(h.reason, HELP_TEXT);
  assert.equal(check(as(STRANGER, '/help')).silent, true);
});

test('customer service may use /alle but not clear all faults', () => {
  assert.equal(check(as(CS, '/alle Telefoon ligt eruit, bel via mobiel')).ok, true);
  assert.equal(check(as(CS, '/vault Groep van 18:30 komt 20 min later')).ok, true);
  assert.equal(check(as(CS, '/opgelost alle')).ok, false);
});

test('captains cannot use /alle; clearing all faults is management only', () => {
  assert.equal(check(as(CAPTAIN, '/alle Iedereen opletten')).ok, false);
  assert.equal(check(as(ADMIN, '/alle Iedereen opletten')).ok, true);
  assert.equal(check(as(CAPTAIN, '/opgelost alle')).ok, false);
  assert.equal(check(as(CAPTAIN, '/opgelost vault')).ok, true);
});

test('privacy and content filter', () => {
  assert.match(check(as(CAPTAIN, '/vault Bel klant terug op 06-12345678')).reason, /telefoonnummer/);
  assert.match(check(as(CAPTAIN, '/vault Mail jan@example.com')).reason, /e-mail/);
  assert.match(check(as(CAPTAIN, '/vault Zie https://example.com')).reason, /links/);
  assert.match(check(as(CAPTAIN, '/vault ok')).reason, /kort/);
  assert.match(check(as(CAPTAIN, '/vault ' + 'x'.repeat(LIMITS.maxLen + 1))).reason, /lang/);
  assert.match(check(as(CAPTAIN, '/vault Iets', { forward_origin: { type: 'user' } })).reason, /Doorgestuurde/);
  assert.equal(check(as(CAPTAIN, '/vault Om 18:30 komt de monteur, kamer 2')).ok, true); // times are fine
});

test('no duplicates, max notices per room', () => {
  const s = createStore();
  const post = (txt) => { const u = as(CAPTAIN, txt); const r = parseUpdate(u); const v = checkRules(u, r, cfg, s); if (v.ok) s.apply(r); return v; };
  assert.equal(post('/vault Lamp 3 kapot').ok, true);
  assert.match(post('/vault lamp 3 KAPOT').reason, /staat er al/);
  for (let i = 2; i <= LIMITS.maxPerRoom; i++) assert.equal(post(`/vault Melding ${i}`).ok, true);
  assert.match(post('/vault Nog een').reason, /Haal er eerst een weg/);
  assert.equal(post('/architect Andere eigen kamer kan nog').ok, true);
});

test('private chat: redirect reply, nothing stored, once per sender per hour', () => {
  let t0 = Date.now();
  const s = createStore(() => t0);
  const dm = (uid, text) => { const u = as(uid, text); u.message.chat = { id: uid, type: 'private' }; return u; };
  const v1 = checkRules(dm(CAPTAIN, '/vault Lamp kapot'), parseUpdate(dm(CAPTAIN, '/vault Lamp kapot')), cfg, s, t0);
  assert.equal(v1.ok, false); assert.equal(v1.reason, REDIRECT_TEXT);
  assert.equal(s.size(), 0);                                                         // a DM never becomes a notice
  assert.equal(checkRules(dm(CAPTAIN, 'hoi'), parseUpdate(dm(CAPTAIN, 'hoi')), cfg, s, t0 + 1000).silent, true);
  assert.equal(checkRules(dm(STRANGER, 'hoi'), parseUpdate(dm(STRANGER, 'hoi')), cfg, s, t0).reason, REDIRECT_TEXT);
  assert.equal(checkRules(dm(CAPTAIN, 'hoi'), parseUpdate(dm(CAPTAIN, 'hoi')), cfg, s, t0 + LIMITS.reminderMs).reason, REDIRECT_TEXT);
});

test('captains only post, clear and remove in their own rooms', () => {
  const s = createStore();
  const run = (uid, text, extra) => { const u = as(uid, text, extra); const r = parseUpdate(u); const v = checkRules(u, r, cfg, s); if (v.ok) s.apply(r); return { v, u }; };
  assert.equal(run(CAPTAIN, '/vault Lamp kapot').v.ok, true);
  assert.match(run(CAPTAIN, '/alchemist Slot hapert').v.reason, /eigen kamer/);
  assert.match(run(CAPTAIN, '/storing alchemist Slot hapert').v.reason, /eigen kamer/);
  assert.match(run(CAPTAIN, '/opgelost alchemist').v.reason, /eigen kamer/);
  const csPost = run(CS, '/alchemist Groep komt later');                          // CS may post anywhere
  assert.equal(csPost.v.ok, true);
  assert.match(run(CAPTAIN, '/weg', { reply_to_message: { message_id: csPost.u.message.message_id } }).v.reason, /eigen kamer/);
  assert.equal(run(ADMIN, '/storing alchemist Slot hapert').v.ok, true);           // management anywhere
});
