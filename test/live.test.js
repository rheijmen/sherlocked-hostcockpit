// Live desk calls (backlog B2): ringing state in KV, /api/live payload, and the page wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryKv } from '../lib/kv.js';
import { ingestVoysEvent } from '../lib/missed-calls.js';
import { listRinging, liveView, RING_TTL_SEC } from '../lib/live.js';
import { buildModel } from '../lib/view.js';
import { resolveView } from '../lib/rooms.js';
import { renderPage } from '../lib/render.js';

const DESK = '+31200000000';
const CALLER = '+31600000001';
const ev = (id, status, extra = {}) => ({ call_id: id, timestamp: '2026-12-12T12:41:25+00:00', status, direction: 'inbound',
  caller: { number: CALLER }, destination: { number: DESK }, ...extra });
const run = async (kv, ...es) => { for (const e of es) await ingestVoysEvent(e, { kv, desks: [DESK] }); };

test('ringing shows until answered', async () => {
  const kv = createMemoryKv();
  await run(kv, ev('a', 'created'));
  assert.equal((await listRinging({ kv })).length, 0, 'created alone is not ringing');
  await run(kv, ev('a', 'ringing'), ev('a', 'ringing'));
  const r = await listRinging({ kv });
  assert.equal(r.length, 1, 'two ringing events for one call give one entry');
  assert.equal(r[0].number, CALLER);
  await run(kv, ev('a', 'in-progress'));
  assert.equal((await listRinging({ kv })).length, 0, 'answered stops ringing');
});

test('ringing stops when the call ends unanswered, and other numbers never ring', async () => {
  const kv = createMemoryKv();
  await run(kv, ev('b', 'ringing'), ev('c', 'ringing', { destination: { number: '+31209999999' } }));
  assert.equal((await listRinging({ kv })).length, 1, 'only the desk number rings');
  await run(kv, ev('b', 'ended', { reason: 'completed' }));
  assert.equal((await listRinging({ kv })).length, 0);
});

test('a lost ended event cannot leave the page ringing (TTL)', async () => {
  let t = Date.parse('2026-12-12T12:41:25Z');
  const kv = createMemoryKv({ now: () => t });
  await run(kv, ev('d', 'ringing'));
  assert.equal((await listRinging({ kv })).length, 1);
  t += (RING_TTL_SEC + 1) * 1000;
  assert.equal((await listRinging({ kv })).length, 0, 'expired after the TTL');
});

test('withheld caller rings without a number; two calls ring in order', async () => {
  const kv = createMemoryKv();
  await run(kv, ev('e', 'ringing', { caller: { number: 'anonymous' } }), ev('f', 'ringing', { timestamp: '2026-12-12T12:42:00+00:00' }));
  const r = await listRinging({ kv });
  assert.equal(r.length, 2);
  assert.equal(r[0].number, null);
});

test('live payload: display number, first name only from cached rows', () => {
  const ringing = [{ number: CALLER, startedAt: '2026-12-12T12:41:25+00:00' }, { number: null, startedAt: '2026-12-12T12:42:00+00:00' }];
  const plain = liveView(ringing, null);
  assert.equal(plain[0].firstName, null, 'no cache: no name, no lookup');
  assert.match(plain[0].number, /6/);
  assert.equal(plain[1].number, null);
  const named = liveView(ringing, [{ phone: '0600000001', firstName: 'Anna', lastName: 'X' }]);
  assert.equal(named[0].firstName, 'Anna');
  assert.equal(named[0].lastName, undefined, 'first name only');
});

test('page: ringing slot only on the hotline card; polling pauses when hidden', () => {
  const base = { view: resolveView({ room: 'vault' }), now: '2026-12-12T14:00:00', today: '2026-12-12', tomorrowDate: '2026-12-13', hour: 14, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null };
  const off = renderPage(buildModel(base), 'room=vault');
  assert.doesNotMatch(off, /id="mc-live"/, 'no hotline card, no live slot');
  const on = renderPage(buildModel({ ...base, missed: [], hotline: DESK }), 'room=vault');
  assert.match(on, /id="live-call"[^>]*hidden/, 'incoming-call line in the notices bar, hidden until a call rings');
  assert.match(on, /\.live-call\{[^}]*background:var\(--gold\)/, 'same colour as the notices bar: no glow, no recolour');
  assert.match(on, /id="mc-live"[^>]*hidden/);
  assert.match(on, /fetch\('\/api\/live\?room='/);
  assert.match(on, /visibilitychange/);
  assert.match(on, /prefers-reduced-motion:reduce\)\{\.missed\.ringing/);
});

test('demo ringing: fake call, no polling; page flag decides', () => {
  const base = { view: resolveView({ room: 'vault' }), now: '2026-12-12T14:00:00', today: '2026-12-12', tomorrowDate: '2026-12-13', hour: 14, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null, missed: [], hotline: DESK };
  const demo = renderPage(buildModel(base), 'room=vault', { demoRinging: true });
  assert.match(demo, /const DEMO=true/);
  assert.match(demo, /firstName:'Demo'/);
  assert.match(renderPage(buildModel(base), 'room=vault'), /const DEMO=false/);
});

test('demo flag is refused in production', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../api/page.js', import.meta.url), 'utf8');
  assert.match(src, /q\.get\('demo'\) === 'ringing' && process\.env\.VERCEL_ENV !== 'production'/);
});

import { phoneTargets, phoneRooms } from '../lib/live.js';
test('a call lights up only in the room whose phone rings', async () => {
  const kv = createMemoryKv();
  const tgt = (acc, name) => ({ destination: { number: DESK, targets: [{ account_number: acc, name, number: '+31600000555' }] } });
  await run(kv, ev('v', 'ringing', tgt('201', 'Vault toestel')), ev('a', 'ringing', tgt('202', 'Architect')));
  const r = await listRinging({ kv });
  assert.deepEqual(r.find((x) => x.number === CALLER && x.targets.includes('201')).targets, ['201', 'Vault toestel'], 'no phone numbers kept');
  const map = phoneRooms({ HOST_DESK_PHONES: 'vault=201,architect=architect' });
  assert.equal(liveView(r, null, { room: 'vault', map }).length, 1);
  assert.equal(liveView(r, null, { room: 'architect', map }).length, 1);
  assert.equal(liveView(r, null, { room: 'alchemist', map }).length, 0, 'other rooms stay quiet');
  assert.equal(liveView(r, null, { room: 'alchemist' }).length, 2, 'no map yet: every room shows it');
});
test('phoneTargets reads target or targets, never numbers', () => {
  assert.deepEqual(phoneTargets({ target: { account_number: 12, name: 'Brain Fog', number: '+31611111111' } }), ['12', 'Brain Fog']);
  assert.deepEqual(phoneTargets({ target: null }), []);
});

test('splash order, tab icon and per-room title', async () => {
  const { SPLASH_ORDER, GET } = await import('../api/page.js');
  assert.deepEqual(SPLASH_ORDER, ['architect', 'vault', 'alchemist', 'brain-fog']);
  const html = await (await GET(new Request('https://x.test/'))).text();
  const order = [...html.matchAll(/data-room="([\w-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, SPLASH_ORDER);
  assert.match(html, /rel="icon" href="\/favicon.ico"/);
  const fs = await import('node:fs');
  for (const f of ['favicon.ico', 'favicon-16.png', 'favicon-32.png', 'apple-touch-icon.png']) assert.ok(fs.existsSync(new URL(`../public/${f}`, import.meta.url)), f);
  const base = { view: resolveView({ room: 'vault' }), now: '2026-12-12T14:00:00', today: '2026-12-12', tomorrowDate: '2026-12-13', hour: 14, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null };
  const page = renderPage(buildModel(base), 'room=vault');
  assert.match(page, /<title>The Vault · Host cockpit<\/title>/);
  assert.match(page, /rel="apple-touch-icon"/);
});

test('demo voicemail: preview-only data, snippet opens the person modal, full text in Call history', async () => {
  const { demoVoicemail, demoAllowed, DEMO_NUMBER } = await import('../lib/demo.js');
  assert.equal(demoAllowed({ VERCEL_ENV: 'production' }), false);
  assert.equal(demoAllowed({ VERCEL_ENV: 'preview' }), true);
  const vm = demoVoicemail(new Date('2026-12-12T14:00:00Z'));
  assert.equal(vm.number, DEMO_NUMBER);
  const base = { view: resolveView({ room: 'vault' }), now: '2026-12-12T15:00:00', today: '2026-12-12', tomorrowDate: '2026-12-13', hour: 15, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null, missed: [vm], hotline: DESK };
  const page = renderPage(buildModel(base), 'room=vault', { demoVoicemail: true });
  assert.match(page, /class="mc-row pg-item voicemail" data-row-open role="button" tabindex="0" title="[^"]+" data-vm="Hi, this is Demo\.[^"]*" data-vm-head="[0-9:]+ · Voicemail">/, 'whole row opens the voicemail');
  assert.match(page, /<div class="mc-vm">“Hi, this is Demo\./, 'preview has no click handler of its own');
  const row = page.slice(page.indexOf('data-row-open'), page.indexOf('</div></div></div>', page.indexOf('data-row-open')));
  assert.equal((row.match(/ title="/g) || []).length, 1, 'one tooltip per row');
  assert.match(page, /closest\('\.mc-row\[data-row-open\]'\)/);
  assert.match(page, /setTab\(d\.vm\?.hist.:/, "voicemail snippet opens on Call history");
  assert.match(page, /hotlineNames\(\)\{if\(true\)return;/, 'demo row is not replaced by the lazy names call');
  const { renderPerson } = await import('../lib/render.js');
  const { loadPerson } = await import('../lib/person.js');
  const qb = { bookingsForDate: async () => ({ rows: [] }), bookingsForPhone: async () => [] };
  const p = await loadPerson(DEMO_NUMBER, { history: async () => [vm], quinbook: qb, scope: 'wide', date: new Date('2026-12-12T14:00:00Z') });
  const { history } = renderPerson(p, 'en');
  assert.match(history, /class="mc-vm pc-vm">Hi, this is Demo\./);
  assert.match(history, /<br>Could you let the host know\?/);
});

test('one phone for two rooms (Rik, 2026-12-14): 202 = Vault and Architect, 203 = Alchemist', () => {
  const map = phoneRooms({ HOST_DESK_PHONES: 'vault=202,architect=202,alchemist=203' });
  const r202 = [{ number: CALLER, startedAt: 'x', targets: ['202'] }];
  assert.equal(liveView(r202, null, { room: 'vault', map }).length, 1);
  assert.equal(liveView(r202, null, { room: 'architect', map }).length, 1);
  assert.equal(liveView(r202, null, { room: 'alchemist', map }).length, 0);
  assert.equal(liveView(r202, null, { room: 'brain-fog', map }).length, 0);
  const both = [{ number: CALLER, startedAt: 'x', targets: ['202', '203'] }];
  assert.equal(liveView(both, null, { room: 'alchemist', map }).length, 1, 'after ~20 s 203 rings too');
});
