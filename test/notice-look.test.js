import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNotices } from '../lib/render.js';
import { CSS } from '../lib/theme.js';

const n = (priority) => [{ id: 'x', text: 'Deur <2>', priority, rooms: [] }];

test('only a high notice carries the red label, in the page language', () => {
  assert.match(renderNotices(n('high'), 'en'), /<div class="notice high on"><span class="ntc-tag">Important<\/span> Deur &lt;2&gt;<\/div>/);
  assert.match(renderNotices(n('high'), 'nl'), /<span class="ntc-tag">Belangrijk<\/span>/);
  assert.doesNotMatch(renderNotices(n('normal'), 'en'), /ntc-tag/);
  assert.doesNotMatch(renderNotices(n('fault'), 'en'), /ntc-tag/);
});

test('the slow wave runs in the bar and stops with reduced motion', () => {
  assert.match(CSS, /#notices::before\{[^}]*animation:ntc-wave 9s linear infinite/);
  assert.match(CSS, /prefers-reduced-motion:reduce\)\{#notices::before\{display:none\}/);
});
