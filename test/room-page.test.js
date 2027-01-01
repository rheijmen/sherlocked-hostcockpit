// Room page iteration 2026-12-09: phones in notes, "now" selection, reset, free slots, calendar link, colours.
// Fake bookings and numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitGames, resetFor, buildModel } from '../lib/view.js';
import { renderMain, linkPhones, NOTE_PHONE } from '../lib/render.js';
import { toRows, toFreeSlots } from '../lib/quinbook.js';
import { resolveView, ROOMS } from '../lib/rooms.js';

const D = '2026-12-12';
const g = (room, s, e, extra = {}) => ({ id: `${room}${s}`, room, start: `${D}T${s}:00`, end: `${D}T${e}:00`, firstName: 'Testa', phone: '+31 6 00000001', players: 4, language: 'en', note: null, unpaid: false, toPay: null, orderUrl: 'https://quinbook.com/seller/bookings/order/1', slotUrl: null, ...extra });
const model = (rows, now, extra = {}) => buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T${now}:00`, today: D, tomorrowDate: '2026-12-13', hour: 12, bookings: rows, tomorrow: [], shifts: [], notices: [], settings: null, ...extra });

test('phone numbers in notes become phone buttons, in every format seen', () => {
  const nums = ['+31 6 40 73 31 18', '0031510314803', '0031639007996', '+31 6 24864579', '+962796942069', '06-12345678'];
  for (const n of nums) {
    const html = linkPhones(`Bel ${n} bij vertraging`, g('vault', '12:00', '13:20'));
    assert.match(html, /class="phone"/, n);
    assert.ok(html.includes(`>${n}</button>`), `label keeps the original text: ${n}`);
  }
  assert.match(linkPhones('Bel 0031639007996', g('vault', '12:00', '13:20')), /data-phone="\+31 6 39007996"/);
  assert.match(linkPhones('Bel 0612345678', g('vault', '12:00', '13:20')), /data-phone="\+31 6 12345678"/);
});

test('times, dates, prices and order numbers stay text', () => {
  for (const txt of ['om 18:30 komt de groep', 'geboekt 09-12-2026 14:03 via booking.sherlocked.nl', 'op 12-12-2026 18:30',
    'order 99999999.99999999', 'order 1234567', 'betaald € 120,00', '2026-12-09T19:30:00', '5 spelers om 20:00']) {
    assert.equal(txt.match(NOTE_PHONE), null, txt);
  }
  assert.match(linkPhones('<b>06-12345678</b>', g('vault', '12:00', '13:20')), /&lt;b&gt;<button/, 'text around a number is escaped');
});

test('a game is "now" until start + game length, even after the Quinbook slot has ended', () => {
  // Vault: 80 minutes. Quinbook slot 18:00-19:00. At 19:10 the game is still running.
  const order = { iOrder: 1, serviceAt: `${D}T18:00:00`, customer: { firstName: 'Testa' }, orderItems: [] };
  const detail = { items: [{ iEvent: ROOMS.vault.quinbookEventId, slotStart: `${D}T18:00:00`, slotEnd: `${D}T19:00:00`, quantity: 4, iEventSlot: 9 }] };
  const rows = [...toRows(order, detail, D), g('vault', '20:00', '21:20')];
  const s = splitGames(rows, `${D}T19:10:00`);
  assert.equal(s.current?.start, `${D}T18:00:00`); assert.equal(s.next.start, `${D}T20:00:00`);
  const html = renderMain(model(rows, '19:10'));
  assert.ok(html.indexOf('data-bar-end="2026-12-12T19:20:00"') < html.indexOf('>20:00<'), 'current game is the first card');
});

test('reset: planned after the current game, then the only countdown; length from the real gap', () => {
  const rows = [g('vault', '18:00', '19:20'), g('vault', '20:00', '21:20'), g('vault', '22:00', '23:20')];
  assert.deepEqual(resetFor(splitGames(rows, `${D}T18:30:00`), `${D}T18:30:00`), { turbo: false, from: `${D}T19:20:00`, start: `${D}T19:20:00`, end: `${D}T20:00:00`, minutes: 40, active: false, after: true, resetter: null });
  assert.deepEqual(resetFor(splitGames(rows, `${D}T19:37:00`), `${D}T19:37:00`), { turbo: false, from: `${D}T19:20:00`, start: `${D}T19:20:00`, end: `${D}T20:00:00`, minutes: 40, active: true, after: false, resetter: null });
  assert.equal(resetFor(splitGames(rows, `${D}T10:00:00`), `${D}T10:00:00`), null, 'no reset before the first game');
  const during = renderMain(model(rows, '18:30'));
  assert.equal((during.match(/class="game reset-row/g) || []).length, 1, 'only the nearest reset');
  assert.match(during, /<div class="tbar track"><i><\/i><\/div><div class="tleft" data-reset-label>40 min planned<\/div>/, 'before the start: faint track, nothing counting');
  assert.ok(during.indexOf('reset-row') > during.indexOf('data-bar-end="2026-12-12T19:20:00"'), 'after the current game');
  const after = renderMain(model(rows, '19:37'));
  assert.match(after, /class="game reset-row active" data-reset-start="2026-12-12T19:20:00" data-reset-end="2026-12-12T20:00:00" data-reset-len="40"><div class="tbar"><i><\/i><\/div><div class="tleft" data-reset-label><\/div>/);
  assert.match(after, /<div class="g-time">19:20<\/div><div class="g-end">until 20:00<\/div>/);
  assert.ok(after.indexOf('reset-row') < after.indexOf('>20:00<'), 'countdown above the next game');
  assert.equal((after.match(/data-bar-refresh/g) || []).length, 0, 'the next game has no second countdown bar');
  assert.doesNotMatch(after, /starts 20:00/, 'the big start time already says it');
  // a different gap gives a different length: no fixed 30 or 40 anywhere
  const archReset = resetFor(splitGames([g('architect', '18:00', '19:00'), g('architect', '19:25', '20:25')], `${D}T19:10:00`), `${D}T19:10:00`);
  assert.equal(archReset.minutes, 25);
  const overlap = renderMain(model([g('vault', '18:00', '19:20'), g('vault', '19:00', '20:20')], '18:30'));
  assert.match(overlap, /20 min overlap/);
});

test('reset shows the rostered resetter; an overlap stays a warning', () => {
  const shifts = [{ room: 'reset', firstName: 'Ahmed', employeeId: 9, date: D, start: `${D}T12:30:00`, end: `${D}T22:00:00` }];
  const normal = renderMain(model([g('vault', '18:00', '19:20'), g('vault', '20:00', '21:20')], '19:37', { shifts }));
  assert.match(normal, /<div class="g-name">Turbo reset<span class="reset-who"> · Resetter: Ahmed<\/span><\/div>/, "12 Dec is a Saturday, a Turbo day for the Vault");
  const noResetter = renderMain(model([g('vault', '18:00', '19:20'), g('vault', '20:00', '21:20')], '19:37'));
  assert.doesNotMatch(noResetter, /Resetter:/);
  // An overlap is a warning on any day, also with a resetter on a Turbo day
  const overlapRows = [g('vault', '18:00', '19:20'), g('vault', '19:15', '20:35')];
  assert.match(renderMain(model(overlapRows, '18:40', { shifts })), /5 min overlap/);
  assert.doesNotMatch(renderMain(model(overlapRows, '18:40', { shifts })), /Turbo reset/);
  // Brain Fog has no reset layer: its reset never names the resetter
  const bf = resetFor(splitGames([g('brain-fog', '18:00', '19:15'), g('brain-fog', '19:20', '20:35')], `${D}T19:17:00`), `${D}T19:17:00`);
  assert.equal(bf.resetter, null);
  assert.equal(model([g('brain-fog', '18:00', '19:15')], '18:30', { shifts }).rooms.find((x) => x.id === 'brain-fog').resetter, null);
});

test('turbo profile comes from the OS venue push once it exists', async () => {
  const { isTurbo } = await import('../lib/rooms.js');
  assert.equal(isTurbo('vault', '2026-12-12', null), true, 'default: Saturday turbo');
  const venue = { shiftProfiles: [{ id: 'standard', starts: ['10:00'] }, { id: 'turbo', starts: ['10:00'] }], roster: { 12770: { days: ['standard', 'standard', 'standard', 'standard', 'standard', 'standard', 'standard'] } } };
  assert.equal(isTurbo('vault', '2026-12-12', venue), false, 'OS says standard on Saturday: no turbo');
  const m = model([g('vault', '18:00', '19:20')], '18:30', { settings: { settings: { venue } } });
  assert.equal(m.rooms.find((x) => x.id === 'vault').turbo, false);
});

test('free slots: read from the slots calendar, shown quietly, link to Quinbook; booked times dropped', () => {
  const json = { slots: [
    { type: 'mask', start: `${D} 16:00:00`, end: `${D} 17:00:00`, iEventSlot: 41 },
    { type: 'booking', start: `${D} 18:00:00`, end: `${D} 19:00:00`, iEventSlot: 42, customer: { firstName: 'Testa' } },
    { type: 'block', start: `${D} 20:00:00`, end: `${D} 21:00:00` },
    { type: 'mask', start: `${D} 22:00:00`, end: `${D} 23:00:00` }] };
  const free = toFreeSlots(json, 'vault', D);
  assert.deepEqual(free.map((f) => f.start), [`${D}T16:00:00`, `${D}T22:00:00`]);
  assert.equal(free[0].url, 'https://quinbook.com/seller/bookings/12-12-2026?slot=41');
  assert.equal(free[1].url, 'https://quinbook.com/seller/bookings/12-12-2026', 'no slot id: the day calendar');
  assert.equal(JSON.stringify(free).includes('Testa'), false, 'no customer data from booked slots');
  const html = renderMain(model([g('vault', '18:00', '19:20')], '15:00', { free: [...free, { room: 'vault', start: `${D}T18:00:00`, url: 'x', free: true }] }));
  assert.equal((html.match(/class="game free"/g) || []).length, 2);
  assert.match(html, /Available/);
  assert.match(renderMain({ ...model([], '15:00', { free }), lang: 'nl' }), /Vrij/);
});

test('calendar link for today; room colours per Rik; main card uses the room colour', () => {
  const html = renderMain(model([g('vault', '18:00', '19:20')], '15:00'));
  assert.match(html, /href="https:\/\/quinbook.com\/seller\/bookings\/12-12-2026"[^>]*>Open today&#39;s calendar in Quinbook|href="https:\/\/quinbook.com\/seller\/bookings\/12-12-2026"[^>]*>Open today/);
  assert.deepEqual(Object.fromEntries(Object.entries(ROOMS).map(([k, v]) => [k, v.accent])),
    { vault: '#3fa35f', architect: '#e8c21a', alchemist: '#ab78e6', 'brain-fog': '#4a90e2' });
  assert.match(html, /data-room="architect"[^>]*style="--accent:#e8c21a"/);
});

test('game cards carry no relative countdown (the big time says it); tomorrow cards in their own box', () => {
  const rows = [g('vault', '18:00', '19:20'), g('vault', '20:00', '21:20')];
  const html = renderMain(model(rows, '17:00', { tomorrow: [g('vault', '11:00', '12:20')] }));
  assert.doesNotMatch(html, /data-rel-start/);
  assert.match(html, /class="tleft side" data-bar-label/, 'side cards keep their "in 0 h 30" label');
  assert.match(html, /data-tm-box="vault" hidden><div class="game small dim tomorrow">/, 'tomorrow cards sit in the tomorrow box');
});

test('game length is a setting (OS, later Ms Adler) with the current defaults', async () => {
  const { gameMinutesFor } = await import('../lib/rooms.js');
  assert.deepEqual(['alchemist', 'vault', 'architect', 'brain-fog'].map((r) => gameMinutesFor(r, null)), [90, 80, 60, 75]);
  const doc = { settings: { gameMinutes: { vault: 70 } } };
  assert.equal(gameMinutesFor('vault', doc), 70);
  assert.equal(gameMinutesFor('architect', doc), 60, 'rooms not in the setting keep the default');
  const m = model([g('vault', '18:00', '19:20')], '18:30', { settings: doc });
  const html = renderMain(m);
  assert.match(html, /data-bar-end="2026-12-12T19:10:00" data-bar-len="70"/);
  const { validateSettings } = await import('../lib/admin.js');
  assert.deepEqual(validateSettings({ ipWhitelist: [], posters: [], gameMinutes: { vault: 70 } }).value.gameMinutes, { vault: 70 });
  assert.ok(validateSettings({ ipWhitelist: [], posters: [], gameMinutes: { vault: 5 } }).errors.some((e) => e.path === 'gameMinutes.vault'));
  assert.ok(validateSettings({ ipWhitelist: [], posters: [], gameMinutes: { kelder: 60 } }).errors.some((e) => e.path === 'gameMinutes.kelder'));
});

test('free slot filter uses the real slot fields: mask, no order, nothing booked', () => {
  const free = toFreeSlots({ slots: [
    { id: 7, type: 'mask', start: `${D} 22:00:00`, end: `${D} 23:00:00`, iOrder: null, bookCount: 0 },
    { id: 8, type: 'mask', start: `${D} 23:00:00`, end: `${D} 23:59:00`, iOrder: 123, bookCount: 1 },
    { id: 9, type: 'mask', start: `${D} 21:00:00`, deletedAt: `${D} 10:00:00` }] }, 'vault', D);
  assert.deepEqual(free.map((f) => f.url), ['https://quinbook.com/seller/bookings/12-12-2026?slot=7']);
});

test('remaining-time strings: "0 h 57 left (60)" and "in 0 h 54"', async () => {
  const { t } = await import('../lib/i18n.js');
  assert.equal(t('timeLeft', { h: 0, mm: '57', len: 60 }), '0 h 57 left (60)');
  assert.equal(t('relIn', { h: 0, mm: '54' }), 'in 0 h 54');
  assert.equal(t('timeLeft', { h: 1, mm: '12', len: 80 }, 'nl'), 'nog 1 u 12 (80)');
  assert.match(renderMain(model([g('architect', '18:00', '19:00')], '18:30')), /class="tleft side" data-bar-label/);
});

test('OS logo leads to the room chooser; back button sits in the home room side card; no shared desk', async () => {
  const html = renderMain(model([g('vault', '18:00', '19:20')], '15:00'));
  assert.match(html, /<a class="logo" href="\/\?kies"[^>]*><img src="\/brand\/sherlocked-os-logo.png"/);
  assert.match(html, /data-card="vault"[\s\S]*?class="btn-quiet back-card"/);
  assert.equal((html.match(/back-card/g) || []).length, 1, 'only in the home room card');
  assert.equal(resolveView({ desk: 'vault-architect' }), null);
});

test('settings null clears to the cockpit default (contract A.12 venue, A.13 gameMinutes)', async () => {
  const { validateSettings } = await import('../lib/admin.js');
  const { isTurbo } = await import('../lib/rooms.js');
  const v = validateSettings({ ipWhitelist: [], posters: [], venue: null, gameMinutes: null }).value;
  assert.equal(v.venue, null); assert.equal(v.gameMinutes, null);
  assert.equal('venue' in validateSettings({ ipWhitelist: [], posters: [] }).value, false, 'omitted keeps the current value');
  assert.equal(isTurbo('vault', '2026-12-12', null), true, 'null venue uses the default roster (Saturday turbo)');
});

test('phone: other rooms and hosts behind the menu button; side-card time sits in the title row', () => {
  const html = renderMain(model([g('vault', '18:00', '19:20'), g('architect', '18:00', '19:00')], '18:30'));
  assert.match(html, /<button type="button" class="menu-btn mobile-only" data-menu/);
  assert.match(html, /<aside class="side">[\s\S]*class="panel card hosts-deck mobile-only"/, 'hosts deck lives in the menu panel');
  assert.match(html, /<div class="rc-head"><h3>The Architect<\/h3><span class="tleft side" data-bar-label><\/span><\/div>/);
});

test('OS venue push (production shape, 2026-12-10): index 0 = Monday, turbo lands on Saturday and Sunday', async () => {
  const { isTurbo } = await import('../lib/rooms.js');
  const ST = ['standard', 'standard', 'standard', 'standard', 'standard', 'turbo', 'turbo'];
  const venue = {
    shiftProfiles: [{ id: 'standard', starts: ['10:00', '18:00'] }, { id: 'turbo', starts: ['09:00', '16:30'] }, { id: 'single', starts: ['10:00'] }],
    roster: { 12770: { name: 'The Vault', days: ST }, 12943: { name: 'The Architect', days: ST }, 14287: { name: 'The Alchemist', days: ST }, 21097: { name: "Sherlock's Brain Fog", days: Array(7).fill('single') } },
  };
  assert.equal(isTurbo('vault', '2026-12-11', venue), false, 'Friday');
  assert.equal(isTurbo('vault', '2026-12-12', venue), true, 'Saturday');
  assert.equal(isTurbo('architect', '2026-12-13', venue), true, 'Sunday');
  assert.equal(isTurbo('vault', '2026-12-14', venue), false, 'Monday');
  assert.equal(isTurbo('brain-fog', '2026-12-12', venue), false, 'Brain Fog single');
});

test('Turbo reset (Rik, 2026-12-10): the normal row with the real gap, Vault and Architect only, with a resetter', () => {
  const shifts = [{ room: 'reset', firstName: 'Ahmed', employeeId: 9, date: D, start: `${D}T12:30:00`, end: `${D}T22:00:00` }];
  // Vault Turbo day (Saturday): 18:00 game of 80 min, next slot 19:30, at 19:25 -> reset 19:20-19:30, 5 min left
  const vault = renderMain(model([g('vault', '18:00', '19:20'), g('vault', '19:30', '20:50')], '19:25', { shifts }));
  assert.match(vault, /class="game reset-row active is-turbo" data-reset-start="2026-12-12T19:20:00" data-reset-end="2026-12-12T19:30:00" data-reset-len="10"/);
  assert.match(vault, /<div class="g-time">19:20<\/div><div class="g-end">until 19:30<\/div>/);
  assert.match(vault, /<div class="g-name">Turbo reset<span class="reset-who"> · Resetter: Ahmed<\/span><\/div>/);
  assert.doesNotMatch(vault, /next game/);
  // Architect Turbo day: 18:00 game of 60 min, next 19:30 -> 30 min reset
  const arch = buildModel({ view: resolveView({ room: 'architect' }), now: `${D}T18:30:00`, today: D, tomorrowDate: '2026-12-13', hour: 18, bookings: [g('architect', '18:00', '19:00'), g('architect', '19:30', '20:30')], tomorrow: [], shifts, notices: [], settings: null });
  const ar = arch.rooms.find((r) => r.id === 'architect').reset;
  assert.equal(ar.turbo, true); assert.equal(ar.minutes, 30); assert.equal(ar.start, `${D}T19:00:00`); assert.equal(ar.end, `${D}T19:30:00`);
  // The Alchemist on a Saturday with the venue saying turbo: no badge, plain reset
  const ST = ['standard', 'standard', 'standard', 'standard', 'standard', 'turbo', 'turbo'];
  const venue = { shiftProfiles: [{ id: 'standard', starts: ['10:00'] }, { id: 'turbo', starts: ['09:00'] }], roster: { 14287: { days: ST }, 12770: { days: ST } } };
  const alch = buildModel({ view: resolveView({ room: 'alchemist' }), now: `${D}T19:35:00`, today: D, tomorrowDate: '2026-12-13', hour: 19, bookings: [g('alchemist', '18:00', '19:30'), g('alchemist', '20:00', '21:30')], tomorrow: [], shifts, notices: [], settings: { settings: { venue } } });
  const al = alch.rooms.find((r) => r.id === 'alchemist');
  assert.equal(al.turbo, false); assert.equal(al.reset.turbo, false); assert.equal(al.reset.resetter, null);
  assert.doesNotMatch(renderMain(alch), /<section[^>]*data-room="alchemist"[^>]*>[\s\S]{0,200}<span class="turbo">/);
  // A Turbo day without a resetter: plain "Reset"
  const plain = renderMain(model([g('vault', '18:00', '19:20'), g('vault', '19:30', '20:50')], '19:25'));
  assert.match(plain, /<div class="g-name">Reset<\/div>/);
});

test('not a Turbo day (OS venue: standard): plain "Reset" with the resetter name', () => {
  const shifts = [{ room: 'reset', firstName: 'Ahmed', employeeId: 9, date: D, start: `${D}T12:30:00`, end: `${D}T22:00:00` }];
  const venue = { shiftProfiles: [{ id: 'standard', starts: ['10:00'] }], roster: { 12770: { days: Array(7).fill('standard') } } };
  const html = renderMain(model([g('vault', '18:00', '19:20'), g('vault', '20:00', '21:20')], '19:37', { shifts, settings: { settings: { venue } } }));
  assert.match(html, /<div class="g-name">Reset<span class="reset-who"> · Resetter: Ahmed<\/span><\/div>/);
});

test('tooltips: phone chip says contact, only Quinbook links say Open in Quinbook', async () => {
  const { buildModel } = await import('../lib/view.js');
  const { renderMain } = await import('../lib/render.js');
  const { resolveView } = await import('../lib/rooms.js');
  const D = '2026-12-12';
  const row = { id: 'v1', room: 'vault', start: `${D}T18:00:00`, end: `${D}T19:20:00`, firstName: 'Testa', phone: '+31 6 00000001', players: 5, language: 'en', note: 'Line one\nCall +31 6 00000002 if late\nLine three\nLine four', orderUrl: 'https://quinbook.com/seller/bookings/order/1' };
  const html = (lang) => renderMain(buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T17:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 17, bookings: [row], tomorrow: [], shifts: [], notices: [], settings: null, lang, free: [{ room: 'vault', start: `${D}T21:00:00`, url: 'https://quinbook.com/seller/bookings/x' }] }));
  const en = html('en');
  for (const b of en.match(/<button type="button" class="phone"[^>]*>/g)) assert.match(b, /title="Contact this person"/);
  for (const el of en.match(/<[^>]*title="Open in Quinbook"[^>]*>/g)) assert.match(el, /data-href="https:\/\/quinbook\.com\//, 'every Open in Quinbook element links to Quinbook');
  assert.match(html('nl'), /class="phone" title="Neem contact op met deze persoon"/);
});

test('wide desktop layout: rooms rail and hotline rail, host line under the room name, calendar on the title line', async () => {
  const { renderPage } = await import('../lib/render.js');
  const { buildModel } = await import('../lib/view.js');
  const { resolveView } = await import('../lib/rooms.js');
  const D = '2026-12-12';
  const page = renderPage(buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T18:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 18, bookings: [], tomorrow: [], notices: [], settings: null, missed: [], hotline: '+31200000000',
    shifts: [{ room: 'vault', firstName: 'Hosta', employeeId: 1, date: D, start: `${D}T17:00:00`, end: `${D}T22:00:00` }] }), 'room=vault');
  assert.match(page, /<div class="rail"><aside class="side">[\s\S]*?<\/aside>\s*<aside class="side2"><div class="panel card missed"/, 'other rooms, then the hotline in its own column');
  assert.match(page, /<h2>The Vault[^]*?<\/h2><a [^>]*head-cal[^>]*>[^<]*<\/a><div class="head-right"><div class="hostline">[\s\S]{0,80}Hosta/, 'host line in the card head');
  assert.doesNotMatch(page.match(/<header[\s\S]*?<\/header>/)[0], /hostline/, 'not in the page header');
  assert.match(page, /<h2>The Vault[^]*?<\/h2><a class="btn-quiet cal-link head-cal"/);
  assert.match(page, /@media \(min-width:1400px\)\{\s*\.layout\{grid-template-columns:minmax\(0,2fr\) minmax\(0,1fr\) minmax\(0,1fr\)/);
});

test('header above the notices bar, main below it; the refresh html still carries both (Rik, 2027-01-01)', async () => {
  const { renderPage, renderMain } = await import('../lib/render.js');
  const { buildModel } = await import('../lib/view.js');
  const { resolveView } = await import('../lib/rooms.js');
  const { festiveFor } = await import('../lib/festive.js');
  const D = '2027-01-01';
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T18:00:00`, today: D, tomorrowDate: '2027-01-02', hour: 18, bookings: [], tomorrow: [], shifts: [], settings: null, notices: [{ id: 'n', text: 'Demo notice', priority: 'normal', rooms: [] }] });
  m.festive = festiveFor(new Date(`${D}T17:00:00Z`));
  const page = renderPage(m, 'room=vault');
  const at = ['<header class="top">', 'class="greet"', 'class="fest-msg"', '</header>', '<div id="notices">', '<main id="main"', 'class="layout"'].map((s) => page.indexOf(s));
  assert.ok(at.every((x, i) => x > (i ? at[i - 1] : -1)), at.join());
  assert.equal(page.split('<header class="top">').length, 2, 'one header');
  const html = renderMain(m);
  assert.ok(html.startsWith('<header class="top">') && html.includes('class="layout"'), 'older open pages keep their header');
});
