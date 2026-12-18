import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noteForRoom } from '../lib/room-note.js';

const ROOMS = ['The Vault', 'The Architect', 'The Alchemist', "Sherlock's Brain Fog"];
const IDS = { allEventIds: [12770, 12943, 14287, 21097] };
const SIG = '(9 Dec 2026 11:40 via booking.sherlocked.nl)';
const THREE = `The Alchemist: Please use 0049150000001. The Vault: Please use 0033600000002. The Architect: Please use 0049150000001. ${SIG}`;

test('three-room note: each room keeps only its own clause and the signature', () => {
  assert.deepEqual(noteForRoom(THREE, 'The Vault', ROOMS, IDS), { text: `The Vault: Please use 0033600000002. ${SIG}`, filtered: true });
  assert.deepEqual(noteForRoom(THREE, 'The Alchemist', ROOMS, IDS), { text: `The Alchemist: Please use 0049150000001. ${SIG}`, filtered: true });
  assert.deepEqual(noteForRoom(THREE, 'The Architect', ROOMS, IDS), { text: `The Architect: Please use 0049150000001. ${SIG}`, filtered: true });
});

test('room without a clause in the note sees the whole note', () => {
  assert.deepEqual(noteForRoom(THREE, "Sherlock's Brain Fog", ROOMS, IDS), { text: THREE, filtered: false });
});

test('single-room note is unchanged', () => {
  const n = `The Vault: Please use 0031612345678. ${SIG}`;
  assert.deepEqual(noteForRoom(n, 'The Vault', ROOMS, IDS), { text: n, filtered: false });
});

test('legacy single-phone format is unchanged for every room', () => {
  const n = `Please use +31612345678 (17 Apr 2026 20:05 via booking.sherlocked.nl)`;
  for (const r of ROOMS) assert.deepEqual(noteForRoom(n, r, ROOMS, IDS), { text: n, filtered: false });
});

test('old (event:N) line format filters by event id', () => {
  const n = 'The Architect (event:12943): Please use +31611111111\nThe Vault (event:12770): Please use +31622222222\n(updated 1 May 2026 22:15 via booking.sherlocked.nl)';
  assert.deepEqual(noteForRoom(n, 'The Vault', ROOMS, { ...IDS, eventId: 12770 }), {
    text: 'The Vault (event:12770): Please use +31622222222\n(updated 1 May 2026 22:15 via booking.sherlocked.nl)', filtered: true,
  });
});

test('host remarks and other lines stay', () => {
  const n = `komt met 3 spelers\n${THREE}\nCancellation requested by the customer (9 Dec 2026 12:00 via booking.sherlocked.nl)`;
  assert.deepEqual(noteForRoom(n, 'The Vault', ROOMS, IDS), {
    text: `komt met 3 spelers\nThe Vault: Please use 0033600000002. ${SIG}\nCancellation requested by the customer (9 Dec 2026 12:00 via booking.sherlocked.nl)`, filtered: true,
  });
});

test('a clause for an unknown room is never hidden', () => {
  const n = `The Vault: Please use 0033600000002. Moon Base: Please use 0031600000009. The Architect: Please use 0031600000003. ${SIG}`;
  assert.deepEqual(noteForRoom(n, 'The Vault', ROOMS, IDS), {
    text: `The Vault: Please use 0033600000002. Moon Base: Please use 0031600000009. ${SIG}`, filtered: true,
  });
});

test('empty and missing notes', () => {
  assert.deepEqual(noteForRoom(null, 'The Vault', ROOMS, IDS), { text: null, filtered: false });
  assert.deepEqual(noteForRoom('', 'The Vault', ROOMS, IDS), { text: '', filtered: false });
});

test("names with an apostrophe (decoded) match", () => {
  const n = `Sherlock's Brain Fog: Please use 0031600000004. The Vault: Please use 0031600000005. ${SIG}`;
  assert.equal(noteForRoom(n, "Sherlock's Brain Fog", ROOMS, IDS).text, `Sherlock's Brain Fog: Please use 0031600000004. ${SIG}`);
});

import { toRows } from '../lib/quinbook.js';

test('toRows gives each room row its own clause and keeps the full note as noteAll', () => {
  const note = `The Vault: Please use 0033600000002. The Architect: Please use 0049150000001. ${SIG}`;
  const listRow = { iOrder: 900, serviceAt: '2026-12-10 20:00:00', customer: { firstName: 'Test', phone1: '0031600000000' } };
  const detail = { internalInfo: note, items: [
    { iEvent: 12770, slotStart: '2026-12-10 20:00:00', quantity: 3 },
    { iEvent: 12943, slotStart: '2026-12-10 20:00:00', quantity: 3 },
  ] };
  const rows = toRows(listRow, detail, '2026-12-10');
  const vault = rows.find((r) => r.room === 'vault');
  const arch = rows.find((r) => r.room === 'architect');
  assert.equal(vault.note, `The Vault: Please use 0033600000002. ${SIG}`);
  assert.equal(arch.note, `The Architect: Please use 0049150000001. ${SIG}`);
  assert.equal(vault.noteAll, note);
});
