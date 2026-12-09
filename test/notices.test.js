import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotice, updateNotice, noticesForRooms, listNotices, NoticeError } from '../lib/notices.js';
import { createMemoryKv } from '../lib/kv.js';
import { renderNotices } from '../lib/render.js';

const H = 3600e3;

test('defaults and caps: normal 48 h, fault 14 days, longer is refused not trimmed', async () => {
  const now = Date.parse('2026-12-08T10:00:00Z');
  const kv = createMemoryKv({ now: () => now });
  const n = await createNotice({ text: '  Kerstborrel   vrijdag ' }, { kv, now });
  assert.equal(n.text, 'Kerstborrel vrijdag'); assert.equal(n.priority, 'normal'); assert.equal(n.source, 'os');
  assert.equal(Date.parse(n.endAt) - now, 48 * H); assert.equal(n.expiresAt, n.endAt);
  const f = await createNotice({ text: 'Vault: deur klemt', rooms: ['vault'], priority: 'fault' }, { kv, now });
  assert.equal(Date.parse(f.endAt) - now, 14 * 24 * H);
  await assert.rejects(createNotice({ text: 'x', priority: 'fault', endAt: '2027-06-01T00:00:00Z' }, { kv, now }),
    (e) => e instanceof NoticeError && e.details.errors[0].path === 'endAt');
  await assert.rejects(createNotice({ text: 'x', rooms: ['mars'] }, { kv, now }), (e) => e.details.errors[0].path === 'rooms');
  await assert.rejects(createNotice({ text: '  ' }, { kv, now }), (e) => e.details.errors[0].path === 'text');
  await assert.rejects(createNotice({ text: 'x'.repeat(201) }, { kv, now }), (e) => /200/.test(e.details.errors[0].message));
  await assert.rejects(createNotice({ text: 'x', priority: 'urgent' }, { kv, now }), (e) => e.details.errors[0].path === 'priority');
  await assert.rejects(createNotice({ text: 'x', startAt: '2027-03-01T00:00:00Z' }, { kv, now }), (e) => e.details.errors[0].path === 'startAt');
});

test('scheduled notices appear at startAt and leave at endAt; room filter; order fault, high, normal', async () => {
  let now = Date.parse('2026-12-08T10:00:00Z');
  const kv = createMemoryKv({ now: () => now });
  const o = () => ({ kv, now });
  await createNotice({ text: 'Normaal', rooms: [] }, o());
  now += 1000;
  await createNotice({ text: 'Belangrijk', rooms: ['architect'], priority: 'high' }, o());
  await createNotice({ text: 'Storing vault', rooms: ['vault'], priority: 'fault' }, o());
  await createNotice({ text: 'Alchemist lamp', rooms: ['alchemist'] }, o());
  await createNotice({ text: 'Morgen', startAt: '2026-12-09T08:00:00Z', endAt: '2026-12-09T20:00:00Z' }, o());
  assert.deepEqual((await noticesForRooms(['vault', 'architect'], o())).map((x) => x.text), ['Storing vault', 'Belangrijk', 'Normaal']);
  assert.equal((await listNotices({ status: 'all' }, o())).find((x) => x.text === 'Morgen').status, 'scheduled');
  now = Date.parse('2026-12-09T09:00:00Z');
  assert.ok((await noticesForRooms(['vault'], o())).some((x) => x.text === 'Morgen'));
  now = Date.parse('2026-12-09T21:00:00Z');
  assert.ok(!(await noticesForRooms(['vault'], o())).some((x) => x.text === 'Morgen'));
  now += 30 * 24 * H;
  assert.equal((await listNotices({ status: 'all' }, o())).length, 0, 'store drops records after end plus 24 h');
});

test('update: partial change keeps the rest; priority change re-checks the span', async () => {
  const now = Date.parse('2026-12-08T10:00:00Z');
  const kv = createMemoryKv({ now: () => now });
  const f = await createNotice({ text: 'Vault: deur klemt', rooms: ['vault'], priority: 'fault' }, { kv, now });
  const u = await updateNotice(f.id, { text: 'Vault: deur klemt, stevig duwen' }, 'rik@example.com', { kv, now });
  assert.equal(u.text, 'Vault: deur klemt, stevig duwen'); assert.equal(u.endAt, f.endAt); assert.equal(u.updatedBy, 'rik@example.com');
  const d = await updateNotice(f.id, { priority: 'normal' }, 'rik@example.com', { kv, now });
  assert.equal(Date.parse(d.endAt) - now, 48 * H, 'fault end no longer fits a normal notice, so it shortens to 48 h');
  await assert.rejects(updateNotice('ntc_NOPE', { text: 'x' }, 'a', { kv, now }), (e) => e.code === 'not_found');
});

test('render: one line at a time with arrows, faults first, text escaped', () => {
  const html = renderNotices([
    { text: 'Storing <x>', priority: 'fault' }, { text: 'Een', priority: 'high' }, { text: 'Twee', priority: 'normal' }, { text: 'Drie', priority: 'normal' }]);
  assert.ok(html.includes('<b>Fault:</b> Storing &lt;x&gt;'));
  assert.ok(renderNotices([{ text: 'x', priority: 'fault' }], 'nl').includes('<b>Storing:</b>'));
  assert.equal((html.match(/class="notice /g) || []).length, 4); assert.equal((html.match(/ on"/g) || []).length, 1);
  assert.ok(html.includes('1/4') && html.includes('tk-next'));
});
