// 2026-12-23 (Rik: "Hier zien we een knop die niet ingevuld is"): hidden buttons in the notice dialog were drawn
// because a class display rule beat the browser's [hidden] rule. Fixed globally; the delete handler also checks
// that the open dialog is the handover note.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CSS } from '../lib/theme.js';
import { buildModel } from '../lib/view.js';
import { renderPage } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';

test('the hidden attribute always wins (covers .btn-quiet)', () => {
  assert.match(CSS, /\[hidden\]\{display:none!important\}/);
});

test('delete handler refuses unless the open dialog is the handover note', () => {
  const D = '2026-12-23';
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T13:00:00`, today: D, tomorrowDate: '2026-12-24', hour: 13, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null });
  m.handover = true;
  const html = renderPage(m, 'room=vault');
  assert.match(html, /db\.onclick=async\(\)=>\{const dl=document\.getElementById\('ntc-dlg'\);if\(db\.hidden\|\|!dl\|\|dl\.dataset\.handover!=='1'\)\{db\.classList\.remove\('confirm'\);return;\}/);
  assert.match(html, /nd\.dataset\.handover=hd2\?'1':'';/, 'openNotice marks which dialog is open');
});
