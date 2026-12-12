// Run: node spikes/missed-calls/phone.test.js  (fake numbers only)
const assert = require('assert');
const { normalise, buildIndex, match } = require('./phone');

const cases = [
  ['+31 6 12345678', '+31612345678'],
  ['0612345678', '+31612345678'],
  ['06-1234 5678', '+31612345678'],
  ['0031612345678', '+31612345678'],
  ['+31 (0)6 12345678', '+31612345678'],
  ['31612345678', '+31612345678'],
  ['612345678', '+31612345678'],
  ['020 123 4567', '+31201234567'],
  ['+49 171 1234567', '+491711234567'],
  ['0049 171 1234567', '+491711234567'],
  ['+44 7700 900123', '+447700900123'],
  ['+1 (555) 010-0199', '+15550100199'],
  ['', null],
  ['anoniem', null],
  [null, null],
];
for (const [inp, want] of cases) assert.strictEqual(normalise(inp), want, `normalise(${inp})`);

const orders = [
  { iOrder: 1, customer: { firstName: 'A', phone1: '06 12345678' },
    orderItems: [{ iEvent: 10, eventName: 'Room X' }, { iEvent: 11, eventName: 'Room Y' }] },
  { iOrder: 2, customer: { firstName: 'B', phone1: '+49 171 1234567' },
    orderItems: [{ iEvent: 10, eventName: 'Room X' }] },
  { iOrder: 3, customer: { firstName: 'C', phone1: '0612345678' },
    orderItems: [{ iEvent: 12, eventName: 'Room Z' }] },
  { iOrder: 4, customer: { firstName: 'D', phone1: '0611111111' },
    orderItems: [{ iEvent: null, eventName: null }] }, // voucher, no room
];
const idx = buildIndex(orders);
let r = match(idx, '+31612345678');
assert.strictEqual(r.how, 'exact');
assert.strictEqual(r.rows.length, 3); // order 1 (two rooms) + order 3
r = match(idx, '00491711234567');
assert.strictEqual(r.rows.length, 1);
r = match(idx, '+31611111111');
assert.strictEqual(r.how, 'none'); // voucher-only order is not a booking
r = match(idx, 'anonymous');
assert.strictEqual(r.how, 'none');
console.log('phone.test.js: all', cases.length + 4, 'checks passed');
