import test from 'node:test';
import assert from 'node:assert/strict';
import { createLinkCode, redeemLinkCode, linksFor } from '../lib/hostlink.js';
import { handleTelegramUpdate, webhookAuthorised } from '../lib/telegram.js';
import { handleHostMessage } from '../lib/messages.js';
import { createMemoryKv } from '../lib/kv.js';

const env = { TELEGRAM_BOT_USERNAME: '@testbot', TELEGRAM_WEBHOOK_SECRET: 'fake-secret-0123456789' };
const priv = (id, text) => ({ message: { text, from: { id, first_name: 'X' }, chat: { id, type: 'private' } } });

test('link flow: code in a t.me deep link, /start links, single use, /unlink (alias /ontkoppel) removes', async () => {
  const kv = createMemoryKv();
  const sent = [];
  const send = async (chat, text) => { sent.push({ chat, text }); };
  const r = await createLinkCode({ employeeId: 11, name: 'Anna', ip: '1' }, { kv, env });
  assert.equal(r.status, 200);
  const code = r.url.match(/^https:\/\/t\.me\/testbot\?start=([A-Za-z0-9_-]{24})$/)[1];
  await handleTelegramUpdate(priv(5001, `/start ${code}`), { env, send, deps: { kv } });
  assert.match(sent[0].text, /linked as Anna/);
  assert.equal((await linksFor([11, 12], { kv })).get(11).telegramUserId, 5001);
  await handleTelegramUpdate(priv(6002, `/start ${code}`), { env, send, deps: { kv } });
  assert.match(sent[1].text, /expired or was already used/);
  assert.equal((await linksFor([11], { kv })).get(11).telegramUserId, 5001, 'second use does not steal the link');
  // A linked host can now be messaged without any OS list.
  const out = [];
  const m = await handleHostMessage({ employeeId: 11, room: 'vault', view: 'vault', text: 'hoi', ip: '2' },
    { env, kv, readSettings: async () => ({ settings: {} }), send: async (c, t) => out.push(c) });
  assert.equal(m.status, 200); assert.deepEqual(out, [5001]);
  await handleTelegramUpdate(priv(5001, '/unlink'), { env, send, deps: { kv } });
  assert.equal((await linksFor([11], { kv })).size, 0);
  assert.match(sent.at(-1).text, /You are unlinked/);
  // the Dutch /ontkoppel stays as a silent alias
  const r2 = await createLinkCode({ employeeId: 11, name: 'Anna', ip: '1' }, { kv, env });
  await handleTelegramUpdate(priv(5001, `/start ${r2.url.split('start=')[1]}`), { env, send, deps: { kv } });
  await handleTelegramUpdate(priv(5001, '/ontkoppel'), { env, send, deps: { kv } });
  assert.equal((await linksFor([11], { kv })).size, 0);
});

test('group messages and other text go to the notices seam, not the link handler', async () => {
  const sent = [];
  const r = await handleTelegramUpdate({ message: { text: '/start abc', from: { id: 1 }, chat: { id: -100, type: 'supergroup' } } }, { env, send: async (c, t) => sent.push(t) });
  assert.equal(r, null); assert.equal(sent.length, 0);
  await handleTelegramUpdate(priv(1, '/koppel'), { env, send: async (c, t) => sent.push(t) });
  assert.match(sent[0], /scan the QR code/);
});

test('webhook secret header required; bad employee id refused', async () => {
  const ok = new Request('https://x/api/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': env.TELEGRAM_WEBHOOK_SECRET } });
  const bad = new Request('https://x/api/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': 'nope' } });
  assert.equal(webhookAuthorised(ok, env), true); assert.equal(webhookAuthorised(bad, env), false);
  assert.equal(webhookAuthorised(ok, {}), false, 'no secret configured: closed');
  assert.equal((await createLinkCode({ employeeId: 0, name: 'x' }, { kv: createMemoryKv(), env })).status, 400);
});
