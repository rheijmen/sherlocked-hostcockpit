import test from 'node:test';
import assert from 'node:assert/strict';
import { createNotice, noticesForRooms, listNotices } from '../lib/notices.js';
import { createMemoryKv } from '../lib/kv.js';

test('expiry: notice 48 h, fault capped at 14 days; room filter; faults first', async () => {
  let now = Date.parse('2026-12-08T10:00:00Z');
  const kv = createMemoryKv({ now: () => now });
  const o = () => ({ kv, now });
  const n = await createNotice({ text: 'Kerstborrel', rooms: [] }, o());
  const f = await createNotice({ text: 'Vault: deur klemt', rooms: ['vault'], kind: 'fault', expiresAt: '2027-06-01T00:00:00Z' }, o());
  await createNotice({ text: 'Alchemist: lamp', rooms: ['alchemist'] }, o());
  assert.equal(Date.parse(n.expiresAt) - now, 48 * 3600e3);
  assert.equal(Date.parse(f.expiresAt) - now, 14 * 24 * 3600e3);
  assert.deepEqual((await noticesForRooms(['vault', 'architect'], o())).map((x) => x.text), ['Vault: deur klemt', 'Kerstborrel']);
  now += 49 * 3600e3;
  assert.deepEqual((await noticesForRooms(['vault'], o())).map((x) => x.text), ['Vault: deur klemt']);
  now += 14 * 24 * 3600e3;
  assert.equal((await listNotices({ status: 'all' }, o())).length, 0, 'store drops records after expiry plus 24 h');
  await assert.rejects(createNotice({ text: 'x', rooms: ['mars'] }, o()), /unknown room/);
  await assert.rejects(createNotice({ text: '  ' }, o()), /empty/);
});
