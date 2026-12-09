import test from 'node:test';
import assert from 'node:assert/strict';
import { splitGames, hostsFor, buildModel } from '../lib/view.js';
import { renderPage, renderMain } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';
import { greetingFor } from '../lib/time.js';
import { loadModel } from '../lib/load.js';

const D = '2026-12-12';
const g = (room, s, e, extra = {}) => ({ id: `${room}${s}`, room, start: `${D}T${s}:00`, end: `${D}T${e}:00`, firstName: 'Testa', phone: '+31 6 00000001', players: 4, language: 'nl', note: null, unpaid: false, toPay: null, orderUrl: 'https://quinbook.com/seller/bookings/order/1', slotUrl: null, ...extra });

test('current, next, later: blocks move up when a game starts', () => {
  const rows = [g('vault', '10:00', '11:00'), g('vault', '12:00', '13:00'), g('vault', '14:00', '15:00'), g('vault', '16:00', '17:00')];
  let s = splitGames(rows, `${D}T09:00:00`);
  assert.equal(s.current, null); assert.equal(s.next.start.slice(11, 16), '10:00'); assert.equal(s.later.length, 3);
  s = splitGames(rows, `${D}T12:30:00`);
  assert.equal(s.current.start.slice(11, 16), '12:00'); assert.equal(s.next.start.slice(11, 16), '14:00'); assert.equal(s.later.length, 1);
  s = splitGames(rows, `${D}T17:30:00`);
  assert.equal(s.current, null); assert.equal(s.next, null);
});

test('hosts now and next per room; greeting by hour', () => {
  const shifts = [
    { room: 'vault', firstName: 'Anna', date: D, start: `${D}T09:00:00`, end: `${D}T15:00:00` },
    { room: 'vault', firstName: 'Bram', date: D, start: `${D}T15:00:00`, end: `${D}T23:59:00` },
    { room: 'architect', firstName: 'Cas', date: D, start: `${D}T09:00:00`, end: `${D}T15:00:00` },
  ];
  const h = hostsFor(shifts, 'vault', `${D}T10:00:00`);
  assert.equal(h.now.firstName, 'Anna'); assert.equal(h.next.firstName, 'Bram');
  assert.deepEqual([5, 6, 11, 12, 17, 18, 23].map(greetingFor), ['Goedenacht', 'Goedemorgen', 'Goedemorgen', 'Goedemiddag', 'Goedemiddag', 'Goedenavond', 'Goedenavond']);
  const m = buildModel({ view: resolveView({ desk: 'vault-architect' }), now: `${D}T10:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 10, bookings: [], tomorrow: [], shifts, notices: [], settings: null });
  assert.equal(m.greeting.text, 'Goedemorgen'); assert.deepEqual(m.greeting.names, ['Anna', 'Cas']);
});

test('render: escapes customer text, shows note, unpaid amount, links; desk shows two columns', () => {
  const rows = [g('vault', '12:00', '13:00', { firstName: '<img src=x>', note: 'Spelers toegevoegd\nlet op', unpaid: true, toPay: 10 }), g('architect', '12:15', '13:15', { language: 'en' })];
  const m = buildModel({ view: resolveView({ desk: 'vault-architect' }), now: `${D}T11:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 11, bookings: rows, tomorrow: [], shifts: [], notices: [{ text: 'Vault: deur <klemt>', priority: 'normal', rooms: ['vault'] }], settings: { staticTexts: { onCall: 'Bel Gunnar', captains: { vault: 'Sanne' } } } });
  const page = renderPage(m, 'desk=vault-architect');
  assert.ok(!page.includes('<img src=x>')); assert.ok(page.includes('&lt;img src=x&gt;'));
  assert.ok(page.includes('Spelers toegevoegd<br>let op'));
  assert.ok(page.includes('Nog te betalen: € 10,00'));
  assert.ok(page.includes('href="https://quinbook.com/seller/bookings/order/1"'));
  assert.ok(page.includes('deur &lt;klemt&gt;'));
  assert.ok(page.includes('cols-2')); assert.ok(page.includes('Bel Gunnar')); assert.ok(page.includes('Captain: Sanne'));
});

test('Quinbook down: page still renders roster with links to Quinbook, never blank', async () => {
  const view = resolveView({ room: 'alchemist' });
  const m = await loadModel(view, {
    date: new Date('2026-12-12T11:00:00Z'),
    deps: {
      quinbook: { bookingsForDate: async () => { throw new Error('HTTP 503'); } },
      l1nda: { shiftsFor: async () => [{ room: 'alchemist', firstName: 'Dirk', date: D, start: `${D}T09:00:00`, end: `${D}T18:00:00` }] },
      notices: async () => [], settings: async () => ({ settings: {}, staticTexts: {} }),
    },
  });
  const html = renderMain(m);
  assert.ok(html.includes('Boekingen konden niet worden opgehaald'));
  assert.ok(html.includes('https://quinbook.com/seller/bookings/12-12-2026'));
  assert.ok(html.includes('Dirk'));
});
