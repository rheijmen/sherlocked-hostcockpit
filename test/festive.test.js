// Holiday periods (Christmas 2026-12-24; New Year's Eve and New Year, Rik 2026-12-26). Amsterdam time, end exclusive.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isFestive, festiveFor, countdownText, flakes, BURSTS, FW_CYCLE_S, XMAS_MESSAGE, FEST_CSS, PERIODS, LAST_UNTIL } from '../lib/festive.js';
import { buildModel } from '../lib/view.js';
import { renderPage, renderMain } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';
import { demoDeps, demoAllowed, POLLED_DEMOS } from '../lib/demo.js';

// Amsterdam is UTC+1 in winter: local hh:mm = UTC + 1 h.
const at = (utc) => festiveFor(new Date(utc));
const id = (utc) => at(utc).period?.id || null;

test('Christmas window unchanged: 24 Dec 00:00 up to 27 Dec 00:00', () => {
  assert.equal(id('2026-12-23T22:59:59Z'), null);
  assert.equal(id('2026-12-23T23:00:00Z'), 'xmas');
  assert.equal(id('2026-12-26T22:59:59Z'), 'xmas');
  assert.equal(id('2026-12-26T23:00:00Z'), null);
  assert.equal(PERIODS[0].line, XMAS_MESSAGE);
  assert.equal(XMAS_MESSAGE, 'Merry Christmas and happy holidays, everyone.');
});

test('New Year edges: 30 Dec 23:59, 31 Dec 00:00, 1 Jan 00:00, 3 Jan 23:59, 4 Jan 00:00; nothing 27-30 Dec', () => {
  for (const d of ['2026-12-27T11:00:00Z', '2026-12-28T11:00:00Z', '2026-12-29T11:00:00Z', '2026-12-30T22:59:00Z']) assert.equal(id(d), null, d);
  assert.equal(id('2026-12-30T23:00:00Z'), 'nye', '31 Dec 00:00');
  assert.equal(id('2026-12-31T22:59:59Z'), 'nye', '31 Dec 23:59:59');
  assert.equal(id('2026-12-31T23:00:00Z'), 'newyear', '1 Jan 00:00');
  assert.equal(id('2027-01-03T22:59:00Z'), 'newyear', '3 Jan 23:59');
  assert.equal(id('2027-01-03T23:00:00Z'), null, '4 Jan 00:00');
  assert.equal(isFestive(new Date('2027-01-02T12:00:00Z')), true);
});

test('script ships until the last period ends, then nothing at all', () => {
  assert.equal(LAST_UNTIL, '2027-01-04');
  assert.equal(at('2026-12-28T12:00:00Z').ship, true, 'between periods: script and hidden layers, no line');
  assert.equal(at('2027-01-03T23:00:00Z').ship, false);
});

test('texts exactly as given', () => {
  assert.equal(PERIODS[1].line, "Happy New Year's Eve, everyone.");
  assert.equal(PERIODS[2].line, 'Happy New Year, everyone. We wish you a healthy and happy 2027.');
  assert.equal(PERIODS[1].toggle, 'Animation on/off'); assert.equal(PERIODS[0].toggle, 'Snow on/off');
});

test('countdown to the Amsterdam midnight, whole minutes', () => {
  assert.equal(countdownText(18, 48), '2027 starts in 5 h 12 min');
  assert.equal(countdownText(0, 0), '2027 starts in 24 h');
  assert.equal(countdownText(23, 0), '2027 starts in 1 h');
  assert.equal(countdownText(23, 1), '2027 starts in 59 min');
  assert.equal(countdownText(23, 59), '2027 starts in 1 min', 'last minute');
});

const model = (festive, now = '2026-12-31T18:48:00') => {
  const m = buildModel({ view: resolveView({ room: 'vault' }), now, today: now.slice(0, 10), tomorrowDate: '2027-01-01', hour: 18, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null });
  m.festive = festive;
  return m;
};

test('page on New Year\'s Eve: line, countdown, fireworks shipped, Animation toggle; layers outside #main', () => {
  const f = festiveFor(new Date('2026-12-31T17:48:00Z'));
  const html = renderPage(model(f), 'room=vault');
  assert.ok(html.includes('<div class="fest-msg"><div class="fest-line">Happy New Year&#39;s Eve, everyone.</div>') || html.includes('<div class="fest-msg"><div class="fest-line">Happy New Year\'s Eve, everyone.</div>'));
  assert.match(html, /<div class="fest-count">2027 starts in 5 h 12 min<\/div>/);
  assert.match(html, /<div class="fireworks fx" id="fireworks" aria-hidden="true">(<div class="fw-burst"[^>]*>(<i style="--a:\d+deg;--k:[\d.]+"><\/i>){12}<\/div>){6}<\/div>/);
  assert.match(html, /<span class="tg-label">Animation on\/off<\/span>/);
  assert.ok(html.indexOf('id="fireworks"') > html.indexOf('</main>'));
  assert.ok(renderMain(model(f)).includes('fest-msg'), 'line survives a refresh');
});

test('page on New Year: line, no countdown; Christmas: snow toggle; between: no line, hidden toggle', () => {
  const ny = renderPage(model(festiveFor(new Date('2027-01-01T11:00:00Z')), '2027-01-01T12:00:00'), 'room=vault');
  assert.match(ny, /<div class="fest-line">Happy New Year, everyone\. We wish you a healthy and happy 2027\.<\/div><div class="fest-count" hidden><\/div>/);
  const xm = renderPage(model(festiveFor(new Date('2026-12-25T11:00:00Z')), '2026-12-25T12:00:00'), 'room=vault');
  assert.match(xm, /<div class="fest-line">Merry Christmas and happy holidays, everyone\.<\/div>/);
  assert.match(xm, /<span class="tg-label">Snow on\/off<\/span>/);
  const mid = renderPage(model(festiveFor(new Date('2026-12-28T11:00:00Z')), '2026-12-28T12:00:00'), 'room=vault');
  assert.doesNotMatch(mid, /<div class="fest-msg"><div class="fest-line">[^<]/, 'no line between periods');
  assert.match(mid, /<span class="fest-tg" hidden>/);
  const after = renderPage(model(festiveFor(new Date('2027-01-05T11:00:00Z')), '2027-01-05T12:00:00'), 'room=vault');
  for (const s of ['<div class="fest-msg">', 'id="snow"', 'id="fireworks"', 'id="snow-toggle"']) assert.ok(!after.includes(s), s);
});

test('animation rules: no pointer events, under dialogs, hidden on ringing, toggle and reduced motion; one burst at a time', () => {
  assert.match(FEST_CSS, /\.fx\{display:none;position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:15\}/);
  assert.match(FEST_CSS, /\.snow-off \.fx,body\.ringing \.fx\{display:none!important\}/);
  assert.match(FEST_CSS, /prefers-reduced-motion: reduce\)\{\.fx\{display:none!important\}/);
  assert.equal(flakes().length, 36);
  const gap = FW_CYCLE_S / BURSTS.length;
  const visible = (13 / 100) * FW_CYCLE_S; // fwfade ends at 13%
  assert.ok(gap >= 4 && gap <= 6, 'one burst every 4-6 s');
  assert.ok(visible < gap, 'a burst is gone before the next starts');
  assert.match(FEST_CSS, /@keyframes fwfade\{0%\{opacity:0\}3%\{opacity:\.7\}/, 'max opacity .7, fade-in over 0.9 s');
});

test('demos: previews only, polled; snow keeps working', async () => {
  for (const d of ['snow', 'nye', 'newyear']) { assert.deepEqual(await demoDeps(d), { festDemo: d }); assert.ok(POLLED_DEMOS.includes(d)); }
  assert.equal(festiveFor(new Date('2027-03-01T12:00:00Z'), 'nye').period.id, 'nye');
  assert.equal(festiveFor(new Date('2027-03-01T12:00:00Z'), 'snow').period.id, 'xmas');
  assert.equal(demoAllowed({ VERCEL_ENV: 'production' }), false);
});
