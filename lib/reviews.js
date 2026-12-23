// Review highlights (element 10): the card "Guests about us" and one line in the notices bar for a new review.
// Off unless REVIEWS_ENABLED=1, or ?demo=reviews on a preview (invented reviews, nothing stored).
// Shown: 5 stars with text, last 30 days, first name only. The team is celebrated: no scores, no counts per host.
// Stored: one copy of what the card shows (first name, text, date, room), at most 48 hours (Rik, 2026-12-23,
// "Bouwen met 48 uur"), replaced at every fetch. Never logged.
import { getKv } from './kv.js';
import { fetchGoogleReviews } from './google-reviews.js';
import { sanitizeError } from './status.js';
import { ROOMS } from './rooms.js';
import { t } from './i18n.js';

export const RV_TTL_SEC = 48 * 3600;
export const RV_FRESH_MS = 30 * 60e3;
export const RV_MAX_AGE_DAYS = 30;
export const RV_KEEP = 30;
export const RV_SHOWN = 6;
export const RV_NEW_MS = 24 * 3600e3;
const RETRY_SEC = 5 * 60;
const KEY = 'reviews:last';
const LOCK = 'reviews:busy';

export const reviewsEnabled = (env = process.env, demo = null) => env.REVIEWS_ENABLED === '1' || (demo === 'reviews' && env.VERCEL_ENV !== 'production');

// Vault and architect are also ordinary words, so they count only as a name: "the vault" / "de vault" in any case, or
// written with a capital inside a sentence or as the first word.
const ROOM_WORDS = {
  vault: [/\b(?:the|de)\s+vault\b/i, /(?:^|[\p{L},]\s+)Vault\b/u],
  architect: [/\b(?:the|de)\s+architect\b/i, /(?:^|[\p{L},]\s+)Architect\b/u],
  alchemist: [/\balchemist\b/i],
  'brain-fog': [/\bbrain[\s-]?fog\b/i],
};

// The one room a review names. None, or more than one: null. We never guess on screen.
export function roomOf(text) {
  const s = String(text || '');
  const hits = Object.keys(ROOM_WORDS).filter((id) => ROOM_WORDS[id].some((re) => re.test(s)));
  return hits.length === 1 ? hits[0] : null;
}

// Google adds a translation to some reviews; the guest's own words win. Format seen in the field, not in the docs.
export function ownWords(comment) {
  const s = String(comment || '');
  const i = s.indexOf('(Original)');
  if (i >= 0) return s.slice(i + '(Original)'.length).trim();
  return s.split('(Translated by Google)')[0].trim() || s.replace('(Translated by Google)', '').trim();
}

export function highlights(raw, now = new Date()) {
  const oldest = now.getTime() - RV_MAX_AGE_DAYS * 86400e3;
  return (raw?.reviews || [])
    .map((r) => { const text = ownWords(r.text); return { name: String(r.name || '').trim().split(/\s+/)[0] || null, text, at: r.createdAt, room: roomOf(text), stars: r.stars }; })
    .filter((r) => r.stars === 5 && r.text && Date.parse(r.at) >= oldest)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) // by writing date: an edited old review does not jump up
    .slice(0, RV_KEEP)
    .map(({ stars, ...r }) => r);
}

// The stored copy only; never calls Google. For the notices bar, which is polled every minute.
export async function cachedReviews({ kv = getKv() } = {}) {
  return (await kv.get(KEY).catch(() => null)) || null;
}

// For the card: the stored copy when it is under 30 minutes old, else a new one from Google. One screen fetches at a
// time; when Google fails we show the last copy with its time and try again after 5 minutes.
export async function loadReviews({ kv = getKv(), now = new Date(), fetcher = fetchGoogleReviews } = {}) {
  const last = await cachedReviews({ kv });
  const age = last ? now.getTime() - Date.parse(last.at) : Infinity;
  if (age < RV_FRESH_MS) return last;
  const stale = last ? { ...last, stale: age > 2 * RV_FRESH_MS } : null;
  if (!(await kv.set(LOCK, 1, { ttlSec: RETRY_SEC, nx: true }).catch(() => false))) return stale;
  const t0 = Date.now();
  try {
    const raw = await fetcher();
    const next = { at: now.toISOString(), average: raw.average, total: raw.total, items: highlights(raw, now) };
    await kv.set(KEY, next, { ttlSec: RV_TTL_SEC });
    await kv.del(LOCK).catch(() => {});
    console.log(JSON.stringify({ integration: 'google-reviews', ok: true, ms: Date.now() - t0, count: next.items.length }));
    return next;
  } catch (e) {
    console.log(JSON.stringify({ integration: 'google-reviews', ok: false, ms: Date.now() - t0, error: sanitizeError(e.message) }));
    return stale;
  }
}

// This page's room first, then the rest; newest first in both groups.
export function forRooms(data, rooms) {
  const items = data?.items || [];
  return [...items.filter((r) => rooms.includes(r.room)), ...items.filter((r) => !rooms.includes(r.room))].slice(0, RV_SHOWN);
}

// One quiet line for the newest review of the last 24 hours, always after the real notices.
export function reviewNotice(data, now = new Date(), lang = 'en') {
  const r = (data?.items || [])[0];
  if (!r || now.getTime() - Date.parse(r.at) > RV_NEW_MS) return null;
  const text = r.room ? t('rvNoticeRoom', { room: ROOMS[r.room].name }, lang) : t('rvNotice', {}, lang);
  return { id: 'review', priority: 'normal', rooms: [], text, detail: { body: `“${r.text}”${r.name ? `\n${r.name}` : ''}`, url: '' } };
}

export async function withReviewNotice(notices, { env = process.env, demo = null, lang = 'en', now = new Date(), source = cachedReviews } = {}) {
  if (!reviewsEnabled(env, demo)) return notices;
  const n = reviewNotice(await source().catch(() => null), now, lang);
  return n ? [...(notices || []), n] : notices;
}

// Invented reviews and numbers for ?demo=reviews. No real guest, no real host.
export function demoReviews(now = new Date()) {
  const ago = (h) => new Date(now.getTime() - h * 3600e3).toISOString();
  const raw = { average: 4.7, total: 1234, reviews: [
    { stars: 5, name: 'Noor Demo', createdAt: ago(9), text: 'What a night! The Alchemist feels like stepping into another world. Our host Alex kept it exciting until the very last second.' },
    { stars: 5, name: 'Bram Demo', createdAt: ago(31), text: 'The Vault was de leukste escape room die we ooit hebben gedaan. Spannend, slim en met veel humor gebracht. We waren met zes collega\'s en iedereen had iets te doen. Het begin alleen al, midden in het gebouw, is geweldig bedacht. Aan het eind hebben we nog lang nagepraat met onze host, die alles met plezier uitlegde. Volgend jaar komen we terug voor een andere kamer!' },
    { stars: 5, name: 'Mia Demo', createdAt: ago(52), text: 'The Architect is so clever. Every puzzle made sense and the building itself is part of the story.' },
    { stars: 5, name: 'Jonas Demo', createdAt: ago(75), text: 'Sehr freundliches Team und ein perfekter Abend!' },
    { stars: 5, name: 'Priya Demo', createdAt: ago(120), text: 'Brain Fog had us laughing the whole time. Perfect for a birthday.' },
    { stars: 5, name: '', createdAt: ago(170), text: 'Ten out of ten, would play again tomorrow.' },
    { stars: 4, name: 'Vier Demo', createdAt: ago(20), text: 'Fun, but it was warm in the room.' },
  ] };
  return { at: now.toISOString(), average: raw.average, total: raw.total, items: highlights(raw, now) };
}
