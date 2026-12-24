// Throwaway spike: turn a v4 reviews.list response into cockpit highlights.
// Usage: node highlights.mjs sample-v4.json [--now=2026-12-07T12:00:00Z] [--min=5]
import { readFileSync } from 'node:fs';

const args = Object.fromEntries(process.argv.slice(3).map(a => a.replace(/^--/, '').split('=')));
const now = new Date(args.now ?? Date.now());
const MIN_STARS = Number(args.min ?? 5);  // proposed rule: 5 stars with text
const MAX_AGE_DAYS = 30;                  // only show recent reviews
const MAX_ITEMS = 5;

const STARS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

// Unverified: Google adds "(Translated by Google)" / "(Original)" to some comments.
// If present, show the original text; otherwise drop the marker.
function cleanComment(c = '') {
  const i = c.indexOf('(Original)');
  if (i >= 0) return c.slice(i + '(Original)'.length).trim();
  return c.replace(/\(Translated by Google\)/g, '').trim();
}

function firstName(r) {
  if (!r || r.isAnonymous || !r.displayName) return null; // show no name
  return r.displayName.trim().split(/\s+/)[0];
}

export function highlights(resp) {
  return (resp.reviews ?? [])
    .map(r => ({
      id: r.reviewId,
      stars: STARS[r.starRating] ?? 0,
      name: firstName(r.reviewer),
      text: cleanComment(r.comment),
      created: new Date(r.createTime),
    }))
    .filter(h => h.stars >= MIN_STARS && h.text.length > 0)
    .filter(h => (now - h.created) / 86400000 <= MAX_AGE_DAYS) // createTime, not updateTime
    .sort((a, b) => b.created - a.created)
    .slice(0, MAX_ITEMS);
}

const out = highlights(JSON.parse(readFileSync(process.argv[2], 'utf8')));
for (const h of out) console.log(`${h.created.toISOString().slice(0, 10)} ${'*'.repeat(h.stars)} ${h.name ?? '(no name)'}: ${h.text}`);
