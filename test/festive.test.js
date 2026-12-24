// Christmas snow and message (Rik, 2026-12-24). Window in Amsterdam time, demo previews only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isFestive, flakes, XMAS_MESSAGE, SNOW_CSS } from '../lib/festive.js';
import { buildModel } from '../lib/view.js';
import { renderPage, renderMain } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';
import { demoDeps, demoAllowed, POLLED_DEMOS } from '../lib/demo.js';

test('window: 24 Dec 00:00 up to 27 Dec 00:00, Europe/Amsterdam (UTC+1 in December)', () => {
  assert.equal(isFestive(new Date('2026-12-23T22:59:59Z')), false, '23 Dec 23:59:59 Amsterdam');
  assert.equal(isFestive(new Date('2026-12-23T23:00:00Z')), true, '24 Dec 00:00 Amsterdam');
  assert.equal(isFestive(new Date('2026-12-26T22:59:59Z')), true, '26 Dec 23:59:59 Amsterdam');
  assert.equal(isFestive(new Date('2026-12-26T23:00:00Z')), false, '27 Dec 00:00 Amsterdam');
  assert.equal(isFestive(new Date('2027-12-25T12:00:00Z')), false, 'not next year by itself');
});

const D = '2026-12-24';
const model = (festive) => {
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T13:00:00`, today: D, tomorrowDate: '2026-12-25', hour: 13, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null });
  m.festive = festive;
  return m;
};

test('page: message, snow layer and toggle only when festive; outside #main; nothing when not', () => {
  const on = renderPage(model(true), 'room=vault');
  assert.ok(on.includes(`<div class="xmas-msg">${XMAS_MESSAGE}</div>`));
  assert.match(on, /<div class="snow" id="snow" aria-hidden="true">(<i style="[^"]+"><\/i>){36}<\/div>/);
  assert.match(on, /id="snow-toggle"[^>]*title="Snow on\/off"/);
  assert.ok(on.indexOf('id="snow"') > on.indexOf('</main>'), 'snow is outside the part a refresh replaces');
  assert.match(on, /until="2026-12-27"/, 'removes itself after Boxing Day on a page left open');
  assert.ok(renderMain(model(true)).includes('xmas-msg'), 'message survives a refresh');
  const off = renderPage(model(false), 'room=vault');
  for (const s of ['<div class="xmas-msg"', 'id="snow"', 'id="snow-toggle"']) assert.ok(!off.includes(s), s);
  assert.match(renderPage(model('demo'), 'room=vault'), /until=""/, 'demo never expires');
});

test('snow: no pointer events, under dialogs and panels, hidden on ringing, toggle and reduced motion', () => {
  assert.match(SNOW_CSS, /\.snow\{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:15\}/);
  assert.match(SNOW_CSS, /\.snow-off \.snow,body\.ringing \.snow\{display:none\}/);
  assert.match(SNOW_CSS, /prefers-reduced-motion: reduce\)\{\.snow\{display:none\}/);
  assert.equal(flakes().length, 36);
});

test('?demo=snow: previews only, polled', async () => {
  assert.deepEqual(await demoDeps('snow'), { snowDemo: true });
  assert.ok(POLLED_DEMOS.includes('snow'));
  assert.equal(demoAllowed({ VERCEL_ENV: 'production' }), false);
});
