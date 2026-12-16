// Font comparison (preview only). Files are self-hosted and open-licensed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FONT_PAIRS, fontDemoKey, fontStyle } from '../lib/fonts.js';

test('font demo: three pairs, local woff2 files that exist, OFL licence next to them, nothing from a third party', () => {
  assert.equal(fontDemoKey('font-b'), 'b'); assert.equal(fontDemoKey('font-x'), null); assert.equal(fontDemoKey(null), null);
  for (const k of ['a', 'b', 'c']) {
    const css = fontStyle(k);
    assert.match(css, /font-display:swap/); assert.match(css, /lining-nums tabular-nums/);
    assert.doesNotMatch(css, /https?:\/\//, 'no outside server');
    for (const f of [FONT_PAIRS[k].display, FONT_PAIRS[k].body]) for (const file of Object.values(f.files)) assert.ok(fs.existsSync(`public/brand/fonts/${file}`), file);
  }
  for (const n of ['source-serif-4', 'source-sans-3', 'playfair-display', 'lato', 'cormorant-garamond', 'fira-sans']) {
    assert.match(fs.readFileSync(`public/brand/fonts/${n}-OFL.txt`, 'utf8'), /SIL Open Font License/i, n);
  }
  assert.equal(fontStyle('z'), '');
});
