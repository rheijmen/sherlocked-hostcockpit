import test from 'node:test';
import assert from 'node:assert/strict';
import { handleFeedback } from '../lib/feedback.js';
import { createMemoryKv } from '../lib/kv.js';

test('feedback: sends room + text, refuses customer data, rate-limits, explicit when not configured', async () => {
  const kv = createMemoryKv();
  const sent = [];
  const send = async (m) => { sent.push(m); };
  let r = await handleFeedback({ text: 'Taalvlag mist bij Architect', name: 'Anna', view: 'architect', ip: '203.0.113.5' }, { kv, send });
  assert.equal(r.status, 200);
  assert.match(sent[0].subject, /The Architect/); assert.match(sent[0].text, /Van: Anna/);
  r = await handleFeedback({ text: 'Bel klant op 06 12345678', view: 'vault', ip: '203.0.113.5' }, { kv, send });
  assert.equal(r.status, 400);
  r = await handleFeedback({ text: 'mail a@b.nl', view: 'vault', ip: '203.0.113.5' }, { kv, send });
  assert.equal(r.status, 400);
  assert.equal((await handleFeedback({ text: 'ok tekst', view: 'mars', ip: 'x' }, { kv, send })).status, 400);
  for (let i = 0; i < 4; i++) await handleFeedback({ text: `punt ${i}`, view: 'vault', ip: '203.0.113.5' }, { kv, send });
  assert.equal((await handleFeedback({ text: 'nog een', view: 'vault', ip: '203.0.113.5' }, { kv, send })).status, 429);
  const nc = await handleFeedback({ text: 'hallo daar', view: 'desk-x', ip: 'y' }, { kv, send });
  assert.equal(nc.status, 400);
  const notConf = await handleFeedback({ text: 'hallo daar', view: 'vault-architect', ip: 'z' }, { kv, env: {} });
  assert.equal(notConf.status, 503);
});
