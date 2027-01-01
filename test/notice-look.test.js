import test from 'node:test';
import assert from 'node:assert/strict';
import { renderNotices } from '../lib/render.js';
import { CSS } from '../lib/theme.js';
import { readFileSync } from 'node:fs';

const n = (priority) => [{ id: 'x', text: 'Deur <2>', priority, rooms: [] }];

test('every notice carries its label, in the page language; only Important is red', () => {
  const label = (p, l) => renderNotices(n(p), l).match(/<span class="ntc-tag">([^<]+)<\/span> Deur &lt;2&gt;/)?.[1];
  assert.deepEqual(['high', 'fault', 'normal'].map((p) => label(p, 'en')), ['Important', 'Fault', 'Info']);
  assert.deepEqual(['high', 'fault', 'normal'].map((p) => label(p, 'nl')), ['Belangrijk', 'Storing', 'Info']);
  assert.match(CSS, /\.ntc-tag\{[^}]*background:#000/);
  assert.match(CSS, /\.notice\.high \.ntc-tag\{background:#a8231a\}/);
});

test('the flicker runs once, never in a loop, and not with reduced motion', () => {
  assert.match(CSS, /#notices\.flash\{animation:ntc-flick \.5s linear\}/);
  assert.match(CSS, /prefers-reduced-motion:reduce\)\{[^@]*#notices\.flash,[^@]*animation:none/);
});

test('the slow wave runs in the bar and stops with reduced motion', () => {
  assert.match(CSS, /#notices::before\{[^}]*animation:ntc-wave 9s linear infinite/);
  assert.match(CSS, /prefers-reduced-motion:reduce\)\{#notices::before\{display:none\}/);
});

test('each notice stays 8 seconds (Rik, 2027-01-01)', () => {
  const src = readFileSync(new URL('../lib/render.js', import.meta.url), 'utf8');
  assert.deepEqual([...src.matchAll(/setInterval\(\(\)=>step\(1\),(\d+)\)/g)].map((m) => m[1]), ['8000', '8000']);
});
