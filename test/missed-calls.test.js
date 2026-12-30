// Missed calls (element 14). Fake numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryKv } from '../lib/kv.js';
import { ingestVoysEvent, listMissed, handleVoysWebhook, ipInCidrs, safeEqual } from '../lib/missed-calls.js';
import { normalisePhone, bookingsForCaller } from '../lib/phone.js';
import { buildModel, missedCalls } from '../lib/view.js';
import { renderMain } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';

const DESK = '+31200000000';
const CALLER = '+31600000001';
const NOW = Date.parse('2026-12-12T13:00:00Z');
const ev = (id, status, extra = {}) => ({
  call_id: id, timestamp: '2026-12-12T12:41:25+00:00', status, direction: 'inbound',
  caller: { number: CALLER, name: 'Some Name' }, destination: { number: DESK }, ...extra,
});
async function run(kv, ...events) { const out = []; for (const e of events) out.push(await ingestVoysEvent(e, { kv, desks: [DESK] })); return out; }

test('normalisePhone handles Quinbook, Voys and local formats', () => {
  assert.equal(normalisePhone('0031600000001'), CALLER);
  assert.equal(normalisePhone('+31 6 00000001'), CALLER);
  assert.equal(normalisePhone('0600000001'), CALLER);
  assert.equal(normalisePhone('600000001'), CALLER);
  assert.equal(normalisePhone(''), null);
  assert.equal(normalisePhone('anonymous'), null);
});

test('rule: no in-progress = missed, whatever the reason', async () => {
  const kv = createMemoryKv({ now: () => NOW });
  await run(kv, ev('a', 'created'), ev('a', 'ringing'), ev('a', 'ringing'), ev('a', 'ended', { reason: 'completed' })); // voicemail / closed message
  await run(kv, ev('b', 'ringing', { caller: { number: '+31600000002' } }), ev('b', 'ended', { reason: 'Cancelled', caller: { number: '+31600000002' } })); // hung up while ringing
  await run(kv, ev('c', 'ringing', { caller: { number: '+31600000003' } }), ev('c', 'ended', { reason: 'no answer', caller: { number: '+31600000003' } }));
  const list = await listMissed({ kv, now: NOW });
  assert.deepEqual(list.map((m) => m.id).sort(), ['a', 'b', 'c']);
  assert.ok(list.every((m) => m.status === 'missed'));
  assert.deepEqual(Object.keys(list[0]).sort(), ['at', 'id', 'kind', 'number', 'reason', 'status'], 'minimal record: no name, no target');
  assert.equal(list.find((m) => m.id === 'b').reason, 'cancelled');
});

test('answered calls, slow pickups and transfers are stored as answered, not who answered', async () => {
  const kv = createMemoryKv({ now: () => NOW });
  const v = await run(kv, ev('a', 'created'), ev('a', 'ringing'), ev('a', 'ringing'), ev('a', 'in-progress'), ev('a', 'cold-transfer'), ev('a', 'ended', { reason: 'no-answer' }));
  assert.equal(v.at(-1), 'answered');
  const [a] = await listMissed({ kv, now: NOW });
  assert.equal(a.status, 'answered');
  assert.ok(!JSON.stringify(a).includes('target'));
  assert.equal(await kv.get('vcall:a'), null, 'call state removed once ended');
});

test('other numbers, outbound and other events are dropped unstored', async () => {
  const kv = createMemoryKv({ now: () => NOW });
  const v = await run(kv,
    ev('x', 'ringing', { destination: { number: '+31209999999' } }),
    ev('x', 'ended', { reason: 'busy', destination: { number: '+31209999999' } }),
    ev('y', 'ended', { reason: 'no-answer', direction: 'outbound' }),
    { call_id: 'z', status: 'recording_created', recording_url: 'https://example.invalid/r' },
    null);
  assert.deepEqual(v, ['ignored:not-desk', 'ignored:not-desk', 'ignored:not-desk', 'ignored:recording-created', 'ignored:shape']);
  assert.equal(await kv.get('vcall:x'), null);
  assert.deepEqual(await listMissed({ kv, now: NOW }), []);
});

test('withheld caller is stored without a number', async () => {
  const kv = createMemoryKv({ now: () => NOW });
  await run(kv, ev('w', 'ringing', { caller: { number: null, name: null } }), ev('w', 'ended', { reason: 'cancelled', caller: { number: null, name: null } }));
  const [m] = await listMissed({ kv, now: NOW });
  assert.equal(m.number, null);
});

test('a callback from the same number that is answered keeps both rows and marks the missed one', async () => {
  const kv = createMemoryKv({ now: () => NOW });
  await run(kv, ev('m1', 'ringing', { timestamp: '2026-12-12T12:00:00+00:00' }), ev('m1', 'ended', { reason: 'cancelled', timestamp: '2026-12-12T12:00:00+00:00' }), ev('o', 'ringing', { caller: { number: '+31600000009' } }), ev('o', 'ended', { reason: 'cancelled', caller: { number: '+31600000009' } }));
  const v = await run(kv, ev('m2', 'ringing', { caller: { number: '0600000001' } }), ev('m2', 'in-progress', { caller: { number: '0600000001' } }), ev('m2', 'ended', { reason: 'completed', caller: { number: '0600000001' } }));
  assert.equal(v[2], 'answered:called-back-1');
  const list = await listMissed({ kv, now: NOW });
  assert.equal(list.length, 3);
  assert.equal(list.find((m) => m.id === 'm1').calledBack, true);
  assert.equal(list.find((m) => m.id === 'o').calledBack, undefined);
});

test('records expire after 48 h; the list shows the last 24 h', async () => {
  let t = NOW;
  const kv = createMemoryKv({ now: () => t });
  await run(kv, ev('old', 'ringing'), ev('old', 'ended', { reason: 'cancelled' }));
  t = NOW + 30 * 3600e3;
  assert.deepEqual(await listMissed({ kv, now: t }), [], 'older than 24 h is not shown');
  t = NOW + 49 * 3600e3;
  assert.equal(await kv.get('hl:call:old'), null, 'gone after 48 h');
  await listMissed({ kv, now: t });
  assert.deepEqual(await kv.zrange('hl:index'), [], 'index cleaned up');
});

test('source range and secret checks', () => {
  assert.equal(ipInCidrs('195.35.114.7', ['195.35.114.0/23']), true);
  assert.equal(ipInCidrs('195.35.115.250', ['195.35.114.0/23']), true);
  assert.equal(ipInCidrs('195.35.116.1', ['195.35.114.0/23']), false);
  assert.equal(ipInCidrs('::ffff:195.35.114.9', ['195.35.114.0/23']), true);
  assert.equal(ipInCidrs('', ['195.35.114.0/23']), false);
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('', ''), false);
});

test('webhook: secret path, Voys source IP, POST only; logs carry no numbers', async () => {
  const secret = 'x'.repeat(32);
  const env = { VOYS_WEBHOOK_SECRET: secret, HOST_DESK_NUMBERS: '020 000 0000' };
  const kv = createMemoryKv({ now: () => NOW });
  const req = (path, body, method = 'POST') => new Request(`https://cockpit.test/api/voys/${path}`, { method, body: method === 'POST' ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } });
  const logs = []; const orig = console.log; console.log = (s) => logs.push(String(s));
  try {
    assert.equal((await handleVoysWebhook(req('wrong', ev('a', 'ended')), { env, ip: '195.35.114.7', kv })).status, 404);
    assert.equal((await handleVoysWebhook(req(secret, ev('a', 'ended')), { env, ip: '203.0.113.5', kv })).status, 403);
    assert.equal((await handleVoysWebhook(req(secret, null, 'GET'), { env, ip: '195.35.114.7', kv })).status, 405);
    assert.equal((await handleVoysWebhook(req(secret, ev('a', 'ended')), { env: { HOST_DESK_NUMBERS: DESK }, ip: '195.35.114.7', kv })).status, 503);
    await handleVoysWebhook(req(secret, ev('a', 'ringing')), { env, ip: '195.35.114.7', kv });
    const ok = await handleVoysWebhook(req(secret, ev('a', 'ended', { reason: 'cancelled' })), { env, ip: '195.35.114.7', kv });
    assert.equal(ok.status, 200);
  } finally { console.log = orig; }
  assert.equal((await listMissed({ kv, now: NOW })).length, 1, 'desk number from env, spaces allowed');
  assert.ok(logs.some((l) => l.includes('"bad_secret"')) && logs.some((l) => l.includes('"source_ip"')));
  assert.ok(logs.every((l) => !/\d{6,}/.test(l) && !l.includes('@')), 'no numbers or e-mails in logs');
});

const D = '2026-12-12';
const g = (room, s, extra = {}) => ({ id: `${room}${s}`, room, start: `${D}T${s}:00`, end: `${D}T${s}:00`, firstName: 'Testa', phone: '+31 6 00000001', players: 4, language: 'nl', note: null, ...extra });

test('matching: all of today\'s bookings for the number, several rooms allowed', () => {
  const rows = [g('vault', '18:00'), g('alchemist', '20:00'), g('architect', '19:00', { phone: '+31 6 00000002' })];
  assert.deepEqual(bookingsForCaller(rows, CALLER).map((r) => r.room), ['vault', 'alchemist']);
  const [m] = missedCalls([{ callId: 'a', at: '2026-12-12T12:41:25+00:00', number: CALLER, reason: 'cancelled' }], rows, D);
  assert.equal(m.at, '2026-12-12T13:41:25', 'Amsterdam local time');
  assert.equal(m.today, true);
  assert.deepEqual(m.matches.map((x) => `${x.firstName} ${x.roomShort}`), ['Testa Vault', 'Testa Alchemist']);
  assert.equal(missedCalls(undefined, rows, D), undefined);
  assert.equal(missedCalls(null, rows, D), null);
});

test('hotline card: names instead of numbers, withheld without voicemail hidden, rooms on one line, pages', () => {
  const view = resolveView({ room: 'vault' });
  const base = { view, now: `${D}T14:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 14, bookings: [g('vault', '18:00')], tomorrow: [], shifts: [], notices: [], settings: null };
  const html = (missed, lang, known = null) => renderMain(buildModel({ ...base, missed, lang, known }));
  assert.doesNotMatch(html(undefined), /id="missed-calls"/, 'feature off without desk numbers');
  assert.match(html([]), /No calls in the last 24 hours/);
  assert.match(html(null), /Hotline not available/);
  const calls = [
    { kind: 'call', id: 'a', at: '2026-12-12T12:41:25+00:00', number: CALLER, status: 'missed', reason: 'cancelled' },
    { kind: 'call', id: 'b', at: '2026-12-11T21:15:00+00:00', number: null, status: 'missed', reason: 'completed' },
    { kind: 'call', id: 'c', at: '2026-12-12T11:00:00+00:00', number: '+31600000005', status: 'answered', reason: 'completed' },
    { kind: 'voicemail', id: 'v', at: '2026-12-12T10:00:00+00:00', number: null, transcript: 'Hi, we are running late.\nSee you soon' },
    { kind: 'call', id: 'd', at: '2026-12-11T21:00:00+00:00', number: '+31600000007', status: 'missed', reason: 'completed', calledBack: true },
  ];
  const known = [
    { room: 'architect', start: '2026-12-20T19:00:00', firstName: 'Bo', phone: '0031600000007' },
    { room: 'alchemist', start: '2026-12-20T20:30:00', firstName: 'Bo', phone: '0031600000007' },
    { room: 'vault', start: '2026-12-05T20:00:00', firstName: 'Bo', phone: '0031600000007' },
  ];
  const page = html(calls, 'en', known);
  assert.match(page, /<div class="mc-ic"> <span class="st-ic st-missed" role="img" aria-label="We missed this call"/, "icon first, in its own column");
  assert.match(page, />Testa<\/button> <span class="lang st-word">/, "known today: first name, not the number");
  assert.match(page, /<span class="mc-date">today<\/span> · Vault 18:00/);
  assert.match(page, /<span class="st-ic st-missed called-back" role="img" aria-label="We missed this call · we called back"[\s\S]*?>Bo<\/button>/);
  assert.match(page, /<span class="mc-date">20-12<\/span> · Architect 19:00 · Alchemist 20:30/, 'next booking day, rooms on one line');
  assert.match(page, /<span class="st-ic st-answered" role="img" aria-label="We answered"[\s\S]*?>\+31 6 00000005<\/button>/, 'unknown number stays a number');
  assert.equal((page.match(/Unknown number/g) || []).length, 1, 'withheld without voicemail is hidden');
  assert.match(page, /<span class="st-ic st-voicemail" title="Read voicemail"[\s\S]*?Unknown number<\/span> <span class="lang st-word">VOICEMAIL<\/span><\/div><div class="mc-vm">“Hi, we are running late.”/);
  assert.match(page, /st-ic st-missed called-back"[\s\S]*?<span class="lang st-word">CALLED BACK<\/span>/, 'one-word chip like the EN label');
  assert.match(page, /<span class="lang st-word">MISSED<\/span>/);
  assert.match(page, /data-person="\+31600000001"/, 'name opens the person card');
  assert.match(page, /class="mc-list" data-paged="4">/, "hotline list is static: paging by the user only");
  assert.doesNotMatch(page, /data-auto=/);
  assert.match(page, /data-pager hidden/);
  assert.match(page, /yesterday<\/span>22:00/);
  assert.match(html([{ kind: 'voicemail', id: 'b', at: '2026-12-12T09:00:00+00:00', number: null, transcript: 'x' }], 'nl'), /Hostdesk-hotline<\/h3>[\s\S]*Onbekend nummer/);
});


test('call tab: tel: QR content is E.164 without spaces', async () => {
  const { telUri } = await import('../lib/phone.js');
  assert.equal(telUri('+31 6 12345678'), 'tel:+31612345678');
  assert.equal(telUri('+31 (0)6 1234 5678'), 'tel:+31612345678');
  assert.equal(telUri('0031612345678'), 'tel:+31612345678');
  assert.equal(telUri('06-12345678'), 'tel:+31612345678');
  assert.equal(telUri('+49 151 2345678'), 'tel:+491512345678');
  assert.equal(telUri(''), '');
  const view = resolveView({ room: 'vault' });
  const { renderPage } = await import('../lib/render.js');
  const page = renderPage(buildModel({ view, now: `${D}T14:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 14, bookings: [g('vault', '18:00')], tomorrow: [], shifts: [], notices: [], settings: null }), 'room=vault');
  assert.match(page, /role="tab" id="tel-tab-msg"[^>]*aria-selected="true"/);
  assert.match(page, /id="tel-tab-msg"[^>]*>Send message<\/button><button[^>]*id="tel-tab-call"[^>]*>Call now<\/button><button[^>]*id="tel-tab-hist"[^>]*>Call history</, 'tab order: Send message | Call now | Call history (Rik, 2026-12-12)');
  assert.match(page, /id="tel-pane-call" role="tabpanel"[^>]*hidden/);
  assert.match(page, /function telUri\(p\)/, 'same function inlined in the page script');
  const nl = renderPage(buildModel({ view, now: `${D}T14:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 14, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null, lang: 'nl' }), 'room=vault');
  assert.match(nl, />Bericht sturen<\/button>.*>Nu bellen<\/button>.*>Belgeschiedenis</s);
  assert.match(nl, /Scan met de desktelefoon: het belscherm opent met het nummer van \{name\}/);
});

test('hotline card: title with the desk number in Dutch format, above On call', async () => {
  const { formatNlNational } = await import('../lib/phone.js');
  assert.equal(formatNlNational('+31202616433'), '020 261 6433');
  assert.equal(formatNlNational('0031101234567'), '010 123 4567');
  assert.equal(formatNlNational('+31612345678'), '06 1234 5678');
  assert.equal(formatNlNational('+31223123456'), '0223 123 456');
  assert.equal(formatNlNational('+4915112345678'), '+4915112345678');
  const view = resolveView({ room: 'vault' });
  const base = { view, now: `${D}T14:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 14, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null, missed: [] };
  const en = renderMain(buildModel({ ...base, hotline: '+31200000000' }));
  assert.match(en, /<h3>Host desk hotline <span class="hotline-num">· 020 000 0000<\/span><\/h3>/);
  assert.ok(en.indexOf('id="missed-calls"') < en.indexOf('>On call<'), 'card sits above On call');
  assert.ok(en.lastIndexOf('class="panel room-card') < en.indexOf('id="missed-calls"'), 'card sits under the room cards');
  assert.match(renderMain(buildModel({ ...base, hotline: null })), /<h3>Host desk hotline<\/h3>/);
  assert.match(renderMain(buildModel({ ...base, hotline: '+31200000000', lang: 'nl' })), /<h3>Hostdesk-hotline <span class="hotline-num">· 020 000 0000/);
});

test('outgoing call from the desk: stored as "we called back" and marks the earlier missed call', async () => {
  const kv = createMemoryKv({ now: () => NOW });
  await run(kv, ev('m1', 'ringing', { timestamp: '2026-12-12T12:00:00+00:00' }), ev('m1', 'ended', { reason: 'cancelled', timestamp: '2026-12-12T12:00:00+00:00' }));
  const out = (status, extra = {}) => ({ call_id: 'o1', timestamp: '2026-12-12T12:30:00+00:00', status, direction: 'outbound', caller: { number: DESK }, destination: { number: '0600000001' }, ...extra });
  const v = await run(kv, out('created'), out('in-progress'), out('ended', { reason: 'completed' }));
  assert.equal(v[2], 'outgoing:called-back-1');
  const list = await listMissed({ kv, now: NOW });
  const o = list.find((e) => e.id === 'o1');
  assert.equal(o.status, 'outgoing');
  assert.equal(o.number, CALLER);
  assert.equal(list.find((e) => e.id === 'm1').calledBack, true);
  const other = await run(kv, { ...out('ended'), call_id: 'o2', caller: { number: '+31209999999' } });
  assert.deepEqual(other, ['ignored:not-desk'], 'outbound calls from other numbers are dropped');
  const html = renderMain(buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T14:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 14, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null, missed: list }));
  assert.match(html, /st-ic st-outgoing" role="img" aria-label="We called back"/);
});

test('calls that never rang a phone (IVR announcement, out of hours) are not stored', async () => {
  const kv = createMemoryKv({ now: () => NOW });
  const v = await run(kv, ev('ivr', 'created'), ev('ivr', 'ended', { reason: 'completed' }));
  assert.equal(v[1], 'ignored:never-rang');
  assert.deepEqual(await listMissed({ kv, now: NOW }), []);
  assert.equal(await kv.get('vcall:ivr'), null, 'call state removed too');
  const w = await run(kv, ev('rang', 'created'), ev('rang', 'ringing'), ev('rang', 'ended', { reason: 'cancelled' }));
  assert.equal(w[2], 'missed', 'rang at least once and nobody answered: missed');
});
