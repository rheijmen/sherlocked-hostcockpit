// Uncovered games (decision 42, Rik 2026-12-20): a booked game whose start no shift of that room holds.
// Fake names and numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, uncoveredStarts } from '../lib/view.js';
import { renderMain, uncoveredText } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';
import { logRoster } from '../lib/load.js';
import { demoDeps, POLLED_DEMOS } from '../lib/demo.js';

const D = '2026-12-21', T = '2026-12-22';
const sh = (room, date, s, e, name = 'Hosty') => ({ room, firstName: name, date, start: `${date}T${s}:00`, end: e.includes('T') ? e : `${date}T${e}:00` });
const bk = (room, date, s, e, name = 'Guesty') => ({ room, start: `${date}T${s}:00`, end: `${date}T${e}:00`, firstName: name, phone: '+31 6 00000001', players: 4, language: 'en', note: null, orderUrl: '#' });
const model = (o) => buildModel({ view: resolveView({ room: 'architect' }), now: `${D}T09:00:00`, today: D, tomorrowDate: T, hour: 9, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null, ...o });
const room = (m, id) => m.rooms.find((r) => r.id === id);

test('rule: start held by a shift of that room (start <= b < end); reset layer and other rooms do not count', () => {
  const shifts = [sh('architect', D, '10:00', '14:00'), sh('reset', D, '08:00', '23:00'), sh('vault', D, '08:00', '23:00')];
  const b = [bk('architect', D, '09:00', '10:00'), bk('architect', D, '10:00', '11:00'), bk('architect', D, '13:30', '14:30'), bk('architect', D, '14:00', '15:00')];
  assert.deepEqual(uncoveredStarts(b, shifts, 'architect').map((s) => s.slice(11, 16)), ['09:00', '14:00'], 'end of shift is exclusive, start inclusive');
});

test('today: running or still to come only; tomorrow: all; Beurs rooms only', () => {
  const m = model({
    now: `${D}T12:30:00`,
    bookings: [bk('architect', D, '10:00', '11:00'), bk('architect', D, '12:00', '13:00'), bk('architect', D, '15:00', '16:00'), bk('brain-fog', D, '15:00', '16:00')],
    tomorrow: [bk('architect', T, '10:00', '11:00'), bk('architect', T, '18:00', '19:00')],
    shifts: [sh('architect', T, '09:30', '17:00')],
  });
  const a = room(m, 'architect');
  assert.deepEqual(a.uncovered.today.map((s) => s.slice(11, 16)), ['12:00', '15:00'], 'finished 10:00 game left out, running 12:00 in');
  assert.deepEqual(a.uncovered.tomorrow.map((s) => s.slice(11, 16)), ['18:00']);
  assert.equal(room(m, 'brain-fog').uncovered, null, 'Brain Fog never warns');
});

test('no warning when the roster or that day\'s bookings could not be read', () => {
  const b = [bk('vault', D, '15:00', '16:00')], tm = [bk('vault', T, '15:00', '16:00')];
  assert.equal(room(model({ bookings: b, tomorrow: tm, shifts: null, errors: { l1nda: true } }), 'vault').uncovered, null);
  const q = room(model({ bookings: b, tomorrow: tm, errors: { quinbook: true } }), 'vault').uncovered;
  assert.deepEqual(q.today, []); assert.equal(q.tomorrow.length, 1);
  const qt = room(model({ bookings: b, tomorrow: tm, errors: { quinbookTomorrow: true } }), 'vault').uncovered;
  assert.equal(qt.today.length, 1); assert.deepEqual(qt.tomorrow, []);
});

test('text: one, up to three, then count with first and last; start times only', () => {
  const s = (...h) => h.map((x) => `${D}T${x}:00`);
  assert.equal(uncoveredText(s('10:00')), 'No host in the roster for the 10:00 game.');
  assert.equal(uncoveredText(s('10:00', '11:45')), 'No host in the roster for the 10:00 and 11:45 games.');
  assert.equal(uncoveredText(s('10:00', '11:45', '13:30')), 'No host in the roster for the 10:00, 11:45 and 13:30 games.');
  assert.equal(uncoveredText(s('10:00', '11:45', '13:30', '19:30')), 'No host in the roster for 4 games between 10:00 and 19:30.');
  assert.equal(uncoveredText([]), '');
});

test('page: today line in the room, tomorrow line in the Tomorrow row, side mark; no guest or staff names', () => {
  const m = model({
    bookings: [bk('architect', D, '14:00', '15:00', 'Zoravia'), bk('vault', D, '16:00', '17:00', 'Quillon')],
    tomorrow: [bk('architect', T, '11:00', '12:00', 'Bertrix')],
    shifts: [sh('vault', D, '08:00', '12:00', 'Hostname')],
  });
  const html = renderMain(m);
  const arch = html.slice(html.indexOf('data-room="architect"'), html.indexOf('</section>', html.indexOf('data-room="architect"')));
  assert.match(arch, /<div class="today-box"><div class="nohost" data-nohost><span class="nh-main">No host in the roster for the 14:00 game\.<\/span>/);
  assert.match(arch, /tm-toggle[^>]*>[^<]*<\/button><div class="nohost tm-nohost" data-nohost><span class="nh-main">No host in the roster for the 11:00 game\./);
  assert.match(arch, /<a class="nh-link" href="https:\/\/sherlocked\.l1nda\.nl\/" target="_blank" rel="noopener">Check L1nda<\/a>: a shift with a warning triangle/);
  assert.match(arch, /Nobody rostered now|No host/i, 'host line still says nobody is rostered');
  assert.match(html, /data-card="vault"[\s\S]*?<span class="nh-side">Roster gap 16:00<\/span>/);
  for (const line of html.match(/<div class="nohost[^"]*"[^>]*>.*?<\/div>/g)) assert.doesNotMatch(line, /Zoravia|Quillon|Bertrix|Hostname|\+31/);
});

test('Dutch text', async () => {
  const { withLang } = await import('../lib/i18n.js');
  assert.equal(withLang('nl', () => uncoveredText([`${D}T10:00:00`, `${D}T11:45:00`])), 'Geen host in het rooster voor de games van 10:00 en 11:45.');
});

test('log: uncovered per room and day, counts only, no names', () => {
  const m = model({ bookings: [bk('vault', D, '16:00', '17:00')], tomorrow: [bk('vault', T, '10:00', '11:00'), bk('vault', T, '12:00', '13:00')] });
  const out = []; const orig = console.log; console.log = (s) => out.push(s);
  try { logRoster([], m, D); } finally { console.log = orig; }
  assert.ok(out.includes(JSON.stringify({ integration: 'l1nda', step: 'uncovered', room: 'vault', day: 'today', slots: 1 })));
  assert.ok(out.includes(JSON.stringify({ integration: 'l1nda', step: 'uncovered', room: 'vault', day: 'tomorrow', slots: 2 })));
  assert.ok(!out.some((s) => /Guesty|Hosty/.test(s)));
});

test('?demo=nohost is a polled preview demo', async () => {
  assert.deepEqual(await demoDeps('nohost'), { nohostDemo: true });
  assert.ok(POLLED_DEMOS.includes('nohost'));
});
