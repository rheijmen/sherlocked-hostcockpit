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
  r = await handleFeedback({ text: 'Bel klant op 06 12345678', name: 'Anna', view: 'vault', ip: '203.0.113.5' }, { kv, send });
  assert.equal(r.status, 400);
  r = await handleFeedback({ text: 'mail a@b.nl', name: 'Anna', view: 'vault', ip: '203.0.113.5' }, { kv, send });
  assert.equal(r.status, 400);
  assert.equal((await handleFeedback({ text: 'ok tekst', view: 'mars', ip: 'x' }, { kv, send })).status, 400);
  for (let i = 0; i < 4; i++) await handleFeedback({ text: `punt ${i}`, name: 'Anna', view: 'vault', ip: '203.0.113.5' }, { kv, send });
  assert.equal((await handleFeedback({ text: 'nog een', name: 'Anna', view: 'vault', ip: '203.0.113.5' }, { kv, send })).status, 429);
  const nc = await handleFeedback({ text: 'hallo daar', name: 'Anna', view: 'desk-x', ip: 'y' }, { kv, send });
  assert.equal(nc.status, 400);
  const notConf = await handleFeedback({ text: 'hallo daar', name: 'Anna', view: 'architect', ip: 'z' }, { kv, env: {} });
  assert.equal(notConf.status, 503);
});

test('feedback: name required (2-40, no phone or e-mail), reply box in body and subject (decision 43)', async () => {
  const kv = createMemoryKv();
  const sent = [];
  const send = async (m) => { sent.push(m); };
  const base = { text: 'De taalvlag mist', view: 'vault', ip: '203.0.113.9' };
  let r = await handleFeedback({ ...base }, { kv, send });
  assert.equal(r.status, 400); assert.equal(r.message, 'Please fill in your first name.');
  r = await handleFeedback({ ...base, name: '  A ', lang: 'nl' }, { kv, send });
  assert.equal(r.status, 400); assert.equal(r.message, 'Vul je voornaam in.');
  assert.equal((await handleFeedback({ ...base, name: 'x'.repeat(41) }, { kv, send })).status, 400);
  assert.equal((await handleFeedback({ ...base, name: 'Anna 06 12345678' }, { kv, send })).status, 400);
  assert.equal(sent.length, 0, 'nothing sent for a refused form');
  r = await handleFeedback({ ...base, name: 'Anna' }, { kv, send });
  assert.equal(r.status, 200);
  assert.equal(sent[0].subject, 'Host cockpit feedback: The Vault');
  assert.match(sent[0].text, /^Kamer: The Vault\nVan: Anna\nWil een reactie: nee\n/);
  r = await handleFeedback({ ...base, name: 'Anna', wantsReply: true }, { kv, send });
  assert.equal(sent[1].subject, 'Host cockpit feedback: The Vault (reactie gevraagd)');
  assert.match(sent[1].text, /Wil een reactie: ja/);
  assert.equal((await handleFeedback({ ...base, name: 'Anna', wantsReply: 'true' }, { kv, send })) && /nee/.test(sent[2].text), true, 'only a real true counts');
});
