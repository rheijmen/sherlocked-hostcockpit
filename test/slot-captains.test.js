// Per-slot captains in the Internal Note (Rik, 2026-12-12). Invented names and numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { slotCaptains } from '../lib/slot-captains.js';
import { toRows } from '../lib/quinbook.js';

const D = '2026-12-12';
const NOTE = [
  '16:30 gamre: Testa Eerste +31 6 11111111',
  '18:00 game:  Testb Tweede +31 6 22222222',
  'The Vault: Please use 0031611111111. (12 Dec 2026 08:39 via booking.sherlocked.nl)',
].join('\n');

const order = (note) => toRows(
  { iOrder: 9001, serviceAt: `${D}T16:30:00`, customer: { firstName: 'Boeker', lastName: 'Zelf', phone1: '0031699999999' } },
  { internalInfo: note, customer: { firstName: 'Boeker', lastName: 'Zelf', phone1: '0031699999999' },
    items: [
      { iEvent: 12770, quantity: 5, slotStart: `${D}T16:30:00`, iEventSlot: 1 },
      { iEvent: 12770, quantity: 5, slotStart: `${D}T18:00:00`, iEventSlot: 2 },
    ] },
  D,
);

test('two slots on one order: each slot shows its own captain, not the booker', () => {
  const rows = order(NOTE);
  assert.equal(rows.length, 2);
  const [a, b] = rows.sort((x, y) => x.start.localeCompare(y.start));
  assert.equal(a.firstName, 'Testa'); assert.equal(a.phone, '+31 6 11111111'); assert.equal(a.players, 5);
  assert.equal(b.firstName, 'Testb'); assert.equal(b.phone, '+31 6 22222222'); assert.equal(b.players, 5);
  for (const r of rows) {
    assert.notEqual(r.firstName, 'Boeker');
    assert.notEqual(r.phone, '+31 6 99999999');
    assert.equal(r.lastName, null);
    assert.match(r.note, /16:30 gamre: Testa Eerste/, 'raw note is still shown');
  }
});

test('the portal "Please use" line never overrides the slot captains', () => {
  const caps = slotCaptains(NOTE);
  assert.equal(caps.size, 2);
  assert.equal(caps.get('18:00').phone, '+31622222222', 'slot 18:00 keeps its own number, not the 0031 portal number');
});

test('typo, extra spaces, 16.30, and phone formats +31 with spaces, 0031, 06', () => {
  const caps = slotCaptains([
    '  9:15   spel :   Testc   0031633333333',
    '10.45 gaem: Testd 06-44444444',
    '12:00 game: Teste +31 6 55 55 55 55.',
  ].join('\n'));
  assert.deepEqual(caps.get('09:15'), { name: 'Testc', phone: '+31633333333' });
  assert.deepEqual(caps.get('10:45'), { name: 'Testd', phone: '+31644444444' });
  assert.deepEqual(caps.get('12:00'), { name: 'Teste', phone: '+31655555555' });
});

test('a line that cannot be parsed changes nothing; the raw note is shown', () => {
  const odd = '16:30 game: Testa (number follows)\nCall the booker if late';
  assert.equal(slotCaptains(odd).size, 0);
  const rows = order(odd);
  assert.equal(rows[0].firstName, 'Boeker', 'booker stays the contact');
  assert.equal(rows[0].phone, '+31 6 99999999');
  assert.equal(rows[0].note, odd);
});

test('only the portal line (no captain lines): booker stays the contact, note shown as before', () => {
  const rows = order('The Vault: Please use 0031611111111. (12 Dec 2026 08:39 via booking.sherlocked.nl)');
  assert.equal(rows[0].firstName, 'Boeker');
  assert.equal(rows[0].phone, '+31 6 99999999');
  assert.match(rows[0].note, /Please use 0031611111111/);
});
