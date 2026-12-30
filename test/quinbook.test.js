import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuinbook, decodeNote, formatPhone, toRows, dayLink } from '../lib/quinbook.js';

// Fake data only. Event 12770 = vault, 14287 = alchemist, 99999 = unknown/shop.
const D = '2026-12-12';
const list = [
  { iOrder: 501, serviceAt: `${D}T14:00:00`, cancelled: false, unpaid: false, totalPayed: 0,
    customer: { firstName: 'Testa', phone1: '0031600000001' },
    orderItems: [{ iEvent: 12770, quantity: 4 }, { iEvent: 14287, quantity: 3 }] },
  { iOrder: 502, serviceAt: `${D}T12:00:00`, cancelled: false, unpaid: true, totalPayed: 0,
    customer: { firstName: 'Probe', phone1: '0049150000002' }, orderItems: [{ iEvent: 12770, quantity: 5 }] },
  { iOrder: 503, serviceAt: `${D}T10:00:00`, cancelled: false, unpaid: false, customer: {}, orderItems: [{ iEvent: null, quantity: 1 }] },
];
const details = {
  501: { iOrder: 501, total: 200, totalPayed: 200, internalInfo: 'Spelers toegevoegd &#183; via booking',
    customer: { firstName: 'Testa', phone1: '0031600000001' },
    items: [
      { iEvent: 12770, quantity: 4, slotStart: `${D}T14:00:00`, slotEnd: `${D}T15:00:00`, iEventSlot: 9001, attributes: '{"language":"NL"}' },
      { iEvent: 14287, quantity: 3, slotStart: `${D}T14:15:00`, slotEnd: `${D}T15:15:00`, iEventSlot: 9002, attributes: '{"language":"en"}' },
      { iEvent: 99999, quantity: 1 },
    ] },
  502: { iOrder: 502, total: 458, totalPayed: 448, internalInfo: null, customer: { firstName: 'Probe', phone1: '0049150000002' },
    items: [{ iEvent: 12770, quantity: 5, slotStart: `${D}T12:00:00`, slotEnd: `${D}T13:00:00`, iEventSlot: 9003, attributes: 'not json' }] },
};

function fakeFetch(calls) {
  return async (url, opts = {}) => {
    calls.push(`${opts.method || 'GET'} ${url}`);
    if (url.endsWith('/v1/auth/token')) return new Response(JSON.stringify({ access_token: 'fake-token', expires_in: 1800 }));
    assert.equal(opts.headers.Authorization, 'Bearer fake-token');
    const m = url.match(/\/v2\/order\/(\d+)$/);
    if (m) return new Response(JSON.stringify(details[m[1]]));
    if (url.includes('/v2/order?')) return new Response(JSON.stringify({ items: list, total: 3 }));
    return new Response('', { status: 404 });
  };
}

const env = { QUINBOOK_BASE_URL: 'https://quinbook.test', QUINBOOK_CLIENT_ID: 'id', QUINBOOK_CLIENT_SECRET: 'secret' };

test('bookings: one row per room item, sorted, shop items and other rooms skipped', async () => {
  const calls = [];
  const qb = createQuinbook({ env, fetchImpl: fakeFetch(calls) });
  const { rows } = await qb.bookingsForDate(D);
  assert.deepEqual(rows.map((r) => [r.room, r.start.slice(11, 16), r.players]), [
    ['vault', '12:00', 5], ['vault', '14:00', 4], ['alchemist', '14:15', 3]]);
  const two = rows.filter((r) => r.firstName === 'Testa');
  assert.equal(two.length, 2, 'two-room order shows in both rooms');
  assert.equal(two[0].note, 'Spelers toegevoegd · via booking');
  assert.equal(two[0].language, 'nl');
  assert.equal(two[0].phone, '+31 6 00000001');
  assert.equal(two[0].orderUrl, 'https://quinbook.com/seller/bookings/order/501');
  assert.equal(two[0].slotUrl, 'https://quinbook.com/seller/bookings/12-12-2026?slot=9001');
  assert.equal(two[0].toPay, null);
  // Only GETs besides the token POST; no detail call for the shop-only order 503.
  assert.ok(calls.every((c) => c.startsWith('GET ') || c.endsWith('/v1/auth/token')));
  assert.ok(!calls.some((c) => c.endsWith('/v2/order/503')));
});

test('unpaid: amount still to pay from the detail, never totalPayed from the list', async () => {
  const qb = createQuinbook({ env, fetchImpl: fakeFetch([]) });
  const { rows } = await qb.bookingsForDate(D);
  const r = rows.find((x) => x.firstName === 'Probe');
  assert.equal(r.unpaid, true);
  assert.equal(r.toPay, 10);
  assert.equal(r.language, null, 'bad attributes JSON gives no language, no crash');
  assert.equal(r.phone, '+49150000002');
});

test('60 s dedupe: second call within a minute makes no requests; token reused', async () => {
  const calls = [];
  let now = 1_000_000;
  const qb = createQuinbook({ env, fetchImpl: fakeFetch(calls), nowMs: () => now });
  await qb.bookingsForDate(D);
  const n = calls.length;
  await qb.bookingsForDate(D);
  assert.equal(calls.length, n);
  now += 61_000;
  await qb.bookingsForDate(D);
  assert.equal(calls.filter((c) => c.endsWith('/v1/auth/token')).length, 1);
});

test('errors surface without secrets; missing config is explicit', async () => {
  const qb = createQuinbook({ env, fetchImpl: async () => new Response('', { status: 503 }) });
  await assert.rejects(qb.bookingsForDate(D), (e) => /HTTP 503/.test(e.message) && !/secret/.test(e.message));
  await assert.rejects(createQuinbook({ env: {} }).bookingsForDate(D), /not configured/);
});

test('helpers', () => {
  assert.equal(decodeNote('a<br>b &amp; c &#x2022; d'), 'a\nb & c • d');
  assert.equal(decodeNote('  '), null);
  assert.equal(decodeNote('<script>x</script>'), 'x');
  assert.equal(formatPhone('0612345678'), '+31 6 12345678');
  assert.equal(dayLink('2026-01-05'), 'https://quinbook.com/seller/bookings/05-01-2026');
  assert.deepEqual(toRows({ iOrder: 1, orderItems: [{ iEvent: 12770, quantity: 2 }], serviceAt: '2026-12-13T10:00:00', customer: {} }, null, D), [],
    'item on another day is dropped');
});

test('parallel callers share one token request; token failure is logged with Quinbook reason', async () => {
  let tokenCalls = 0;
  const f = async (url) => {
    if (url.endsWith('/v1/auth/token')) { tokenCalls++; await new Promise((r) => setTimeout(r, 20)); return new Response(JSON.stringify({ access_token: 'fake-token' })); }
    if (url.includes('/v2/order?')) return new Response(JSON.stringify({ items: [] }));
    return new Response('{}');
  };
  const qb = createQuinbook({ env, fetchImpl: f });
  await Promise.all([qb.bookingsForDate('2026-12-12'), qb.bookingsForDate('2026-12-13')]);
  assert.equal(tokenCalls, 1);
  const logged = [];
  const orig = console.error; console.error = (m) => logged.push(m);
  try {
    const bad = createQuinbook({ env, fetchImpl: async () => new Response(JSON.stringify({ errors: ['Invalid Credentials / Inactive user'] }), { status: 400 }) });
    await assert.rejects(bad.bookingsForDate('2026-12-12'), /token HTTP 400: Invalid Credentials/);
  } finally { console.error = orig; }
  assert.match(logged[0], /"step":"token","status":400/);
  assert.ok(!/secret/.test(logged[0]));
});

test('429 is retried, then succeeds', async () => {
  let n = 0;
  const f = async (url) => {
    if (url.endsWith('/v1/auth/token')) return new Response(JSON.stringify({ access_token: 'fake-token' }));
    if (url.includes('/v2/order?')) return ++n < 2 ? new Response('', { status: 429 }) : new Response(JSON.stringify({ items: [] }));
    return new Response('{}');
  };
  const { rows } = await createQuinbook({ env, fetchImpl: f }).bookingsForDate('2026-12-12');
  assert.equal(rows.length, 0); assert.equal(n, 2);
});

test('403 with a stale token: drop it, log in again, retry once; a second 403 is reported', async () => {
  let logins = 0;
  const f = (alwaysDeny) => async (url, opts = {}) => {
    if (url.endsWith('/v1/auth/token')) { logins++; return new Response(JSON.stringify({ access_token: `tok-${logins}`, expires_in: 3600 })); }
    if (url.includes('/v2/order?')) {
      const fresh = opts.headers.Authorization === `Bearer tok-${logins}` && logins > 1;
      return fresh && !alwaysDeny ? new Response(JSON.stringify({ items: [] })) : new Response('', { status: 403 });
    }
    return new Response('{}');
  };
  const qb = createQuinbook({ env, fetchImpl: f(false) });
  const { rows } = await qb.bookingsForDate('2026-12-12');
  assert.equal(rows.length, 0); assert.equal(logins, 2, 'one fresh login after the 403');
  logins = 0;
  const orig = console.error; console.error = () => {};
  try {
    await assert.rejects(createQuinbook({ env, fetchImpl: f(true) }).bookingsForDate('2026-12-12'), /HTTP 403/);
  } finally { console.error = orig; }
  assert.equal(logins, 2, 'only one retry, no loop');
});

test('duplicates: two lines of one order merge; two orders on the same number and time stay, flagged', async () => {
  const { toRows: tr, markDuplicates } = await import('../lib/quinbook.js');
  const D2 = '2026-12-09';
  const listRow = { iOrder: 700, serviceAt: `${D2}T20:00:00`, customer: { firstName: 'Testa', phone1: '0031600000009' } };
  const detail = { customer: listRow.customer, internalInfo: 'note', items: [
    { iEvent: 12770, quantity: 3, slotStart: `${D2}T20:00:00`, slotEnd: `${D2}T21:00:00`, iEventSlot: 55 },
    { iEvent: 12770, quantity: 2, slotStart: `${D2}T20:00:00`, slotEnd: `${D2}T21:00:00` }, // ticket line without slot id
  ] };
  const one = tr(listRow, detail, D2);
  assert.equal(one.length, 1); assert.equal(one[0].players, 5); assert.match(one[0].slotUrl, /slot=55/);
  const other = tr({ ...listRow, iOrder: 701 }, { ...detail, items: [detail.items[0]] }, D2);
  const rows = markDuplicates([...one, ...other]);
  assert.equal(rows.length, 2, 'both orders still shown');
  assert.ok(rows.every((r) => r.possibleDuplicate === 2));
  assert.equal(markDuplicates(tr(listRow, detail, D2))[0].possibleDuplicate, undefined);
});
