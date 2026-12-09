import test from 'node:test';
import assert from 'node:assert/strict';
import { handleHostMessage, contactMap } from '../lib/messages.js';
import { createMemoryKv } from '../lib/kv.js';

const settings = { settings: { hostContacts: [{ l1ndaEmployeeId: 11, telegramUserId: 5001, name: 'Anna' }] } };

function setup(send) {
  const sent = [];
  const deps = { env: { TELEGRAM_BOT_TOKEN: 'fake' }, kv: createMemoryKv(), readSettings: async () => settings, send: send || (async (chat, text) => { sent.push({ chat, text }); }) };
  return { sent, deps };
}

test('sends to the mapped Telegram user with the room it came from', async () => {
  const { sent, deps } = setup();
  const r = await handleHostMessage({ employeeId: 11, room: 'vault', view: 'architect', text: 'Kun je even   naar de Vault komen?', ip: '1' }, deps);
  assert.equal(r.status, 200); assert.match(r.message, /Anna/);
  assert.equal(sent[0].chat, 5001);
  assert.equal(sent[0].text, 'Message from the Architect computer (host cockpit), about the Vault:\nKun je even naar de Vault komen?');
});

test('refuses unknown host, empty/long text, customer data, bad rooms', async () => {
  const { sent, deps } = setup();
  assert.equal((await handleHostMessage({ employeeId: 12, room: 'vault', view: 'vault', text: 'hoi', ip: '1' }, deps)).status, 404);
  assert.equal((await handleHostMessage({ employeeId: 11, room: 'vault', view: 'vault', text: ' ', ip: '1' }, deps)).status, 400);
  assert.equal((await handleHostMessage({ employeeId: 11, room: 'vault', view: 'vault', text: 'x'.repeat(301), ip: '1' }, deps)).status, 400);
  assert.equal((await handleHostMessage({ employeeId: 11, room: 'vault', view: 'vault', text: 'bel 06 12345678', ip: '1' }, deps)).status, 400);
  assert.equal((await handleHostMessage({ employeeId: 11, room: 'vault', view: 'vault', text: 'zie www.x.nl', ip: '1' }, deps)).status, 400);
  assert.equal((await handleHostMessage({ employeeId: 11, room: 'mars', view: 'vault', text: 'hoi', ip: '1' }, deps)).status, 400);
  assert.equal(sent.length, 0);
});

test('rate limit per host (6 per 10 min) and clear answer when the host never started the bot', async () => {
  const { sent, deps } = setup();
  for (let i = 0; i < 6; i++) await handleHostMessage({ employeeId: 11, room: 'vault', view: 'vault', text: `bericht ${i}`, ip: String(i) }, deps);
  assert.equal((await handleHostMessage({ employeeId: 11, room: 'vault', view: 'vault', text: 'nog een', ip: '9' }, deps)).status, 429);
  assert.equal(sent.length, 6);
  const blocked = setup(async () => { throw Object.assign(new Error('Telegram HTTP 403'), { code: 'not_started' }); });
  const r = await handleHostMessage({ employeeId: 11, room: 'vault', view: 'vault', text: 'hoi', ip: '1' }, blocked.deps);
  assert.equal(r.status, 409); assert.match(r.message, /Start/);
  assert.equal(contactMap({ settings: { hostContacts: [{ l1ndaEmployeeId: 'x', telegramUserId: 1 }] } }).size, 0);
});
