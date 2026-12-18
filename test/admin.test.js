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

test('A.14 staticTexts: captains replaced as a whole, null name 422, onCall null clears', async () => {
  const { deps, getDoc } = setup();
  getDoc().staticTexts = { onCall: 'Rik 06', captains: { vault: 'Anna', architect: 'Bo' } };
  const base = { ipWhitelist: [{ ip: '203.0.113.10', label: 'Beurs' }], posters: [] };
  const put = async (staticTexts, version) => handleAdmin(req('PUT', '/api/admin/v1/settings', { body: JSON.stringify({ version, settings: { ...base, staticTexts } }), idem: randomUUID() }), 'settings', deps);
  assert.equal((await put({ captains: { vault: 'Anna' } }, 7)).status, 200);
  assert.deepEqual(getDoc().staticTexts.captains, { vault: 'Anna' }, 'room left out is cleared');
  assert.equal(getDoc().staticTexts.onCall, 'Rik 06', 'onCall untouched');
  const nul = await put({ captains: { vault: null } }, 8);
  assert.equal(nul.status, 422);
  assert.deepEqual((await nul.json()).error.details.errors.map((e) => e.path), ['staticTexts.captains']);
  assert.equal((await put({ captains: { lobby: 'X' } }, 8)).status, 422, 'unknown room id');
  assert.equal((await put({ onCall: null, captains: {} }, 8)).status, 200);
  assert.equal(getDoc().staticTexts.onCall, null);
  assert.deepEqual(getDoc().staticTexts.captains, {});
  assert.equal((await put({ onCall: 'x'.repeat(501) }, 9)).status, 422);
});

test('admin: every non-2xx logs one line; an Edge Config write failure is a 503 with Retry-After', async () => {
  const { deps } = setup();
  const lines = [];
  const orig = console.error;
  console.error = (l) => lines.push(l);
  try {
    deps.writeSettings = async () => { throw Object.assign(new Error('Edge Config write HTTP 429'), { code: 'edge_config_write', status: 429 }); };
    const body = JSON.stringify({ version: 7, settings: { ipWhitelist: [{ ip: '203.0.113.10', label: 'Beurs' }], posters: [] } });
    const r = await handleAdmin(req('PUT', '/api/admin/v1/settings', { body, idem: randomUUID() }), 'settings', deps);
    assert.equal(r.status, 503); assert.equal(r.headers.get('retry-after'), '5');
    assert.equal(await code(r), 'settings_write_failed');
    const bad = await handleAdmin(req('GET', '/api/admin/v1/settings', { secret: 'e'.repeat(64) }), 'settings', deps);
    assert.equal(bad.status, 401);
  } finally { console.error = orig; }
  const logged = lines.map((l) => JSON.parse(l));
  assert.deepEqual(logged.map((l) => [l.integration, l.path, l.status]), [['admin', '/api/admin/v1/settings', 503], ['admin', '/api/admin/v1/settings', 401]]);
  assert.match(logged[0].reason, /^settings_write_failed: Settings could not be saved \(Edge Config 429\)/);
  assert.ok(logged.every((l) => l.reason.length <= 100 && !JSON.stringify(l).includes(SECRET)));
});

test('settings write: one retry on 429/5xx, none on other 4xx; a fresh read prefers the version just written', async () => {
  const { writeSettingsDoc, readSettings, clearSettingsCache } = await import('../lib/settings.js');
  const env = { EDGE_CONFIG_ID: 'ecfg_test', VERCEL_API_TOKEN: 'fake-token' };
  const kv = createMemoryKv();
  let calls = 0;
  const flaky = async () => { calls++; return calls === 1 ? new Response('', { status: 429 }) : new Response('{}', { status: 200 }); };
  await writeSettingsDoc({ version: 9, settings: { ipWhitelist: [], posters: [] } }, { env, kv, fetchImpl: flaky, waitMs: 1 });
  assert.equal(calls, 2);
  calls = 0;
  const always500 = async () => { calls++; return new Response('', { status: 500 }); };
  await assert.rejects(writeSettingsDoc({ version: 10 }, { env, kv, fetchImpl: always500, waitMs: 1 }), (e) => e.code === 'edge_config_write' && e.status === 500);
  assert.equal(calls, 2);
  calls = 0;
  const bad = async () => { calls++; return new Response('', { status: 400 }); };
  await assert.rejects(writeSettingsDoc({ version: 10 }, { env, kv, fetchImpl: bad, waitMs: 1 }));
  assert.equal(calls, 1);
  // Edge Config still serves version 8 right after version 9 was written: the fresh read returns 9
  clearSettingsCache();
  const stale = async () => new Response(JSON.stringify({ version: 8, settings: { ipWhitelist: [], posters: [] } }), { status: 200 });
  const doc = await readSettings({ env: { EDGE_CONFIG: 'https://edge-config.vercel.com/ecfg_test?token=fake' }, fetchImpl: stale, maxAgeMs: 0, kv });
  assert.equal(doc.version, 9);
});

test('game messages (A.15): GET built-in, PUT with version check, validation, fallback when the stored copy is broken', async () => {
  const { DEFAULT_ROOMS, readGameMessages, clearGameMessagesCache } = await import('../lib/game-messages.js');
  const kv = createMemoryKv({ now: () => NOW });
  let stored = null;
  const writes = [];
  const readGM = async () => stored || { version: 0, updatedAt: null, updatedBy: null, gameMessages: { rooms: DEFAULT_ROOMS }, source: 'builtin' };
  const deps = { env, kv, now: NOW, readGameMessages: readGM, writeEdgeItem: async (key, value) => { writes.push({ key, value }); stored = value; } };
  const g = await handleAdmin(req('GET', '/api/admin/v1/game-messages'), 'game-messages', deps);
  const gb = await g.json();
  assert.equal(gb.source, 'builtin'); assert.equal(gb.version, 0);
  assert.equal(gb.gameMessages.rooms.vault.length, 4);
  assert.deepEqual(gb.placeholders, ['start_time', 'meet_time', 'team_codename']);
  const room = [{ id: 'invite', label: 'Invite', text: 'Be there at {start_time}.', whenText: '', timing: { type: 'before_start', minutes: 45 }, requires: [] }];
  const body = JSON.stringify({ version: 0, gameMessages: { rooms: { vault: room } } });
  const ok = await handleAdmin(req('PUT', '/api/admin/v1/game-messages', { body, idem: randomUUID(), ts: Math.floor(NOW / 1000) - 1 }), 'game-messages', deps);
  assert.equal(ok.status, 200);
  const ob = await ok.json();
  assert.equal(ob.version, 1); assert.equal(ob.source, 'stored'); assert.equal(writes[0].key, 'game_messages');
  assert.deepEqual(ob.gameMessages.rooms['brain-fog'], [], 'rooms left out are stored empty');
  const stale = await handleAdmin(req('PUT', '/api/admin/v1/game-messages', { body, idem: randomUUID(), ts: Math.floor(NOW / 1000) - 2 }), 'game-messages', deps);
  assert.equal(stale.status, 409);
  const bad = JSON.stringify({ version: 1, gameMessages: { rooms: { vault: [...Array(7)].map((_, i) => ({ ...room[0], id: `m${i}` })), brainfog: [] } } });
  const r = await handleAdmin(req('PUT', '/api/admin/v1/game-messages', { body: bad, idem: randomUUID(), ts: Math.floor(NOW / 1000) - 3 }), 'game-messages', deps);
  assert.equal(r.status, 422);
  const errs = (await r.json()).error.details.errors.map((e) => e.path);
  assert.ok(errs.includes('rooms.brainfog'), 'unknown room key');
  assert.ok(errs.includes('rooms.vault'), 'more than 6 messages');
  // Reading the stored copy: a broken document falls back to the built-in texts.
  clearGameMessagesCache();
  const broken = await readGameMessages({ env: { EDGE_CONFIG: 'https://edge-config.vercel.com/ecfg_x?token=t' }, kv, fetchImpl: async () => new Response(JSON.stringify({ version: 5, gameMessages: { rooms: { vault: [{ id: 'x' }] } } })) });
  assert.equal(broken.source, 'builtin');
  clearGameMessagesCache();
  const good = await readGameMessages({ env: { EDGE_CONFIG: 'https://edge-config.vercel.com/ecfg_x?token=t' }, kv, fetchImpl: async () => new Response(JSON.stringify(ob)) });
  assert.equal(good.source, 'stored'); assert.equal(good.gameMessages.rooms.vault[0].timing.minutes, 45);
  clearGameMessagesCache();
});

test('game messages validation: lengths, timing, requires, placeholders', async () => {
  const { validateGameMessages } = await import('../lib/game-messages.js');
  const one = (m) => validateGameMessages({ rooms: { vault: [{ id: 'a', label: 'A', text: 'x', timing: { type: 'manual' }, ...m }] } });
  assert.equal(one({}).errors.length, 0);
  assert.equal(one({ text: 'Hi {team_name} at {start_time}' }).errors.length, 0, 'unknown placeholder is not an error');
  assert.ok(one({ text: 'x'.repeat(1201) }).errors.length);
  assert.ok(one({ label: 'x'.repeat(21) }).errors.length);
  assert.ok(one({ timing: { type: 'before_start' } }).errors.length, 'minutes required');
  assert.ok(one({ timing: { type: 'soon' } }).errors.length);
  assert.ok(one({ requires: ['start_time'] }).errors.length);
  assert.equal(one({ timing: { type: 'after_start', minutes: 3, turboMinutes: 0 } }).value.rooms.vault[0].timing.turboMinutes, 0);
});

test('notices from OS carry a detail; PATCH may change or remove it (A.16)', async () => {
  const { deps } = setup();
  const body = JSON.stringify({ text: 'Alchemist: new hint card', detail: { body: 'Card 4 replaced.', url: 'https://example.com/x' } });
  const r = await handleAdmin(req('POST', '/api/admin/v1/notices', { body, idem: randomUUID() }), 'notices', deps);
  assert.equal(r.status, 201);
  const n = (await r.json()).notice;
  assert.equal(n.detail.url, 'https://example.com/x');
  const pb = JSON.stringify({ detail: null });
  const p = await handleAdmin(req('PATCH', `/api/admin/v1/notices/${n.id}`, { body: pb, idem: randomUUID(), ts: Math.floor(NOW / 1000) - 1 }), 'notice', deps);
  assert.equal(p.status, 200);
  assert.equal((await p.json()).notice.detail, null);
  const bad = JSON.stringify({ text: 'x', detail: { body: 'y', url: 'http://plain.example' } });
  const b = await handleAdmin(req('POST', '/api/admin/v1/notices', { body: bad, idem: randomUUID(), ts: Math.floor(NOW / 1000) - 2 }), 'notices', deps);
  assert.equal(b.status, 422);
});

test('game messages: a refused Edge Config write returns a clear 503 and keeps the previous copy', async () => {
  const { DEFAULT_ROOMS } = await import('../lib/game-messages.js');
  const kv = createMemoryKv({ now: () => NOW });
  const stored = { version: 4, updatedAt: null, updatedBy: null, gameMessages: { rooms: DEFAULT_ROOMS }, source: 'stored' };
  const deps = { env, kv, now: NOW, readGameMessages: async () => stored,
    writeEdgeItem: async () => { throw Object.assign(new Error('Edge Config write HTTP 400'), { code: 'edge_config_write', status: 400 }); } };
  const body = JSON.stringify({ version: 4, gameMessages: { rooms: { vault: [{ id: 'a', label: 'A', text: 'x', timing: { type: 'manual' } }] } } });
  const r = await handleAdmin(req('PUT', '/api/admin/v1/game-messages', { body, idem: randomUUID() }), 'game-messages', deps);
  assert.equal(r.status, 503);
  const e = (await r.json()).error;
  assert.equal(e.code, 'settings_write_failed');
  assert.match(e.message, /Nothing changed; the previous texts stay live\. The store may be full/);
  assert.equal(stored.version, 4, 'previous copy untouched');
  assert.equal(await kv.get('game_messages:latest'), null, 'nothing remembered as latest');
});

test('dynamic route: Vercel-injected ?id=<segment> is not part of the signed path; anything else still is', async () => {
  const { signedPath } = await import('../lib/admin.js');
  const u = (s) => new URL(BASE + s);
  assert.equal(signedPath(u('/api/admin/v1/notices/ntc_ABC?id=ntc_ABC')), '/api/admin/v1/notices/ntc_ABC');
  assert.equal(signedPath(u('/api/admin/v1/notices/ntc_ABC?x=1&id=ntc_ABC')), '/api/admin/v1/notices/ntc_ABC?x=1');
  assert.equal(signedPath(u('/api/admin/v1/notices/ntc_ABC?id=ntc_OTHER')), '/api/admin/v1/notices/ntc_ABC?id=ntc_OTHER');
  assert.equal(signedPath(u('/api/admin/v1/notices?status=all')), '/api/admin/v1/notices?status=all');

  const { deps } = setup();
  const n = await createNotice({ text: 'Delete me', rooms: [], priority: 'normal' }, { kv: deps.kv, nowMs: NOW, actor: 'rik@example.com' }).catch(() => null);
  const id = n?.id || n?.notice?.id;
  assert.ok(id, 'notice created');
  const signedReq = (method, clientPath, servedUrl, { body = '', ts, extraSign } = {}) => {
    const headers = { 'x-cockpit-timestamp': String(ts), 'x-cockpit-actor': 'rik@example.com', 'idempotency-key': randomUUID(),
      'x-cockpit-signature': signRequest(SECRET, { timestamp: String(ts), method, path: extraSign || clientPath, actor: 'rik@example.com', body }) };
    if (body) headers['content-type'] = 'application/json';
    return new Request(BASE + servedUrl, { method, headers, body: body || undefined });
  };
  const path = `/api/admin/v1/notices/${id}`;
  const orig = console.error; console.error = () => {};
  try {
    const p = await handleAdmin(signedReq('PATCH', path, `${path}?id=${id}`, { body: JSON.stringify({ text: 'Edited' }), ts: Math.floor(NOW / 1000) - 10 }), 'notice', deps);
    assert.notEqual(p.status, 401, 'PATCH with injected ?id= verifies');
    const bad = await handleAdmin(signedReq('DELETE', path, `${path}?id=ntc_OTHER`, { ts: Math.floor(NOW / 1000) - 11 }), 'notice', deps);
    assert.equal(bad.status, 401, 'a different ?id= value is still signed and fails');
    const extra = await handleAdmin(signedReq('DELETE', path, `${path}?id=${id}&x=1`, { ts: Math.floor(NOW / 1000) - 12 }), 'notice', deps);
    assert.equal(extra.status, 401, 'an extra parameter the client did not sign fails');
    const d = await handleAdmin(signedReq('DELETE', path, `${path}?id=${id}`, { ts: Math.floor(NOW / 1000) - 13 }), 'notice', deps);
    assert.notEqual(d.status, 401, 'DELETE with injected ?id= verifies');
  } finally { console.error = orig; }
});

test('signedPath: a malformed escape is not the injected id and ends in a normal 401', async () => {
  const { signedPath } = await import('../lib/admin.js');
  assert.equal(signedPath(new URL(BASE + '/api/admin/v1/notices/ntc_ABC?id=%E0%A4%A')), '/api/admin/v1/notices/ntc_ABC?id=%E0%A4%A');
  assert.equal(signedPath(new URL(BASE + '/api/admin/v1/notices/%E0%A4%A?id=x')), '/api/admin/v1/notices/%E0%A4%A?id=x');
  const { deps } = setup();
  const path = '/api/admin/v1/notices/ntc_ABC';
  const ts = Math.floor(NOW / 1000) - 20;
  const headers = { 'x-cockpit-timestamp': String(ts), 'x-cockpit-actor': 'rik@example.com', 'idempotency-key': randomUUID(),
    'x-cockpit-signature': signRequest(SECRET, { timestamp: String(ts), method: 'DELETE', path, actor: 'rik@example.com', body: '' }) };
  const orig = console.error; const ol = console.log; console.error = () => {}; console.log = () => {};
  try {
    const r = await handleAdmin(new Request(BASE + path + '?id=%E0%A4%A', { method: 'DELETE', headers }), 'notice', deps);
    assert.equal(r.status, 401); assert.equal((await r.json()).error.code, 'unauthorized');
  } finally { console.error = orig; console.log = ol; }
});
