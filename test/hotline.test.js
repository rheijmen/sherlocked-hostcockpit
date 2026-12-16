// Host desk hotline step 2 (decision 17): voicemail intake, person card, Quinbook phone lookup. Fake data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryKv } from '../lib/kv.js';
import { addVoicemail, handleVoicemailWebhook, historyFor, listHotline, ingestVoysEvent } from '../lib/missed-calls.js';
import { loadPerson } from '../lib/person.js';
import { renderPerson } from '../lib/render.js';
import { createQuinbook } from '../lib/quinbook.js';
import { isExemptPath } from '../lib/access.js';

const NOW = Date.parse('2026-12-12T13:00:00Z');
const CALLER = '+31600000001';

test('voicemail entries: stored 48 h, number optional, transcript required and capped', async () => {
  const kv = createMemoryKv({ now: () => NOW });
  const now = new Date(NOW);
  await addVoicemail({ number: '0600000001', transcript: '  Hi, running late.\r\nBye ' }, { kv, now, id: 'v1' });
  await addVoicemail({ transcript: 'x'.repeat(5000), at: '2020-01-01T00:00:00Z' }, { kv, now, id: 'v2' });
  await assert.rejects(addVoicemail({ transcript: '   ' }, { kv, now }), /transcript required/);
  const list = await listHotline({ kv, now: NOW });
  const v1 = list.find((e) => e.id === 'v1');
  assert.deepEqual(v1, { kind: 'voicemail', id: 'v1', at: now.toISOString(), number: CALLER, transcript: 'Hi, running late.\nBye' });
  const v2 = list.find((e) => e.id === 'v2');
  assert.equal(v2.number, null);
  assert.equal(v2.transcript.length, 2000);
  assert.equal(v2.at, now.toISOString(), 'an implausible time falls back to now');
});

test('voicemail webhook: secret path, POST, JSON; logs carry no number or text', async () => {
  const secret = 'v'.repeat(32);
  const env = { VOICEMAIL_WEBHOOK_SECRET: secret };
  const kv = createMemoryKv({ now: () => NOW });
  const req = (path, body, method = 'POST') => new Request(`https://cockpit.test/api/voicemail/${path}`, { method, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined });
  const logs = []; const orig = console.log; console.log = (s) => logs.push(String(s));
  try {
    assert.equal((await handleVoicemailWebhook(req('nope', { transcript: 'a' }), { env, kv })).status, 404);
    assert.equal((await handleVoicemailWebhook(req(secret, { transcript: 'a' }), { env: {}, kv })).status, 503);
    assert.equal((await handleVoicemailWebhook(req(secret, null, 'GET'), { env, kv })).status, 405);
    assert.equal((await handleVoicemailWebhook(req(secret, 'not json'), { env, kv })).status, 400);
    assert.equal((await handleVoicemailWebhook(req(secret, { number: CALLER }), { env, kv })).status, 400);
    assert.equal((await handleVoicemailWebhook(req(secret, { transcript: 'y'.repeat(30000) }), { env, kv })).status, 413);
    const ok = await handleVoicemailWebhook(req(secret, { number: CALLER, transcript: 'Secret words here' }), { env, kv });
    assert.equal(ok.status, 200);
  } finally { console.log = orig; }
  assert.equal((await historyFor(CALLER, { kv, now: Date.now() })).length, 1);
  assert.ok(logs.every((l) => !/\d{6,}/.test(l) && !l.includes('Secret words')), 'no number or text in logs');
  assert.equal(isExemptPath('/api/voicemail/abc'), true);
  assert.equal(isExemptPath('/api/person'), false, 'person card stays behind the IP whitelist');
});

const D = '2026-12-12';
const env = { QUINBOOK_BASE_URL: 'https://quinbook.test', QUINBOOK_CLIENT_ID: 'id', QUINBOOK_CLIENT_SECRET: 'secret' };
const orders = [
  { iOrder: 701, serviceAt: '2026-12-08 18:00:00', cancelled: false, customer: { firstName: 'Testa', phone1: '0031600000001' }, orderItems: [{ iEvent: 12770, quantity: 4 }] },
  { iOrder: 702, serviceAt: '2026-12-20 19:00:00', cancelled: false, customer: { firstName: 'Testa', phone1: '0031600000001' }, orderItems: [{ iEvent: 12943, quantity: 3 }, { iEvent: 14287, quantity: 3, slotStart: '2026-12-20 20:30:00' }, { iEvent: null }] },
  { iOrder: 703, serviceAt: '2026-12-21 19:00:00', cancelled: true, customer: { firstName: 'Testa', phone1: '0031600000001' }, orderItems: [{ iEvent: 12770 }] },
  { iOrder: 704, serviceAt: '2026-12-21 19:00:00', cancelled: false, customer: { firstName: 'Other', phone1: '0031600000002' }, orderItems: [{ iEvent: 12770 }] },
];

test('Quinbook phone lookup: one list call per day, matches all rooms of the number, no detail calls', async () => {
  const calls = [];
  const fetchImpl = async (url, opts = {}) => {
    calls.push(`${opts.method || 'GET'} ${url}`);
    if (url.endsWith('/v1/auth/token')) return new Response(JSON.stringify({ access_token: 't', expires_in: 1800 }));
    if (url.includes('/v2/order?')) { const d = new URL(url).searchParams.get('datefrom'); return new Response(JSON.stringify({ items: orders.filter((o) => o.serviceAt.startsWith(d)) })); }
    return new Response('', { status: 404 });
  };
  const logs = []; const orig = console.log; console.log = (s) => logs.push(String(s));
  let rows;
  try { rows = await createQuinbook({ env, fetchImpl }).bookingsForPhone('+31 6 00000001', '2026-12-05', '2026-12-26'); } finally { console.log = orig; }
  assert.deepEqual(rows.map((r) => [r.iOrder, r.room, r.start, r.firstName]), [
    [701, 'vault', '2026-12-08T18:00:00', 'Testa'],
    [702, 'architect', '2026-12-20T19:00:00', 'Testa'],
    [702, 'alchemist', '2026-12-20T20:30:00', 'Testa'],
  ]);
  assert.equal(rows[0].orderUrl, 'https://quinbook.com/seller/bookings/order/701');
  const listCalls = calls.filter((c) => c.includes('/v2/order?'));
  assert.equal(listCalls.length, 22, 'one call per day, 5 to 26 Dec');
  assert.ok(listCalls.every((c) => { const u = new URL(c.split(' ')[1]); return u.searchParams.get('datefrom') === u.searchParams.get('dateto'); }));
  assert.equal(calls.filter((c) => c.includes('/v2/order/')).length, 0, 'no detail calls');
  assert.ok(logs.every((l) => !/\d{9,}/.test(l)), 'lookup log has counts only');
});

test('person card: only for hotline callers; bookings marked past; Quinbook failure still shows history', async () => {
  const kv = createMemoryKv({ now: () => NOW });
  await ingestVoysEvent({ call_id: 'c1', timestamp: '2026-12-12T12:00:00+00:00', status: 'ringing', direction: 'inbound', caller: { number: CALLER }, destination: { number: '+31200000000' } }, { kv, desks: ['+31200000000'] });
  await ingestVoysEvent({ call_id: 'c1', timestamp: '2026-12-12T12:00:00+00:00', status: 'ended', direction: 'inbound', caller: { number: CALLER }, destination: { number: '+31200000000' }, reason: 'cancelled' }, { kv, desks: ['+31200000000'] });
  await addVoicemail({ number: CALLER, transcript: 'We are 10 minutes late' }, { kv, now: new Date(NOW), id: 'v1' });
  const history = (n) => historyFor(n, { kv, now: NOW });
  const date = new Date(NOW);
  let asked = null;
  const quinbook = { bookingsForPhone: async (n, from, to) => { asked = [n, from, to]; return [
    { iOrder: 701, room: 'vault', start: '2026-12-08T18:00:00', firstName: 'Testa', orderUrl: 'https://quinbook.com/seller/bookings/order/701' },
    { iOrder: 702, room: 'architect', start: '2026-12-20T19:00:00', firstName: 'Testa', orderUrl: 'https://quinbook.com/seller/bookings/order/702' },
  ]; } };
  // Not a caller: near window only (bookings the page already shows), never the wide lookup.
  const nearQb = { ...quinbook, bookingsForDate: async () => ({ rows: [{ room: 'vault', start: '2026-12-12T15:00:00', firstName: 'Nina', phone: '0031600000099', orderUrl: '#' }] }) };
  asked = null;
  const stranger = await loadPerson('+31600000099', { date, quinbook: nearQb, history, scope: 'wide' });
  assert.equal(asked, null, 'non-caller: no wide lookup');
  assert.equal(stranger.caller, false);
  assert.equal(stranger.searching, false);
  assert.deepEqual(stranger.history, []);
  assert.equal(asked, null);
  const p = await loadPerson('06 00000001', { date, quinbook, history });
  assert.deepEqual(asked, [CALLER, '2026-12-05', '2026-12-26'], '7 days back, 14 ahead');
  assert.equal(p.firstName, 'Testa');
  assert.deepEqual(p.bookings.map((b) => b.past), [false, true], 'upcoming first');
  assert.deepEqual(p.history.map((h) => h.status), ['voicemail', 'missed']);
  const parts = renderPerson(p, 'en');
  const html = parts.info + parts.history;
  assert.doesNotMatch(parts.info, /Voicemail/, 'history sits in its own tab');
  assert.match(html, /<a class="chip known" href="https:\/\/quinbook.com\/seller\/bookings\/order\/702" target="_blank" rel="noopener" title="Open in Quinbook">Known in Quinbook<\/a>/);
  assert.match(html, /<li class="pg-item past"><a href="https:\/\/quinbook\.com\/seller\/bookings\/order\/701"[^>]*><span class="pc-when">08-12 18:00<\/span> Testa · Vault <span class="dim">\(past\)/);
  assert.match(html, /20-12 19:00<\/span> Testa · Architect/);
  assert.match(html, /st-ic st-voicemail" title="Read voicemail"[^>]*><svg[\s\S]*?<\/svg><\/span> <span class="pc-st">Voicemail<\/span><div class="mc-vm pc-vm">We are 10 minutes late/);
  assert.match(parts.history, /<span class="pc-st">Missed call<\/span>/, 'history rows: icon plus label');
  assert.doesNotMatch(html, /@|surname|total|€/i);
  const none = renderPerson({ ...p, bookings: [], firstName: null }, 'nl').info;
  assert.doesNotMatch(none, /Niet in Quinbook|<h4>/, 'no badge and no heading without bookings');
  assert.match(none, /Geen boekingen gekoppeld aan dit telefoonnummer\./);
  const down = await loadPerson(CALLER, { date, quinbook: { bookingsForPhone: async () => { throw new Error('x'); } }, history });
  assert.equal(down.qbError, true);
  const d2 = renderPerson(down, 'en');
  assert.match(d2.info, /Could not check Quinbook right now/);
  assert.match(d2.history, /We are 10 minutes late/);
});

test('hotline and person card: booker first and last name when known (Rik, 2026-12-11)', async () => {
  const { missedCalls } = await import('../lib/view.js');
  const known = [{ room: 'vault', start: '2026-12-20T19:00:00', firstName: 'Bo', lastName: 'Jansen', phone: '0031600000001' }];
  const [m] = missedCalls([{ kind: 'call', id: 'a', at: '2026-12-12T12:00:00Z', number: CALLER, status: 'missed' }], [], '2026-12-12', known);
  assert.equal(m.firstName, 'Bo Jansen');
  const fetchImpl = async (url) => url.endsWith('/v1/auth/token') ? new Response(JSON.stringify({ access_token: 't' }))
    : new Response(JSON.stringify({ items: [{ iOrder: 1, serviceAt: '2026-12-20 19:00:00', customer: { firstName: 'Bo', lastName: 'Jansen', phone1: '0031600000001' }, orderItems: [{ iEvent: 12770 }] }] }));
  const orig = console.log; console.log = () => {};
  try {
    const [r] = await createQuinbook({ env, fetchImpl }).bookingsForPhone(CALLER, '2026-12-05', '2027-02-10');
    assert.equal(r.lastName, 'Jansen');
    assert.equal(r.phone, undefined, 'phone not returned to the card');
  } finally { console.log = orig; }
});

test('number match: +31, 0031 and 06 both ways; other countries 00 <-> +', async () => {
  const { samePhone, bookingsForCaller } = await import('../lib/phone.js');
  const pairs = [['+31612345678', '0031612345678'], ['0612345678', '+31 6 12345678'], ['0031612345678', '06-12345678'], ['+31 (0)6 1234 5678', '0612345678'],
    ['+4915112345678', '004915112345678'], ['0032470123456', '+32 470 12 34 56'], ['+31202616433', '020 261 6433']];
  for (const [a, b] of pairs) { assert.ok(samePhone(a, b), `${a} = ${b}`); assert.ok(samePhone(b, a), `${b} = ${a}`); }
  assert.equal(samePhone('+31612345678', '+31612345679'), false);
  assert.equal(samePhone('+4915112345678', '+31612345678'), false);
  assert.equal(bookingsForCaller([{ phone: '0031612345678', room: 'vault' }], '+31612345678').length, 1, 'Quinbook 0031 matches Voys +31');
});

test('Quinbook range: one call per day, 6 at a time (3 after a 429), cached 10 min, one fetch at a time', async () => {
  let t = 0; const calls = []; let open = 0, peak = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith('/v1/auth/token')) return new Response(JSON.stringify({ access_token: 't', expires_in: 1800 }));
    calls.push(url); open++; peak = Math.max(peak, open); await new Promise((r) => setTimeout(r, 2)); open--;
    const d = new URL(url).searchParams.get('datefrom');
    return new Response(JSON.stringify({ items: [{ iOrder: d, serviceAt: `${d} 19:00:00`, customer: { firstName: 'X', phone1: '0031600000001' }, orderItems: [{ iEvent: 12770 }] }] }));
  };
  const orig = console.log; console.log = () => {};
  try {
    const qb = createQuinbook({ env, fetchImpl, nowMs: () => t });
    const [a, b] = await Promise.all([qb.bookingsInRange('2026-12-05', '2026-12-26'), qb.bookingsInRange('2026-12-05', '2026-12-26')]);
    assert.equal(a.length, 22); assert.equal(a, b, 'one fetch shared');
    assert.equal(calls.length, 22); assert.equal(peak, 6, 'six at a time');
    t = 9 * 60e3; await qb.bookingsInRange('2026-12-05', '2026-12-26'); assert.equal(calls.length, 22, 'cached for 10 min');
    t = 11 * 60e3; await qb.bookingsInRange('2026-12-05', '2026-12-26'); assert.equal(calls.length, 44, 'fetched again after 10 min');
  } finally { console.log = orig; }
});

test('page render never runs the range lookup; the hotline part does', async () => {
  const { loadModel, loadHotline } = await import('../lib/load.js');
  const { resolveView } = await import('../lib/rooms.js');
  let ranged = 0;
  const quinbook = { bookingsForDate: async () => ({ rows: [], fetchedAt: 0 }), freeSlotsForDate: async () => [], bookingsInRange: async () => { ranged++; return [{ room: 'vault', start: '2026-12-20T19:00:00', firstName: 'Bo', lastName: 'J', phone: '0031600000001' }]; } };
  const missed = async () => [{ kind: 'call', id: 'a', at: new Date().toISOString(), number: CALLER, status: 'missed' }];
  const prev = process.env.HOST_DESK_NUMBERS; process.env.HOST_DESK_NUMBERS = '+31200000000';
  try {
    const deps = { quinbook, l1nda: { shiftsFor: async () => [] }, notices: async () => [], settings: async () => null, missed };
    await loadModel(resolveView({ room: 'vault' }), { deps });
    assert.equal(ranged, 0, 'no range lookup in the page or /api/view');
    const m = await loadHotline(resolveView({ room: 'vault' }), { deps });
    assert.equal(ranged, 1);
    assert.equal(m.missed[0].firstName, 'Bo J');
  } finally { if (prev === undefined) delete process.env.HOST_DESK_NUMBERS; else process.env.HOST_DESK_NUMBERS = prev; }
});

test('Quinbook range: after a 429 the next lookup runs 3 at a time', async () => {
  let t = 0; let open = 0, peak = 0, first429 = true;
  const fetchImpl = async (url) => {
    if (url.endsWith('/v1/auth/token')) return new Response(JSON.stringify({ access_token: 't', expires_in: 1800 }));
    if (first429) { first429 = false; return new Response('', { status: 429 }); }
    open++; peak = Math.max(peak, open); await new Promise((r) => setTimeout(r, 2)); open--;
    return new Response(JSON.stringify({ items: [] }));
  };
  const orig = console.log; console.log = () => {};
  try {
    const qb = createQuinbook({ env, fetchImpl, nowMs: () => t });
    await qb.bookingsInRange('2026-12-05', '2026-12-26');
    peak = 0; t = 11 * 60e3;
    await qb.bookingsInRange('2026-12-05', '2026-12-26');
    assert.ok(peak <= 3, `capped at 3 (peak ${peak})`);
  } finally { console.log = orig; }
});

test('near step: 2 h ago to 24 h ahead from the day lists only; wide step fills in; card says it is still searching', async () => {
  const { nearBookings } = await import('../lib/person.js');
  const date = new Date('2026-12-12T15:00:00Z'); // 16:00 in Amsterdam
  const day = (d, list) => list.map(([time, name, phone]) => ({ room: 'vault', start: `${d}T${time}:00`, firstName: name, lastName: 'L', phone, orderUrl: 'https://quinbook.com/seller/bookings/order/1' }));
  const calls = [];
  const quinbook = {
    bookingsForDate: async (d) => { calls.push(`day ${d}`); return { rows: d === '2026-12-12' ? day(d, [['13:00', 'Early', '+31 6 00000001'], ['14:30', 'Now', '+31 6 00000001'], ['20:00', 'Later', '+31 6 00000002']]) : day(d, [['15:00', 'Tomorrow', '+31 6 00000001'], ['18:00', 'TooLate', '+31 6 00000001']]) }; },
    bookingsForPhone: async () => { calls.push('wide'); return [{ room: 'architect', start: '2026-12-20T19:00:00', firstName: 'Now', lastName: 'L', orderUrl: 'https://quinbook.com/seller/bookings/order/9' }]; },
  };
  const near = await nearBookings(quinbook, date);
  assert.deepEqual(near.map((r) => r.firstName), ['Now', 'Later', 'Tomorrow'], '14:00 to 16:00 next day');
  assert.deepEqual(calls, ['day 2026-12-12', 'day 2026-12-13'], 'only the day lists, no range lookup');
  const kv = createMemoryKv({ now: () => date.getTime() });
  await addVoicemail({ number: CALLER, transcript: 'hi' }, { kv, now: date, id: 'v' });
  const history = (n) => historyFor(n, { kv, now: date.getTime() });
  const orig = console.log; const logs = []; console.log = (s) => logs.push(String(s));
  let p1, p2;
  try {
    p1 = await loadPerson(CALLER, { date, quinbook, history, scope: 'near' });
    p2 = await loadPerson(CALLER, { date, quinbook, history, scope: 'wide' });
  } finally { console.log = orig; }
  assert.deepEqual(p1.bookings.map((b) => b.firstName), ['Tomorrow L', 'Now L'], 'upcoming first, full name');
  assert.equal(p1.searching, true);
  assert.match(renderPerson(p1, 'en').info, /data-ld="ldDates"[\s\S]*Looking up other dates\.\.\./);
  assert.equal(p2.searching, false);
  assert.doesNotMatch(renderPerson(p2, 'en').info, /ldDates/);
  assert.ok(logs.some((l) => l.includes('"step":"person-near"')) && logs.some((l) => l.includes('"step":"person-wide"')), 'both steps log their ms');
  const none = renderPerson({ ...p1, bookings: [] }, 'nl').info;
  assert.match(none, /Geen boekingen gekoppeld aan dit telefoonnummer\.[\s\S]*Even andere datums opzoeken/);
});

test('person card email (Rik, 2026-12-15): nearest booking with an email, mailto link, nowhere else', async () => {
  const { loadPerson } = await import('../lib/person.js');
  const { renderPerson } = await import('../lib/render.js');
  const { customerEmail, toRows } = await import('../lib/quinbook.js');
  assert.equal(customerEmail({ emailAddress: ' testa@example.test ' }), 'testa@example.test');
  assert.equal(customerEmail({ email: 'not-an-email' }), null);
  assert.equal(customerEmail({}), null);
  const date = new Date('2026-12-12T12:00:00Z');
  const history = async () => [{ kind: 'call', id: 'c', at: '2026-12-12T11:00:00Z', status: 'missed', number: '+31600000001' }];
  const quinbook = { bookingsForPhone: async () => [
    { room: 'vault', start: '2026-12-08T18:00:00', firstName: 'Testa', orderUrl: '#701', email: 'old@example.test' },
    { room: 'vault', start: '2026-12-20T19:00:00', firstName: 'Testa', orderUrl: '#702', email: 'testa@example.test' },
  ] };
  const p = await loadPerson('+31600000001', { date, quinbook, history });
  assert.equal(p.email, 'testa@example.test', 'nearest upcoming booking wins');
  assert.equal(p.bookings.some((b) => 'email' in b), false, 'email not carried on the booking list');
  const out = renderPerson(p, 'en');
  assert.match(out.info, /<div class="pc-mail"><a href="mailto:testa@example\.test" title="Send an email">testa@example\.test<\/a><\/div>/);
  assert.equal(out.historyCount, 1);
  const none = renderPerson({ ...p, email: null }, 'en');
  assert.doesNotMatch(none.info, /mailto:/);
  // Cards never show it: the row carries it for the person card, the page HTML does not.
  const rows = toRows({ iOrder: 1, serviceAt: '2026-12-12T19:00:00', customer: {} }, { customer: { firstName: 'Testa', phone1: '0031600000001', emailAddress: 'testa@example.test' }, items: [{ iEvent: 12770, quantity: 3, slotStart: '2026-12-12T19:00:00' }] }, '2026-12-12');
  assert.equal(rows[0].email, 'testa@example.test');
  const { renderMain } = await import('../lib/render.js');
  const { buildModel } = await import('../lib/view.js');
  const { resolveView } = await import('../lib/rooms.js');
  const html = renderMain(buildModel({ view: resolveView({ room: 'vault' }), now: '2026-12-12T18:00:00', today: '2026-12-12', tomorrowDate: '2026-12-13', hour: 18, bookings: rows, tomorrow: [], shifts: [], notices: [], settings: null }));
  assert.doesNotMatch(html, /example\.test/, 'no email on the room cards');
});

test('Quinbook list call: one retry on 500, then it succeeds; detail calls are not retried', async () => {
  let n = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith('/v1/auth/token')) return new Response(JSON.stringify({ access_token: 't', expires_in: 1800 }));
    n++;
    if (n === 1) return new Response('', { status: 500 });
    return new Response(JSON.stringify({ items: [] }));
  };
  const orig = console.error; console.error = () => {};
  try {
    const qb = createQuinbook({ env, fetchImpl, nowMs: () => 0 });
    const rows = await qb.bookingsInRange('2026-12-05', '2026-12-05');
    assert.deepEqual(rows, []); assert.equal(n, 2, 'retried once');
  } finally { console.error = orig; }
});

test('hotline names: near matched every number -> wide skipped; wide failure -> null (page keeps its names)', async () => {
  const { loadHotline } = await import('../lib/load.js');
  const { resolveView } = await import('../lib/rooms.js');
  const now = new Date();
  const local = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(d).replace(' ', 'T');
  const soon = local(new Date(now.getTime() + 3600e3));
  let ranged = 0;
  const missed = async () => [{ kind: 'call', id: 'a', at: now.toISOString(), number: CALLER, status: 'missed' }];
  const prev = process.env.HOST_DESK_NUMBERS; process.env.HOST_DESK_NUMBERS = '+31200000000';
  const orig = console.log; console.log = () => {};
  try {
    const nearQb = { bookingsForDate: async () => ({ rows: [{ room: 'vault', start: soon, firstName: 'Near', phone: '0031600000001' }] }), bookingsInRange: async () => { ranged++; return []; } };
    const m = await loadHotline(resolveView({ room: 'vault' }), { deps: { quinbook: nearQb, settings: async () => null, missed } });
    assert.equal(ranged, 0, 'wide skipped'); assert.equal(m.hotlineComplete, true); assert.equal(m.missed[0].firstName, 'Near');
    const failQb = { bookingsForDate: async () => ({ rows: [] }), bookingsInRange: async () => { ranged++; throw new Error('Quinbook GET /v2/order HTTP 500'); } };
    assert.equal(await loadHotline(resolveView({ room: 'vault' }), { deps: { quinbook: failQb, settings: async () => null, missed } }), null);
    assert.equal(ranged, 1);
    const nearOnly = await loadHotline(resolveView({ room: 'vault' }), { scope: 'near', deps: { quinbook: failQb, settings: async () => null, missed } });
    assert.equal(nearOnly.hotlineComplete, false, 'near did not match: the browser goes on to wide');
  } finally { console.log = orig; if (prev === undefined) delete process.env.HOST_DESK_NUMBERS; else process.env.HOST_DESK_NUMBERS = prev; }
});

test('hotline client: page memory only, reused while rows are unchanged, wide only when near is incomplete', async () => {
  const { renderPage } = await import('../lib/render.js');
  const { buildModel } = await import('../lib/view.js');
  const { resolveView } = await import('../lib/rooms.js');
  const page = renderPage(buildModel({ view: resolveView({ room: 'vault' }), now: '2026-12-16T15:00:00', today: '2026-12-16', tomorrowDate: '2026-12-17', hour: 15, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null }), 'room=vault');
  assert.match(page, /let hlMem=null;const HL_MAX=30\*60\*1000;/);
  assert.match(page, /if\(hlMem&&hlMem\.sig===sig&&Date\.now\(\)-hlMem\.at<HL_MAX\)\{hlPut\(hlMem\.html\);return;\}/);
  assert.match(page, /if\(scope==='wide'\|\|j\.complete\)\{hlMem=/);
  const script = page.slice(page.indexOf('let hlMem'), page.indexOf('hotlineNames();', page.indexOf('let hlMem')));
  assert.doesNotMatch(script, /localStorage|sessionStorage/);
});

test('Quinbook range: person card asks 11 at a time, background 6; identical lookups share one fetch', async () => {
  let open = 0, peak = 0, calls = 0;
  const fetchImpl = async (url) => {
    if (url.endsWith('/v1/auth/token')) return new Response(JSON.stringify({ access_token: 't', expires_in: 1800 }));
    calls++; open++; peak = Math.max(peak, open); await new Promise((r) => setTimeout(r, 2)); open--;
    return new Response(JSON.stringify({ items: [] }));
  };
  const orig = console.log; console.log = () => {};
  try {
    const qb = createQuinbook({ env, fetchImpl, nowMs: () => 0 });
    await Promise.all([qb.bookingsForPhone('+31600000001', '2026-12-05', '2026-12-26'), qb.bookingsForPhone('+31600000002', '2026-12-05', '2026-12-26')]);
    assert.equal(peak, 11, 'person card: 11 at a time'); assert.equal(calls, 22, 'two person cards, one shared fetch');
    const qb2 = createQuinbook({ env, fetchImpl, nowMs: () => 0 }); peak = 0;
    await qb2.bookingsInRange('2026-12-05', '2026-12-26');
    assert.equal(peak, 6, 'background: 6 at a time');
  } finally { console.log = orig; }
});
