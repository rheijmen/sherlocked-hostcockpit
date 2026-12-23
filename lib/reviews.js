// Review highlights (element 10): the card "Guests about us" and one line in the notices bar for a new review.
// Off unless REVIEWS_ENABLED=1, or ?demo=reviews on a preview (invented reviews, nothing stored).
// Shown: 5 stars with text, last 30 days, first name only. The team is celebrated: no scores, no counts per host.
// Stored: one copy of what the card shows (first name, text, date, room), at most 48 hours (Rik, 2026-12-23,
// "Bouwen met 48 uur"), replaced at every fetch. Never logged.
import { getKv } from './kv.js';
import { fetchGoogleReviews } from './google-reviews.js';
import { sanitizeError } from './status.js';
import { ROOMS, ROOM_IDS } from './rooms.js';
import { getL1nda } from './l1nda.js';
import { amsterdamParts, addDays } from './time.js';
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

// Google adds its own translation to some reviews, in the same text field, in one of two shapes:
//   "<own words> (Translated by Google) <translation>"  or  "(Translated by Google) <translation> (Original) <own words>".
// Seen in the field, not in Google's docs. The guest's own words always lead; the translation is kept for the button.
const MARK = '(Translated by Google)';
export function splitTranslation(comment) {
  const s = String(comment || '');
  const o = s.indexOf('(Original)');
  if (o >= 0) return { text: s.slice(o + '(Original)'.length).trim(), translation: s.slice(0, o).replace(MARK, '').trim() || null };
  const m = s.indexOf(MARK);
  if (m > 0 && s.slice(0, m).trim()) return { text: s.slice(0, m).trim(), translation: s.slice(m + MARK.length).trim() || null };
  return { text: s.replace(MARK, '').trim(), translation: null };
}

// Is this English? true / false / null (cannot tell). Counts common words; good enough to label a button, no service.
const EN = new Set('the and was were with for our very this that it we you to of great amazing fun had have be so all from would recommend experience'.split(' '));
const NOT_EN = new Set(('het een en van de dat wij erg leuk leuke met voor niet zijn echt heel goed ook aan bij hebben ons onze super ' // Dutch
  + 'der die das und ist sehr wir ein eine mit für war nicht hat ' // German
  + 'le la les et est une nous très avec pour des du dans avons ' // French
  + 'el los las muy una con para fue que nos y es ' // Spanish
  + 'il di che molto è per una con abbiamo').split(' ')); // Italian
export function isEnglish(text) {
  let en = 0, other = 0;
  for (const w of String(text || '').toLowerCase().match(/[\p{L}']+/gu) || []) { if (EN.has(w)) en++; if (NOT_EN.has(w)) other++; }
  return en === other ? null : en > other;
}

// Host names in a review stand out (Rik, 2026-12-23). Only when the guest wrote the name themselves; we never ask for
// it, and nothing is counted per host. A name is marked with two private characters, turned into bold text on screen.
export const HOST_ON = '\uE000';
export const HOST_OFF = '\uE001';
const HOST_DAYS = 45; // 30 days of reviews, plus two weeks between the game and the review
const bare = (w) => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// First names that are ordinary words too: only with a capital in the middle of a sentence.
const WORD_NAMES = new Set('will may mark max art hope joy grace rose bill sunny floor storm roos sterre bas beer mees'.split(' '));

export function markHosts(text, names) {
  const known = new Set((names || []).map((n) => bare(String(n || '').trim())).filter((n) => n.length > 1));
  const s = String(text || '').replace(/[\uE000\uE001]/g, '');
  const words = [...s.matchAll(/[\p{L}\p{M}]+/gu)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
  const isHost = (from, to) => {
    const w = s.slice(from, to), k = bare(w);
    if (!known.has(k)) return false;
    if (!/^\p{Lu}/u.test(w) && (k.length < 5 || WORD_NAMES.has(k))) return false; // "sam": too easily another word
    return !WORD_NAMES.has(k) || /[\p{L},]\s+$/u.test(s.slice(0, from));
  };
  let out = '', pos = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i], next = words[i + 1];
    const two = next && next.from - w.to === 1 && /[ -]/.test(s[w.to]) && isHost(w.from, next.to); // "Jan Willem", "Anne-Marie"
    if (!two && !isHost(w.from, w.to)) continue;
    const end = two ? next.to : w.to;
    out += `${s.slice(pos, w.from)}${HOST_ON}${s.slice(w.from, end)}${HOST_OFF}`;
    pos = end;
    if (two) i++;
  }
  return out + s.slice(pos);
}

// First names of everyone who hosted a room lately, from the L1nda roster (read only). Not stored as a list.
export async function hostNames(now = new Date(), l1nda = getL1nda()) {
  const today = amsterdamParts(now).date;
  const shifts = await l1nda.shiftsFor(ROOM_IDS, addDays(today, -HOST_DAYS), today, { maxAgeMs: 6 * 3600e3 });
  return [...new Set(shifts.filter((x) => x.room !== 'reset' && x.firstName).map((x) => x.firstName))];
}

export function highlights(raw, now = new Date(), hosts = []) {
  const oldest = now.getTime() - RV_MAX_AGE_DAYS * 86400e3;
  return (raw?.reviews || [])
    .map((r) => { const { text, translation } = splitTranslation(r.text);
      const tr = translation && isEnglish(text) !== true ? { text: translation, english: isEnglish(translation) === true } : null;
      return { name: String(r.name || '').trim().split(/\s+/)[0] || null, text: markHosts(text, hosts), tr: tr && { ...tr, text: markHosts(tr.text, hosts) }, at: r.createdAt, room: roomOf(text), stars: r.stars }; })
    .filter((r) => r.stars === 5 && r.text && Date.parse(r.at) >= oldest)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) // by writing date: an edited old review does not jump up
    .slice(0, RV_KEEP)
    .map(({ stars, ...r }) => r);
}

// For the log: how many highlights the button can and cannot help with. Counts only, never text.
export function translationCount(items) {
  return {
    translated: items.filter((r) => r.tr).length,
    toEnglish: items.filter((r) => r.tr?.english).length,
    foreignWithout: items.filter((r) => !r.tr && isEnglish(r.text) === false).length,
    unclearWithout: items.filter((r) => !r.tr && isEnglish(r.text) === null).length,
  };
}

// Label of the translate button: "English" only when Google's translation really is English.
export const trLabel = (tr, lang) => t(tr.english ? 'rvToEnglish' : 'rvTranslation', {}, lang);

// The stored copy only; never calls Google. For the notices bar, which is polled every minute.
export async function cachedReviews({ kv = getKv() } = {}) {
  return (await kv.get(KEY).catch(() => null)) || null;
}

// For the card: the stored copy when it is under 30 minutes old, else a new one from Google. One screen fetches at a
// time; when Google fails we show the last copy with its time and try again after 5 minutes.
export async function loadReviews({ kv = getKv(), now = new Date(), fetcher = fetchGoogleReviews, hosts = hostNames } = {}) {
  const last = await cachedReviews({ kv });
  const age = last ? now.getTime() - Date.parse(last.at) : Infinity;
  if (age < RV_FRESH_MS && last.v === 3) return last; // v: shape of the copy; an older shape is replaced at once
  const stale = last ? { ...last, stale: age > 2 * RV_FRESH_MS } : null;
  if (!(await kv.set(LOCK, 1, { ttlSec: RETRY_SEC, nx: true }).catch(() => false))) return stale;
  const t0 = Date.now();
  try {
    // Without the roster the reviews still show, just without marked names.
    const [raw, names] = await Promise.all([fetcher(), hosts(now).catch(() => [])]);
    const next = { v: 3, at: now.toISOString(), average: raw.average, total: raw.total, items: highlights(raw, now, names) };
    await kv.set(KEY, next, { ttlSec: RV_TTL_SEC });
    await kv.del(LOCK).catch(() => {});
    console.log(JSON.stringify({ integration: 'google-reviews', ok: true, ms: Date.now() - t0, count: next.items.length, ...translationCount(next.items), roster: names.length > 0, withHostName: next.items.filter((r) => r.text.includes(HOST_ON)).length }));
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
  const body = (x) => `“${x}”${r.name ? `\n${r.name}` : ''}`;
  return { id: 'review', priority: 'normal', rooms: [], text, detail: { body: body(r.text), url: '', ...(r.tr ? { translation: body(r.tr.text), translateLabel: trLabel(r.tr, lang) } : {}) } };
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
    { stars: 5, name: 'Bram Demo', createdAt: ago(31), text: 'The Vault was de leukste escape room die we ooit hebben gedaan. Spannend, slim en met veel humor gebracht. We waren met zes collega\'s en iedereen had iets te doen. Het begin alleen al, midden in het gebouw, is geweldig bedacht. Aan het eind hebben we nog lang nagepraat met onze host, die alles met plezier uitlegde. Volgend jaar komen we terug voor een andere kamer!\n\n(Translated by Google)\nThe Vault was the most fun escape room we have ever done. Exciting, clever and brought with a lot of humour. There were six of us and everyone had something to do. The start alone, in the middle of the building, is brilliantly thought out. At the end we talked for a long time with our host, who was happy to explain everything. We will be back next year for another room!' },
    { stars: 5, name: 'Mia Demo', createdAt: ago(52), text: 'The Architect is so clever. Every puzzle made sense and the building itself is part of the story.' },
    { stars: 5, name: 'Jonas Demo', createdAt: ago(75), text: '(Translated by Google) Very friendly team and a perfect evening!\n\n(Original)\nSehr freundliches Team und ein perfekter Abend!' },
    { stars: 5, name: 'Priya Demo', createdAt: ago(120), text: 'Brain Fog had us laughing the whole time. Perfect for a birthday.' },
    { stars: 5, name: '', createdAt: ago(170), text: 'Ten out of ten, would play again tomorrow.' },
    { stars: 4, name: 'Vier Demo', createdAt: ago(20), text: 'Fun, but it was warm in the room.' },
  ] };
  return { at: now.toISOString(), average: raw.average, total: raw.total, items: highlights(raw, now, ['Alex']) };
}
