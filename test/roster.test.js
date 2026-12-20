// Roster fixes (2026-12-20): shifts past midnight, 2-minute cache, diagnostics without names. Fake names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel, hostsFor } from '../lib/view.js';
import { renderMain } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';
import { createL1nda } from '../lib/l1nda.js';
import { loadModel, logRoster } from '../lib/load.js';

const Y = '2026-12-19', D = '2026-12-20', T = '2026-12-21';
const sh = (room, date, s, e, name) => ({ room, firstName: name, date, start: s, end: e });

test('after midnight: yesterday 17:30-02:00 is the current host at 00:30; yesterday\'s finished shifts never show', () => {
  const shifts = [
    sh('vault', Y, `${Y}T09:15:00`, `${Y}T18:00:00`, 'Early'),
    sh('vault', Y, `${Y}T17:30:00`, `${D}T02:00:00`, 'Night'),
    sh('vault', D, `${D}T09:15:00`, `${D}T18:00:00`, 'Morning'),
    sh('reset', Y, `${Y}T22:00:00`, `${D}T01:00:00`, 'Resetter'),
  ];
  const h = hostsFor(shifts, 'vault', `${D}T00:30:00`);
  assert.equal(h.now.firstName, 'Night');
  assert.deepEqual(h.current.map((s) => s.firstName), ['Night'], 'finished shift of yesterday is not current');
  assert.equal(h.next.firstName, 'Morning');
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T00:30:00`, today: D, tomorrowDate: T, hour: 0, bookings: [], tomorrow: [], shifts, notices: [], settings: null });
  assert.deepEqual(m.greeting.names, ['Night']);
  assert.equal(m.rooms[0].resetter.firstName, 'Resetter', 'a reset shift running past midnight still counts');
  assert.equal(m.rooms[0].lastShiftEnd, `${D}T18:00:00`, "today's last shift end only looks at today's shifts");
  const vaultSection = renderMain(m).match(/<section class="panel room-full[^"]*" data-room="vault"[\s\S]*?<\/section>/)[0];
  assert.match(vaultSection, /<span class="host-plain">Night<\/span>/); assert.doesNotMatch(vaultSection, /Nobody rostered now/);
  assert.equal(hostsFor(shifts, 'vault', `${D}T02:00:00`).now, null, 'ends at 02:00');
});

test('page load asks L1nda from yesterday to tomorrow', async () => {
  const asked = [];
  const l1 = { shiftsFor: async (rooms, from, to) => { asked.push([from, to]); return []; } };
  const qb = { bookingsForDate: async () => ({ rows: [] }), freeSlotsForDate: async () => [] };
  const orig = console.log; console.log = () => {};
  try { await loadModel(resolveView({ room: 'vault' }), { date: new Date('2026-12-19T23:30:00Z'), deps: { quinbook: qb, l1nda: l1, notices: async () => [], settings: async () => ({}), gameMessages: async () => null } }); } finally { console.log = orig; }
  assert.deepEqual(asked, [[Y, T]]);
});

test('L1nda cache: 2 minutes; fresh flag only on a real fetch; logs counts and no-host without names', async () => {
  let calls = 0, t = 0;
  const fetchImpl = async () => { calls++; return new Response(JSON.stringify([])); };
  const l1 = createL1nda({ env: {}, fetchImpl, nowMs: () => t });
  const a = await l1.shiftsFor(['vault'], Y, T);
  assert.equal(a.fresh, true);
  t = 110_000; const b = await l1.shiftsFor(['vault'], Y, T);
  assert.equal(b.fresh, false); assert.equal(calls, 2, 'vault + reset layer once');
  t = 121_000; await l1.shiftsFor(['vault'], Y, T);
  assert.equal(calls, 4, 'fetched again after 2 minutes');
  const lines = []; const orig = console.log; console.log = (l) => lines.push(l);
  try {
    const shifts = [sh('vault', D, `${D}T09:00:00`, `${D}T18:00:00`, 'Secretname'), sh('reset', D, `${D}T12:00:00`, `${D}T20:00:00`, 'Othername')];
    const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T08:00:00`, today: D, tomorrowDate: T, hour: 8, bookings: [], tomorrow: [], shifts, notices: [], settings: null });
    logRoster(shifts, m, D);
  } finally { console.log = orig; }
  assert.deepEqual(JSON.parse(lines[0]), { integration: 'l1nda', step: 'fresh', today: { vault: 1, architect: 0, alchemist: 0, brainfog: 0, reset: 1 } });
  assert.deepEqual(lines.slice(1).map((l) => JSON.parse(l).room), ['vault', 'architect', 'alchemist'], 'Beurs rooms without a current host; not Brain Fog');
  assert.doesNotMatch(lines.join(''), /Secretname|Othername/);
});

test('overlaps: earlier host drawn as leaving only in the last 45 minutes; one .host-plain for hosts.now', () => {
  const line = (shifts, now) => {
    const m = buildModel({ view: resolveView({ room: 'architect' }), now, today: D, tomorrowDate: T, hour: 12, bookings: [], tomorrow: [], shifts, notices: [], settings: null });
    return renderMain(m).match(/<section class="panel room-full[^"]*" data-room="architect"[\s\S]*?<div class="hostline">([\s\S]*?)<\/div>/)[1];
  };
  const handover = [sh('architect', D, `${D}T09:15:00`, `${D}T18:00:00`, 'Dalia'), sh('architect', D, `${D}T17:30:00`, `${T}T00:00:00`, 'Guido')];
  let h = line(handover, `${D}T17:40:00`);
  assert.match(h, /<span class="host-leaving">Dalia<\/span> <span class="dim">until 18:00<\/span><span class="host-sep"> \| <\/span><span class="host-plain">Guido<\/span>/, '30-minute handover');
  const training = [sh('architect', D, `${D}T09:00:00`, `${D}T17:00:00`, 'Dalia'), sh('architect', D, `${D}T13:00:00`, `${D}T21:00:00`, 'Guido')];
  h = line(training, `${D}T13:00:00`);
  assert.match(h, /<span class="host-co">Dalia<\/span> <span class="dim">until 17:00<\/span><span class="host-sep"> \| <\/span><span class="host-plain">Guido<\/span> <span class="dim">until 21:00<\/span>/, '4-hour overlap at its start: equal');
  h = line(training, `${D}T16:20:00`);
  assert.match(h, /<span class="host-leaving">Dalia<\/span>/, '40 minutes before the end: leaving');
  const three = [...training, sh('architect', D, `${D}T11:00:00`, `${D}T16:30:00`, 'Sam')];
  h = line(three, `${D}T15:50:00`);
  assert.match(h, /<span class="host-co">Dalia<\/span>[\s\S]*<span class="host-leaving">Sam<\/span>[\s\S]*<span class="host-plain">Guido<\/span>/, 'three hosts, rule per host');
  assert.equal((h.match(/host-plain/g) || []).length, 1, 'exactly one .host-plain (hosts.now)');
});
