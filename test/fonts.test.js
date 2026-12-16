// Cockpit fonts: Playfair Display + Lato, self-hosted, OFL (Rik, 2026-12-16).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FONT_LINK, FONT_FACES, CSS } from '../lib/theme.js';
import { renderBlockedPage } from '../lib/blocked.js';
import { isExemptPath } from '../lib/access.js';

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));

test('fonts: local files only, they exist with their OFL text, no Adobe kit or freight left', async () => {
  for (const m of FONT_FACES.matchAll(/url\(([^)]+)\)/g)) assert.ok(fs.existsSync(`public${m[1]}`), m[1]);
  assert.doesNotMatch(FONT_LINK + CSS, /https?:\/\/[^"')]*\.(woff2?|css)|fonts\.googleapis|typekit/);
  assert.match(FONT_FACES, /font-display:swap/); assert.match(CSS, /--display:"Playfair Display"/); assert.match(CSS, /--body:"Lato"/);
  assert.match(CSS, /\.g-time,#clock,\.mc-time,\.tleft,\.pc-when,\.phone\{font-variant-numeric:lining-nums tabular-nums\}/);
  for (const n of ['playfair-display', 'lato']) assert.match(fs.readFileSync(`public/brand/fonts/${n}-OFL.txt`, 'utf8'), /SIL Open Font License/i);
  for (const f of [...walk('lib'), ...walk('api')].filter((x) => x.endsWith('.js'))) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /typekit|freight-/i, f);
  assert.equal(fs.readdirSync('public/brand/fonts').filter((f) => f.endsWith('.woff2')).length, 4, 'only the chosen pair');
});

test('No access page uses the same local fonts, and only font files are reachable outside the gate', async () => {
  const html = await renderBlockedPage({ ip: '203.0.113.9' }).text();
  assert.match(html, /<link rel="preload" href="\/brand\/fonts\/lato-latin-400-normal\.woff2"/);
  assert.match(html, /font-family:"Lato"/);
  assert.equal(isExemptPath('/brand/fonts/lato-latin-400-normal.woff2'), true);
  assert.equal(isExemptPath('/brand/fonts/sub/x.woff2'), false);
  assert.equal(isExemptPath('/brand/other/x'), false);
  assert.equal(isExemptPath('/api/view'), false);
});

test('cache: font files long and immutable, everything else no-store', () => {
  const v = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
  const rule = (src) => v.headers.filter((h) => new RegExp(`^${h.source.replace(/\(\?!/g, '(?!').replace(/:\w+/g, '[^/]+')}$`).test(src));
  const cc = (src) => rule(src).flatMap((h) => h.headers).filter((x) => x.key.toLowerCase() === 'cache-control').map((x) => x.value);
  assert.deepEqual(cc('/brand/fonts/lato-latin-400-normal.woff2'), ['public, max-age=31536000, immutable']);
  assert.deepEqual(cc('/vault'), ['no-store']);
  assert.deepEqual(cc('/api/view'), ['no-store']);
  assert.deepEqual(cc('/brand/sherlocked-os-logo.png'), ['no-store']);
  assert.match(FONT_LINK, /rel="preload"[^>]*as="font"[^>]*crossorigin/, 'preload in CORS mode, same as @font-face, so it reuses the cached file');
});
