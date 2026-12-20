import test from 'node:test';
import assert from 'node:assert/strict';
import { splitGames, hostsFor, buildModel } from '../lib/view.js';
import { renderPage, renderMain } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';
import { greetingKey, t } from '../lib/i18n.js';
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
  assert.deepEqual([5, 6, 11, 12, 17, 18, 23].map((h) => t(greetingKey(h), {}, 'nl')), ['Goedenacht', 'Goedemorgen', 'Goedemorgen', 'Goedemiddag', 'Goedemiddag', 'Goedenavond', 'Goedenavond']);
  assert.equal(t(greetingKey(9)), 'Good morning', 'English is the default');
  const m = buildModel({ view: { kind: 'desk', id: 'test', title: 'Test', rooms: ['vault', 'architect'], accent: '#000' }, now: `${D}T10:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 10, bookings: [], tomorrow: [], shifts, notices: [], settings: null });
  assert.equal(m.greeting.key, 'goodMorning'); assert.deepEqual(m.greeting.names, ['Anna', 'Cas']);
});

test('render: own room as main card, other rooms as cards; escaping, note, unpaid, links', () => {
  const rows = [g('vault', '12:00', '13:00', { firstName: '<img src=x>', note: 'Spelers toegevoegd\nlet op', unpaid: true, toPay: 10 }), g('architect', '12:15', '13:15', { language: 'en' })];
  const shifts = [{ room: 'vault', firstName: 'Anna', employeeId: 11, date: D, start: `${D}T09:00:00`, end: `${D}T15:00:00` },
    { room: 'architect', firstName: 'Cas', employeeId: 12, date: D, start: `${D}T09:00:00`, end: `${D}T15:00:00` }];
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T11:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 11, bookings: rows, tomorrow: [], shifts,
    notices: [{ text: 'Vault: deur <klemt>', priority: 'normal', rooms: ['vault'] }], settings: { staticTexts: { onCall: 'Bel Gunnar', captains: { vault: 'Sanne' } } }, lang: 'nl' });
  assert.deepEqual(m.rooms.map((r) => r.id), ['vault', 'architect', 'alchemist', 'brain-fog']);
  const page = renderPage(m, 'room=vault');
  assert.ok(!page.includes('<img src=x>')); assert.ok(page.includes('&lt;img src=x&gt;'));
  assert.ok(page.includes('Spelers toegevoegd<br>let op'));
  assert.ok(page.includes('Nog afrekenen bij binnenkomst: € 10,00'));
  assert.ok(page.includes('<a class="btn-quiet g-qb" href="https://quinbook.com/seller/bookings/order/1" target="_blank" rel="noopener">Open in Quinbook</a>'), "Quinbook button on the card");
  assert.doesNotMatch(page, /class="game [^"]*" role="link"/, "booking card is not one big link");
  assert.match(page, /class="g-time g-open" role="button"/); assert.match(page, /class="g-name g-open" role="button"/);
  assert.ok(/class="phone" title="[^"]*" data-person="\+31600000001"[^>]* data-phone="\+31 6 00000001"/.test(page), 'phone number is its own button');
  assert.ok(page.includes('data-tpl-nl="Hoi {naam}!'), 'opening message templates reach the page');
  assert.ok(page.includes('deur &lt;klemt&gt;'));
  assert.ok(page.includes('room-full is-main is-home" data-room="vault"'), 'vault is the main card');
  assert.ok(page.includes('room-card is-main" data-card="vault"'), 'vault card hidden while main');
  assert.equal((page.match(/data-card="/g) || []).length, 4);
  assert.ok(!/data-msg-employee|data-link-employee|id="msg"|id="lnk"/.test(page), 'host messaging removed: names are plain text');
  assert.ok(page.includes('Bel Gunnar')); assert.ok(!page.includes('Captain:'), 'no captain in the host line (Rik, 2026-12-18)');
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
  const html = renderMain({ ...m, lang: 'nl' });
  assert.ok(renderMain(m).includes('Could not load bookings'), 'English by default');
  assert.ok(html.includes('Boekingen konden niet worden opgehaald'));
  assert.ok(html.includes('https://quinbook.com/seller/bookings/12-12-2026'));
  assert.ok(html.includes('Dirk'));
});

test('language: English default, Dutch on request, same structure', () => {
  const base = { view: resolveView({ room: 'vault' }), now: `${D}T11:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 11, bookings: [g('vault', '12:00', '13:00', { unpaid: true, toPay: 5 })], tomorrow: [], shifts: [], notices: [], settings: null };
  const en = renderPage(buildModel(base), 'room=vault');
  const nl = renderPage(buildModel({ ...base, lang: 'nl' }), 'room=vault');
  assert.ok(en.includes('<html lang="en">') && en.includes('Good morning') && en.includes('To pay on arrival') && en.includes('4 players'));
  assert.ok(nl.includes('<html lang="nl">') && nl.includes('Goedemorgen') && nl.includes('Nog afrekenen bij binnenkomst') && nl.includes('4 spelers'));
});

test('turbo day: label, turbo host and resetter on Vault and Architect only; game length sets the end', async () => {
  const S = '2026-12-12'; // a Saturday
  const shifts = [
    { room: 'vault', firstName: 'Anna', employeeId: 1, date: S, start: `${S}T08:15:00`, end: `${S}T16:45:00` },
    { room: 'alchemist', firstName: 'Bo', employeeId: 2, date: S, start: `${S}T09:15:00`, end: `${S}T18:00:00` },
    { room: 'reset', firstName: 'Rita', employeeId: 3, date: S, start: `${S}T12:30:00`, end: `${S}T22:00:00` },
  ];
  const base = { now: `${S}T13:00:00`, today: S, tomorrowDate: '2026-12-13', hour: 13, bookings: [], tomorrow: [], shifts, notices: [], settings: null, lang: 'nl' };
  const vault = renderPage(buildModel({ ...base, view: resolveView({ room: 'vault' }) }), 'room=vault');
  assert.ok(vault.includes('<span class="turbo">Turbo</span>'));
  assert.ok(vault.includes('Turbo-host nu:') && vault.includes('Resetter:') && vault.includes('Rita'));
  const alch = buildModel({ ...base, view: resolveView({ room: 'alchemist' }) }).rooms.find((r) => r.id === 'alchemist');
  assert.equal(alch.turbo, false, 'the Alchemist is never Turbo (Rik, 2026-12-10)'); assert.equal(alch.resetter, null, 'no resetter on the Alchemist');
  const weekday = buildModel({ ...base, today: '2026-12-10', now: '2026-12-10T13:00:00', view: resolveView({ room: 'vault' }) }).rooms[0];
  assert.equal(weekday.turbo, false);
  // OS-pushed roster wins over the default
  const venue = { shiftProfiles: [{ id: 'standard', name: 'S', starts: ['10:00'] }], roster: { 12770: { days: Array(7).fill('standard') } } };
  assert.equal(buildModel({ ...base, settings: { settings: { venue } }, view: resolveView({ room: 'vault' }) }).rooms[0].turbo, false);
  const { toRows } = await import('../lib/quinbook.js');
  const [row] = toRows({ iOrder: 1, customer: {} }, { items: [{ iEvent: 12770, quantity: 4, slotStart: `${S}T18:00:00`, slotEnd: `${S}T19:00:00`, iEventSlot: 9 }] }, S);
  assert.equal(row.end, `${S}T19:20:00`, 'Vault game is 80 minutes');
});

test('shift change-over: both hosts during the overlap, the staying host is "the" host; midnight end', () => {
  const sh = [
    { room: 'vault', firstName: 'Aaron', date: D, start: `${D}T09:15:00`, end: `${D}T18:00:00` },
    { room: 'vault', firstName: 'Alessandra', date: D, start: `${D}T17:30:00`, end: '2026-12-13T00:00:00' },
    { room: 'architect', firstName: 'Dalia', date: D, start: `${D}T09:15:00`, end: `${D}T18:00:00` },
    { room: 'architect', firstName: 'Guido', date: D, start: `${D}T17:30:00`, end: '2026-12-13T00:00:00' },
  ];
  const before = hostsFor(sh, 'vault', `${D}T17:00:00`);
  assert.deepEqual(before.current.map((s) => s.firstName), ['Aaron']); assert.equal(before.next.firstName, 'Alessandra');
  const during = hostsFor(sh, 'vault', `${D}T17:40:00`);
  assert.deepEqual(during.current.map((s) => s.firstName), ['Aaron', 'Alessandra']);
  assert.equal(during.now.firstName, 'Alessandra', 'the staying host'); assert.equal(during.next, null);
  const after = hostsFor(sh, 'vault', `${D}T18:00:00`);
  assert.deepEqual(after.current.map((s) => s.firstName), ['Alessandra']);
  assert.equal(hostsFor(sh, 'vault', `${D}T23:59:00`).now.firstName, 'Alessandra');
  assert.equal(hostsFor(sh, 'vault', '2026-12-13T00:00:00').now, null, 'shift ending at midnight is over at 00:00');
  const m = buildModel({ view: resolveView({ room: 'architect' }), now: `${D}T17:40:00`, today: D, tomorrowDate: '2026-12-13', hour: 17, bookings: [], tomorrow: [], shifts: sh, notices: [], settings: null });
  assert.deepEqual(m.greeting.names, ['Dalia', 'Guido']);
  const html = renderMain(m);
  assert.match(html, /[Hh]ost now: <span class="host-leaving">Dalia<\/span> <span class="dim">until 18:00<\/span><span class="host-sep"> \| <\/span><span class="host-plain">Guido<\/span> <span class="dim">until 00:00<\/span>/);
  assert.match(html, /Host: <span class="host-plain">Aaron, Alessandra<\/span>/, 'side card lists both');
});

test('host line: "Next:" for the coming host, no captain', () => {
  const D = '2026-12-14';
  const sh = [{ room: 'vault', firstName: 'Aaron', date: D, start: `${D}T09:15:00`, end: `${D}T18:00:00` }, { room: 'vault', firstName: 'Alessandra', date: D, start: `${D}T17:30:00`, end: '2026-12-15T00:00:00' }];
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T12:00:00`, today: D, tomorrowDate: '2026-12-15', hour: 12, bookings: [], tomorrow: [], shifts: sh, notices: [], settings: { staticTexts: { captains: { vault: 'Sanne' } } } });
  const html = renderMain(m);
  assert.match(html, /· Next: <span class="host-plain">Alessandra<\/span>/);
  assert.doesNotMatch(html, /Later:|Captain:/);
});
