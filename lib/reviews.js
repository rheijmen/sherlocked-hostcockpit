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
// 90 days back and 30 ahead: some hosts work rarely and some guests write late (2026-12-23: a named host's last shift was
// 53 days ago). L1nda refuses more than 31 days per request (403), so this goes in periods.
export const HOST_PERIODS = [[-90, -60], [-59, -29], [-28, 2], [3, 30]];
const bare = (w) => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
// First names that are ordinary words too: only with a capital in the middle of a sentence.
const WORD_NAMES = new Set('will may mark max art hope joy grace rose bill sunny floor storm roos sterre bas beer mees'.split(' '));

// Guests misspell names (Rik, 2026-12-23: "een beetje fuzzy logic", Julie as Julia or July). A word also counts when it
// sounds like a host's name or is one letter off (two from eight letters). The text stays as the guest wrote it.
const sound = (w) => w.replace(/ph/g, 'f').replace(/th/g, 't').replace(/ck|c|q/g, 'k').replace(/z/g, 's').replace(/ee|ie|ij|y/g, 'i').replace(/oe|ou/g, 'u')
  .replace(/(?<=.)h/g, '').replace(/(.)\1+/g, '$1');
function letterSteps(a, b) { // letters to add, drop, change or swap
  const d = [...Array(a.length + 1)].map((_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
// "our host Julia", "thanks to Julia", "met host Julia": here even a small letter or a short name is most likely a name.
const BEFORE_NAME = /(?:\bhost(?:ess|s)?|\bgame\s?master|\bgamemaster|\bspelleider|\bthanks to|\bthank you|\bdank(?:zij| aan)|\bnamed|\bcalled)[,:]?\s+$/i;
const COMMON = new Set('guide guides gids line link list daar love like nice very make made more most even ever also then than them they there these those three where which while when what well will were some same time team game games room rooms best fine good great kind real really super thanks both only once over such much many must each clear april july june maar mooi leuk leuke mijn goed alle alles deze door heel hier nice toll sehr eine alles aber auch'.split(' '));

export function soundsLikeHost(word, names, { sentenceStart = false, beforeName = false } = {}) {
  const w = bare(word);
  // Ordinary words are never a misspelled name, also not after "our host"; only "our host July" is Julie, not the month.
  if (w.length < 4 || (COMMON.has(w) && !(beforeName && w === 'july'))) return false;
  if (w === 'jullie' && (sentenceStart || word[0] === 'j')) return false; // Dutch "you", not Julie
  const nameShape = /^\p{Lu}\p{M}*[\p{Ll}\p{M}]+$/u.test(word); // "Julia"; not "julia", not "AMAZING"
  if (!nameShape && !beforeName) return false;
  for (const n of names) {
    if (n.length < 4 || / |-/.test(n) || WORD_NAMES.has(n)) continue;
    if (sound(w) === sound(n)) return true;
    const steps = letterSteps(w, n), size = Math.min(w.length, n.length);
    if (size < 5 && sentenceStart && !beforeName) continue; // "Like" is not Luke
    if (steps === 1 && (w[0] === n[0] || size >= 6)) return true;
    if (steps === 2 && size >= 8 && w[0] === n[0]) return true;
  }
  return false;
}

// Short forms guests use for a host's name (Rik, 2026-12-31: "Ally" for Alessandra was missed). They are too far from the
// roster name for the spelling check. A short form counts only while a host with the full name is on the roster, and only
// exactly as listed (no fuzzy match on top). Leave out forms that are ordinary words ("Dan" is Dutch for "then").
const SHORT_FORMS = {
  alessandra: ['ally', 'allie', 'alli', 'ale', 'alessa'],
  annabella: ['anna', 'annabel', 'bella'],
  federico: ['fede'],
  ibrahim: ['ibra'],
  matthis: ['matt'],
  samuel: ['sam'],
};

export function markHosts(text, names) {
  const known = new Set((names || []).map((n) => bare(String(n || '').trim())).filter((n) => n.length > 1));
  const short = new Set([...known].flatMap((n) => (Object.hasOwn(SHORT_FORMS, n) ? SHORT_FORMS[n] : [])));
  const s = String(text || '').replace(/[\uE000\uE001]/g, '');
  const words = [...s.matchAll(/[\p{L}\p{M}]+/gu)].map((m) => ({ from: m.index, to: m.index + m[0].length }));
  const isHost = (from, to) => {
    const w = s.slice(from, to), k = bare(w), before = s.slice(0, from);
    if (short.has(k) && !known.has(k)) return /^\p{Lu}/u.test(w) || BEFORE_NAME.test(before);
    if (!known.has(k)) return soundsLikeHost(w, known, { sentenceStart: !/[\p{L}\p{N},]\s+$/u.test(before), beforeName: BEFORE_NAME.test(before) });
    if (!/^\p{Lu}/u.test(w) && !BEFORE_NAME.test(before) && (k.length < 5 || WORD_NAMES.has(k))) return false; // "sam": too easily another word
    return !WORD_NAMES.has(k) || /[\p{L},]\s+$/u.test(before);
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

// First names of everyone who hosts a room around now, from the L1nda roster (read only). Not stored as a list.
// One period failing keeps the names of the rest; `error` says why, for the log.
export async function hostNames(now = new Date(), l1nda = getL1nda()) {
  const today = amsterdamParts(now).date;
  const parts = await Promise.allSettled(HOST_PERIODS
    .map(async ([from, to]) => l1nda.shiftsFor(ROOM_IDS, addDays(today, from), addDays(today, to), { maxAgeMs: 6 * 3600e3 })));
  const shifts = parts.flatMap((p) => p.value || []);
  const failed = parts.find((p) => p.status === 'rejected');
  return {
    names: [...new Set(shifts.filter((x) => x.room !== 'reset' && x.firstName).map((x) => x.firstName))],
    error: failed ? sanitizeError(failed.reason?.message) : null,
  };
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
  // A copy made while the roster failed may miss names: try again after 5 minutes instead of 30.
  if (age < (last?.rosterOk === false ? RETRY_SEC * 1000 : RV_FRESH_MS) && last.v === 7) return last; // v: shape of the copy; an older shape is replaced at once
  const stale = last ? { ...last, stale: age > 2 * RV_FRESH_MS } : null;
  if (!(await kv.set(LOCK, 1, { ttlSec: RETRY_SEC, nx: true }).catch(() => false))) return stale;
  const t0 = Date.now();
  try {
    // Without the roster the reviews still show, just without marked names.
    const [raw, roster] = await Promise.all([fetcher(), hosts(now).catch((e) => ({ names: [], error: sanitizeError(e.message) }))]);
    const next = { v: 7, rosterOk: !roster.error, at: now.toISOString(), average: raw.average, total: raw.total, items: highlights(raw, now, roster.names) };
    await kv.set(KEY, next, { ttlSec: RV_TTL_SEC });
    await kv.del(LOCK).catch(() => {});
    console.log(JSON.stringify({ integration: 'google-reviews', ok: true, ms: Date.now() - t0, count: next.items.length, ...translationCount(next.items), roster: !roster.error, ...(roster.error ? { rosterError: roster.error } : {}), hostNames: roster.names.length > 0, withHostName: next.items.filter((r) => r.text.includes(HOST_ON)).length }));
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
