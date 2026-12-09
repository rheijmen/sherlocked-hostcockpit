import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { handleAdmin, signRequest } from '../lib/admin.js';
import { createMemoryKv } from '../lib/kv.js';
import { createNotice } from '../lib/notices.js';
import { recordStatus } from '../lib/status.js';

const SECRET = 'f'.repeat(64); // fake
const env = { HOST_COCKPIT_ADMIN_SECRET: SECRET };
const NOW = Date.parse('2026-12-08T14:03:00.000Z');
const BASE = 'https://cockpit.test';

function req(method, path, { body = '', actor = 'rik@example.com', ts = Math.floor(NOW / 1000), secret = SECRET, idem, sig } = {}) {
  const headers = {
    'x-cockpit-timestamp': String(ts), 'x-cockpit-actor': actor,
    'x-cockpit-signature': sig || signRequest(secret, { timestamp: String(ts), method, path, actor, body }),
  };
  if (body) headers['content-type'] = 'application/json';
  if (idem) headers['idempotency-key'] = idem;
  return new Request(BASE + path, { method, headers, body: body || undefined });
}

function setup() {
  const kv = createMemoryKv({ now: () => NOW });
  let doc = { version: 7, updatedAt: '2026-12-08T12:00:00.000Z', updatedBy: 'a@example.com',
    settings: { ipWhitelist: [{ ip: '203.0.113.10', label: 'Beurs' }], posters: [] }, staticTexts: { onCall: 'x', captains: {} } };
  const writes = [];
  const deps = { env, kv, now: NOW, readSettings: async () => structuredClone(doc), writeSettings: async (d) => { writes.push(d); doc = d; } };
  return { kv, deps, writes, getDoc: () => doc };
}

const code = async (res) => (await res.clone().json()).error?.code;

test('auth: good signature passes; missing, wrong, stale and replayed are 401', async () => {
  const { deps } = setup();
  assert.equal((await handleAdmin(req('GET', '/api/admin/v1/integrations'), 'integrations', deps)).status, 200);
  const r1 = await handleAdmin(new Request(`${BASE}/api/admin/v1/settings`), 'settings', deps);
  assert.equal(r1.status, 401); assert.equal(await code(r1), 'unauthorized');
  assert.equal(await code(await handleAdmin(req('GET', '/api/admin/v1/settings', { secret: 'e'.repeat(64) }), 'settings', deps)), 'unauthorized');
  assert.equal(await code(await handleAdmin(req('GET', '/api/admin/v1/settings', { ts: Math.floor(NOW / 1000) - 301 }), 'settings', deps)), 'stale_timestamp');
  const r = req('GET', '/api/admin/v1/settings?x=1');
  const again = req('GET', '/api/admin/v1/settings?x=1');
  assert.equal((await handleAdmin(r, 'settings', deps)).status, 200);
  assert.equal(await code(await handleAdmin(again, 'settings', deps)), 'replayed');
  // Signature covers the query string.
  const tampered = req('GET', '/api/admin/v1/notices?status=all');
  const forged = new Request(`${BASE}/api/admin/v1/notices?status=active`, { headers: tampered.headers });
  assert.equal(await code(await handleAdmin(forged, 'notices', deps)), 'unauthorized');
  // Rotation: NEXT secret also accepted.
  const d2 = { ...deps, env: { ...env, HOST_COCKPIT_ADMIN_SECRET_NEXT: 'a'.repeat(64) } };
  assert.equal((await handleAdmin(req('GET', '/api/admin/v1/integrations', { secret: 'a'.repeat(64) }), 'integrations', d2)).status, 200);
  // No secret configured: 500, never open.
  assert.equal((await handleAdmin(req('GET', '/api/admin/v1/integrations', { ts: Math.floor(NOW / 1000) - 1 }), 'integrations', { ...deps, env: {} })).status, 500);
});

test('settings: GET shape, PUT with version check, validation, idempotency', async () => {
  const { deps, writes, getDoc } = setup();
  const g = await (await handleAdmin(req('GET', '/api/admin/v1/settings'), 'settings', deps)).json();
  assert.equal(g.version, 7); assert.equal(g.rooms.length, 4); assert.equal(g.settings.ipWhitelist[0].ip, '203.0.113.10');

  const good = JSON.stringify({ version: 7, settings: { ipWhitelist: [{ ip: '203.0.113.10', label: 'Beurs' }, { ip: '2001:DB8::10', label: '' }],
    posters: [{ telegramUserId: 123456789, name: 'Sanne', role: 'captain', rooms: ['vault'] }, { telegramUserId: 555, name: 'Victor', role: 'management', rooms: [] }] } });
  assert.equal((await handleAdmin(req('PUT', '/api/admin/v1/settings', { body: good }), 'settings', deps)).status, 400, 'needs Idempotency-Key');
  const idem = randomUUID();
  const ok = await handleAdmin(req('PUT', '/api/admin/v1/settings', { body: good, idem, ts: Math.floor(NOW / 1000) - 1 }), 'settings', deps);
  assert.equal(ok.status, 200);
  const okBody = await ok.json();
  assert.equal(okBody.version, 8); assert.equal(okBody.updatedBy, 'rik@example.com'); assert.equal(okBody.settings.ipWhitelist[1].ip, '2001:db8::10');
  assert.equal(getDoc().staticTexts.onCall, 'x', 'static texts survive a PUT');
  // Retry with the same key and body: same answer, not applied twice.
  const retry = await handleAdmin(req('PUT', '/api/admin/v1/settings', { body: good, idem, ts: Math.floor(NOW / 1000) - 2 }), 'settings', deps);
  assert.equal(retry.status, 200); assert.equal((await retry.json()).version, 8); assert.equal(writes.length, 1);
  // Same key, other body.
  assert.equal(await code(await handleAdmin(req('PUT', '/api/admin/v1/settings', { body: good.replace('Sanne', 'Saar'), idem, ts: Math.floor(NOW / 1000) - 3 }), 'settings', deps)), 'idempotency_conflict');
  // Old version.
  const conflict = await handleAdmin(req('PUT', '/api/admin/v1/settings', { body: good, idem: randomUUID(), ts: Math.floor(NOW / 1000) - 4 }), 'settings', deps);
  assert.equal(conflict.status, 409);
  const cb = await conflict.json(); assert.equal(cb.error.code, 'version_conflict'); assert.equal(cb.error.details.current.version, 8);
  // Validation.
  const bad = JSON.stringify({ version: 8, settings: { ipWhitelist: [], posters: [{ telegramUserId: -1, name: '', role: 'boss', rooms: ['mars'] }, { telegramUserId: 9, name: 'A', role: 'captain', rooms: ['mars'] }] } });
  const v = await handleAdmin(req('PUT', '/api/admin/v1/settings', { body: bad, idem: randomUUID(), ts: Math.floor(NOW / 1000) - 5 }), 'settings', deps);
  assert.equal(v.status, 422);
  const paths = (await v.json()).error.details.errors.map((e) => e.path);
  assert.deepEqual(paths, ['ipWhitelist', 'posters[0].telegramUserId', 'posters[1].rooms']);
  const cidr = JSON.stringify({ version: 8, settings: { ipWhitelist: [{ ip: '203.0.113.0/24' }, { ip: '203.0.113.9' }, { ip: '203.0.113.9' }], posters: [] } });
  const v2 = await (await handleAdmin(req('PUT', '/api/admin/v1/settings', { body: cidr, idem: randomUUID(), ts: Math.floor(NOW / 1000) - 6 }), 'settings', deps)).json();
  assert.deepEqual(v2.error.details.errors.map((e) => e.message), ['Not a valid IPv4 or IPv6 address', 'Duplicate address']);
  assert.equal(writes.length, 1, 'nothing written on conflict or validation failure');
});

test('notices: list active/all, soft delete, idempotent delete, 404', async () => {
  const { deps, kv } = setup();
  const a = await createNotice({ text: 'Vault: lock 3 sticks.', rooms: ['vault'], source: 'telegram', postedBy: { telegramUserId: 1, name: 'Sanne' } }, { kv, now: NOW - 3600_000 });
  await createNotice({ text: 'Old one', rooms: [] }, { kv, now: NOW - 49 * 3600_000 }); // expired
  let list = await (await handleAdmin(req('GET', '/api/admin/v1/notices'), 'notices', deps)).json();
  assert.deepEqual(list.notices.map((n) => n.text), ['Vault: lock 3 sticks.']);
  assert.equal(list.notices[0].kind, undefined, 'contract shape only');
  list = await (await handleAdmin(req('GET', '/api/admin/v1/notices?status=all&limit=10'), 'notices', deps)).json();
  assert.deepEqual(list.notices.map((n) => n.status), ['active', 'expired']);
  assert.equal((await handleAdmin(req('GET', '/api/admin/v1/notices?status=bogus'), 'notices', deps)).status, 400);

  const path = `/api/admin/v1/notices/${a.id}`;
  const d1 = await handleAdmin(req('DELETE', path, { idem: randomUUID(), ts: Math.floor(NOW / 1000) - 1 }), 'notice', deps);
  const b1 = await d1.json();
  assert.equal(d1.status, 200); assert.equal(b1.notice.status, 'deleted'); assert.equal(b1.notice.deletedBy, 'rik@example.com');
  const d2 = await handleAdmin(req('DELETE', path, { idem: randomUUID(), ts: Math.floor(NOW / 1000) - 2, actor: 'other@example.com' }), 'notice', deps);
  assert.equal(d2.status, 200); assert.equal((await d2.json()).notice.deletedBy, 'rik@example.com', 'second delete is a no-op success');
  assert.equal((await handleAdmin(req('DELETE', '/api/admin/v1/notices/ntc_NOPE', { idem: randomUUID(), ts: Math.floor(NOW / 1000) - 3 }), 'notice', deps)).status, 404);
  list = await (await handleAdmin(req('GET', '/api/admin/v1/notices', { ts: Math.floor(NOW / 1000) - 4 }), 'notices', deps)).json();
  assert.equal(list.notices.length, 0, 'deleted notice gone from active list');
});

test('integrations: all five, in order, states from own calls, errors sanitized', async () => {
  const { deps, kv } = setup();
  await recordStatus('quinbook', true, null, { kv, now: new Date(NOW - 60_000) });
  await recordStatus('l1nda', false, 'HTTP 503 at https://x.test/api?key=abc token=secret123 for 0612345678', { kv, now: new Date(NOW) });
  const b = await (await handleAdmin(req('GET', '/api/admin/v1/integrations'), 'integrations', deps)).json();
  assert.deepEqual(b.integrations.map((i) => [i.id, i.state]), [['quinbook', 'ok'], ['l1nda', 'failing'], ['voys', 'unknown'], ['telegram', 'unknown'], ['make', 'unknown']]);
  const err = b.integrations[1].lastError;
  assert.ok(!/secret123|abc|0612345678|https/.test(err), err);
});

test('v1.1 draft: POST creates (source os, actor as poster), PATCH edits, deleted is not editable', async () => {
  const { deps } = setup();
  let t = Math.floor(NOW / 1000) - 10;
  const body = JSON.stringify({ text: 'Architect: NL vandaag', rooms: ['architect'], priority: 'high' });
  assert.equal((await handleAdmin(req('POST', '/api/admin/v1/notices', { body, ts: t++ }), 'notices', deps)).status, 400, 'needs Idempotency-Key');
  const idem = randomUUID();
  const c = await handleAdmin(req('POST', '/api/admin/v1/notices', { body, idem, ts: t++ }), 'notices', deps);
  assert.equal(c.status, 201);
  const n = (await c.json()).notice;
  assert.equal(n.source, 'os'); assert.deepEqual(n.postedBy, { email: 'rik@example.com' }); assert.equal(n.status, 'active');
  const again = await handleAdmin(req('POST', '/api/admin/v1/notices', { body, idem, ts: t++ }), 'notices', deps);
  assert.equal((await again.json()).notice.id, n.id, 'retry with the same key does not create a second notice');
  const list = await (await handleAdmin(req('GET', '/api/admin/v1/notices', { ts: t++ }), 'notices', deps)).json();
  assert.equal(list.notices.length, 1);

  const bad = await handleAdmin(req('POST', '/api/admin/v1/notices', { body: JSON.stringify({ text: '', rooms: ['mars'] }), idem: randomUUID(), ts: t++ }), 'notices', deps);
  assert.equal(bad.status, 422); assert.deepEqual((await bad.json()).error.details.errors.map((e) => e.path), ['text', 'rooms']);

  const path = `/api/admin/v1/notices/${n.id}`;
  const p = await handleAdmin(req('PATCH', path, { body: JSON.stringify({ rooms: [] }), idem: randomUUID(), ts: t++ }), 'notice', deps);
  assert.equal(p.status, 200); assert.deepEqual((await p.json()).notice.rooms, []);
  const pu = await handleAdmin(req('PATCH', path, { body: JSON.stringify({ source: 'telegram' }), idem: randomUUID(), ts: t++ }), 'notice', deps);
  assert.equal(pu.status, 422);
  await handleAdmin(req('DELETE', path, { idem: randomUUID(), ts: t++ }), 'notice', deps);
  const pd = await handleAdmin(req('PATCH', path, { body: JSON.stringify({ text: 'x' }), idem: randomUUID(), ts: t++ }), 'notice', deps);
  assert.equal(pd.status, 409); assert.equal((await pd.json()).error.code, 'not_editable');
  assert.equal((await handleAdmin(req('PATCH', '/api/admin/v1/notices/ntc_NOPE', { body: '{"text":"x"}', idem: randomUUID(), ts: t++ }), 'notice', deps)).status, 404);
});

test('v1.1 draft settings: adminEmails and allowedMailDomains validated, kept when omitted', async () => {
  const { deps, getDoc } = setup();
  let t = Math.floor(NOW / 1000) - 20;
  const body = JSON.stringify({ version: 7, settings: { ipWhitelist: [{ ip: '203.0.113.10' }], posters: [], adminEmails: ['Rik@Example.com'], allowedMailDomains: ['example.com'] } });
  const r = await handleAdmin(req('PUT', '/api/admin/v1/settings', { body, idem: randomUUID(), ts: t++ }), 'settings', deps);
  assert.equal(r.status, 200);
  assert.deepEqual((await r.json()).settings.adminEmails, ['rik@example.com']);
  const body2 = JSON.stringify({ version: 8, settings: { ipWhitelist: [{ ip: '203.0.113.10' }], posters: [] } });
  await handleAdmin(req('PUT', '/api/admin/v1/settings', { body: body2, idem: randomUUID(), ts: t++ }), 'settings', deps);
  assert.deepEqual(getDoc().settings.adminEmails, ['rik@example.com'], 'omitted list is kept');
  const bad = JSON.stringify({ version: 9, settings: { ipWhitelist: [{ ip: '203.0.113.10' }], posters: [], adminEmails: ['nope'], allowedMailDomains: ['not a domain'] } });
  const b = await handleAdmin(req('PUT', '/api/admin/v1/settings', { body: bad, idem: randomUUID(), ts: t++ }), 'settings', deps);
  assert.deepEqual((await b.json()).error.details.errors.map((e) => e.path), ['adminEmails[0]', 'allowedMailDomains[0]']);
});

test('A.14 staticTexts: noticeRules merged per key, returned after PUT, unknown keys 422', async () => {
  const { deps, getDoc } = setup();
  getDoc().staticTexts = { onCall: 'x', captains: {}, openingMessage: { nl: 'Hoi {naam}', en: 'Hi {naam}' }, language: 'nl' };
  const put = async (settings, version) => handleAdmin(req('PUT', '/api/admin/v1/settings', { body: JSON.stringify({ version, settings }), idem: randomUUID() }), 'settings', deps);
  const base = { ipWhitelist: [{ ip: '203.0.113.10', label: 'Beurs' }], posters: [] };
  const rules = { version: 3, text: 'Regel 1: kort.\nRegel 2: geen klantgegevens.' };
  const r = await put({ ...base, staticTexts: { noticeRules: rules } }, 7);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.deepEqual(j.settings.staticTexts.noticeRules, rules, 'PUT returns what was stored');
  assert.deepEqual(getDoc().staticTexts.openingMessage, { nl: 'Hoi {naam}', en: 'Hi {naam}' }, 'other keys are kept');
  assert.equal(getDoc().staticTexts.language, 'nl');
  const r2 = await put(base, 8);
  assert.deepEqual((await r2.json()).settings.staticTexts.noticeRules, rules, 'omitted staticTexts keeps everything');
  const bad = await put({ ...base, staticTexts: { noticeRules: { version: 0, text: '' }, foo: 1 } }, 9);
  assert.equal(bad.status, 422);
  const paths = (await bad.json()).error.details.errors.map((e) => e.path);
  assert.deepEqual(paths.sort(), ['staticTexts.foo', 'staticTexts.noticeRules.text', 'staticTexts.noticeRules.version']);
  const long = await put({ ...base, staticTexts: { noticeRules: { version: 4, text: 'x'.repeat(4001) } } }, 9);
  assert.equal(long.status, 422);
  const empty = setup();
  const g = await handleAdmin(req('GET', '/api/admin/v1/settings'), 'settings', empty.deps);
  assert.deepEqual((await g.json()).settings.staticTexts, empty.getDoc().staticTexts || {});
});
