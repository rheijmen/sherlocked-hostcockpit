// Confetti behind the dialog for the new-review line in the notices bar (Rik, 2026-12-29).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFETTI_CSS, confettiClient, CONFETTI_COLOURS } from '../lib/confetti.js';
import { buildModel } from '../lib/view.js';
import { renderPage } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';
import { reviewNotice, demoReviews } from '../lib/reviews.js';
import { ROOMS } from '../lib/rooms.js';

const D = '2026-12-29', now = new Date('2026-12-29T14:00:00Z');
const page = (notices, handover = false) => {
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T15:00:00`, today: D, tomorrowDate: '2026-12-30', hour: 15, bookings: [], tomorrow: [], shifts: [], notices, settings: null });
  m.handover = handover;
  return renderPage(m, 'room=vault');
};

test('only the review notice carries the marker', () => {
  const rv = reviewNotice(demoReviews(now), now, 'en');
  const plain = { id: 'ntc_X', text: 'Lock 3', priority: 'normal', rooms: [], detail: { body: 'Spare key.', url: '' } };
  const ho = { id: 'handover', text: 'Note', priority: 'normal', rooms: [], detail: { body: 'All set.', url: '' } };
  const html = page([rv, plain, ho], true);
  assert.equal((html.match(/data-confetti="1"/g) || []).length, 1);
  assert.match(html, /data-detail-title="New 5-star review[^>]*data-confetti="1"/);
  assert.doesNotMatch(html, /data-handover="1"[^>]*data-confetti|data-confetti="1"[^>]*data-handover/);
  assert.doesNotMatch(page([plain]), /data-confetti="1"/);
});

test('script: skips without popover, reduced motion, animation off, ringing; ends on close and after the burst', () => {
  const js = confettiClient();
  assert.match(js, /el\.dataset\.confetti!=='1'/);
  assert.match(js, /hasOwnProperty\('popover'\)\)return false/);
  assert.match(js, /prefers-reduced-motion: reduce\)'\)\.matches\)return false/);
  assert.match(js, /localStorage\.getItem\('cockpit-snow'\)==='off'\)return false/);
  assert.match(js, /classList\.contains\('ringing'\)\)return false/);
  assert.match(js, /setTimeout\(cfEnd,1200\)/);
  const html = page([]);
  assert.ok(html.includes("nd.addEventListener('close',()=>cfEnd())"));
  assert.ok(html.includes('cfStart(el,nd);nd.showModal();'), 'layer opens before the dialog, so it sits under it');
});

test('css: no pointer events, transform/opacity only, room colours, hidden on ringing and reduced motion', () => {
  assert.match(CONFETTI_CSS, /\.cf-layer\{[^}]*pointer-events:none/);
  assert.match(CONFETTI_CSS, /dialog\.msg\.cf-open::backdrop\{background:transparent\}/);
  assert.match(CONFETTI_CSS, /body\.ringing \.cf-layer i\{display:none\}/);
  assert.match(CONFETTI_CSS, /prefers-reduced-motion: reduce\)\{\.cf-layer i\{display:none\}/);
  for (const r of ['vault', 'architect', 'alchemist', 'brain-fog']) assert.ok(CONFETTI_COLOURS.includes(ROOMS[r].accent), r);
  const kf = CONFETTI_CSS.match(/@keyframes cfburst\{.*\}\}/)[0];
  assert.doesNotMatch(kf.replace(/transform|opacity|translate|rotate|calc|var\(--[a-z]+\)/g, ''), /[a-z-]+:/, 'only transform and opacity animate');
});

test('burst and fade (Rik, 2026-12-30): one straight line outward, gone before it stops, under 1.2 s', () => {
  const kf = CONFETTI_CSS.match(/@keyframes cfburst\{(.*)\}/)[1];
  const tf = [...kf.matchAll(/(\d+)%\{[^}]*transform:([^;}]*)/g)].map((m) => [Number(m[1]), m[2]]);
  assert.deepEqual(tf.map((x) => x[0]), [0, 100], 'transform only at start and end: one direction');
  assert.equal(tf[1][1], 'translate(var(--dx),var(--dy)) rotate(var(--r))', 'no extra vertical offset');
  assert.match(kf, /100%\{opacity:0;/);
  const fadeEnd = Number(kf.match(/(\d+)%\{opacity:0\}/)[1]);
  assert.ok(fadeEnd < 100, 'invisible before the end of the movement');
  assert.match(confettiClient(), /--t:'\+\(0\.8\+Math\.random\(\)\*0\.3\)/, 'pieces last 0.8-1.1 s');
});
