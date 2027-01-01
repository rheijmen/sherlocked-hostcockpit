// Tomorrow panel on the room page (Rik, 2026-12-20). Fake names and numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildModel } from '../lib/view.js';
import { renderMain, renderPage, tomorrowList } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';

const D = '2026-12-20', T = '2026-12-21';
const g = (room, day, s, e, x = {}) => ({ id: `${room}${day}${s}`, room, start: `${day}T${s}:00`, end: `${day}T${e}:00`, firstName: 'Testa', phone: '+31 6 99990001', players: 4, language: 'en', note: null, unpaid: false, toPay: null, orderUrl: 'https://quinbook.com/seller/bookings/order/1', slotUrl: null, ...x });
const model = (tomorrow, extra = {}) => buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T12:00:00`, today: D, tomorrowDate: T, hour: 12, bookings: [g('vault', D, '14:00', '15:20')], tomorrow, shifts: [], notices: [], settings: null, ...extra });

test('tomorrow panel: all rows, date in the label, count on the toggle, collapsed by default, no phone at all', () => {
  const tm = ['10:00', '11:30', '13:00', '14:30', '16:00'].map((s, i) => g('vault', T, s, s, { firstName: `Guest${i}`, phone: `+31 6 9999000${i}`, note: i === 1 ? 'Call 06 12345678 if late' : null }));
  const html = renderMain(model([...tm, g('architect', T, '10:00', '11:00')]));
  assert.match(html, /<div class="today-box">/);
  assert.match(html, /Tomorrow · <span class="tm-date">Mon 21 Dec<\/span>/);
  assert.match(html, /data-tm-toggle="vault" data-n="5" aria-expanded="false">Show tomorrow \(5\)<\/button>/);
  const box = html.slice(html.indexOf('data-tm-box="vault"'), html.indexOf('</section>', html.indexOf('data-tm-box="vault"')));
  assert.match(box, /^data-tm-box="vault" hidden>/, 'collapsed by default');
  assert.equal((box.match(/class="game small dim tomorrow"/g) || []).length, 5, 'all of tomorrow, not two');
  assert.doesNotMatch(box, /99990|12345678|class="phone"|data-phone|g-open/, 'no phone number and no person modal on tomorrow rows');
  assert.match(box, /\(number hidden\) if late/);
  assert.match(box, /Open in Quinbook/);
  const nl = renderMain(model(tm, { lang: 'nl' }));
  assert.match(nl, /Morgen · <span class="tm-date">ma 21 dec<\/span>/); assert.match(nl, /Toon morgen \(5\)/);
});

test('tomorrow panel: free slots merged when fetched, empty state, handover envelope still in the row, toggle survives refresh', () => {
  const html = tomorrowList([g('vault', T, '10:00', '11:20')], [{ room: 'vault', start: `${T}T10:00:00`, url: '#a' }, { room: 'vault', start: `${T}T12:00:00`, url: '#b' }]);
  assert.equal((html.match(/class="game free"/g) || []).length, 1, 'free slot at a booked time is dropped');
  assert.ok(html.indexOf('10:00') < html.indexOf('12:00'));
  assert.match(tomorrowList([], []), /No bookings tomorrow/);
  const m = model([], { shifts: [{ room: 'vault', firstName: 'Sanne', date: T, start: `${T}T10:00:00`, end: `${T}T18:00:00` }] });
  m.handover = true;
  const page = renderPage(m, 'room=vault');
  assert.match(page, /<div class="tm-row"><div class="label">Tomorrow · <span class="tm-date">Mon 21 Dec<\/span> <span class="ho-who">· Host: <b>Sanne<\/b> 10:00<\/span><button type="button" class="ho-btn"/);
  assert.match(page, /m\.replaceChildren\(tp\.content\);tmReapply\(\);/, 'open state re-applied after the 5-min refresh');
  assert.match(page, /part=tomorrow&tmroom=/);
  assert.doesNotMatch(page, /localStorage\.setItem\('tm/);
});

test('/api/view part=tomorrow: one room, phone-free html, free slots from one call', async () => {
  const { tomorrowPanel } = await import('../lib/load.js');
  let slotCalls = [];
  const qb = { bookingsForDate: async () => ({ rows: [g('vault', T, '10:00', '11:00'), g('architect', T, '10:00', '11:00')] }),
    freeSlotsForDate: async (d, rooms) => { slotCalls.push([d, rooms]); return [{ room: 'vault', start: `${T}T12:00:00`, url: '#' }]; } };
  const html = await tomorrowPanel(resolveView({ room: 'vault' }), 'vault', { date: new Date('2026-12-20T12:00:00Z'), deps: { quinbook: qb, settings: async () => null } });
  assert.deepEqual(slotCalls, [[T, ['vault']]]);
  assert.equal((html.match(/class="game small dim tomorrow"/g) || []).length, 1);
  assert.match(html, /class="game free"/);
  assert.doesNotMatch(html, /99990/);
  assert.equal(await tomorrowPanel(resolveView({ room: 'vault' }), 'lobby', { deps: { quinbook: qb } }), null);
});

test('tomorrow panel client: refresh drops the cached list and refetches; late answers cannot overwrite newer content', () => {
  const page = renderPage(model([g('vault', T, '10:00', '11:00')]), 'room=vault');
  assert.match(page, /function tmReapply\(\)\{for\(const k of Object\.keys\(tmFull\)\)delete tmFull\[k\];tmOpen\.forEach\(id=>\{tmApply\(id\);tmFetch\(id\);\}\);\}/);
  assert.match(page, /const s=tmSeq\[id\]=\(tmSeq\[id\]\|\|0\)\+1;/);
  assert.match(page, /if\(tmSeq\[id\]!==s\)return;/, 'stale fetch ignored');
  assert.match(page, /if\(html&&tmOpen\.has\(id\)\)\{tmFull\[id\]=html;b2\.innerHTML=html;\}/, 'failed fetch keeps the booked rows');
  assert.match(page, /g\.textContent=on\?L\.tmHide:f\(L\.tmShow,\{n:g\.dataset\.n\}\)/, 'count comes back when closed');
});
