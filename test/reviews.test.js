import test from 'node:test';
import assert from 'node:assert/strict';
import { markHosts, hostNames, HOST_PERIODS, HOST_ON, HOST_OFF, roomOf, splitTranslation, isEnglish, translationCount, highlights, loadReviews, cachedReviews, forRooms, reviewNotice, withReviewNotice, reviewsEnabled, demoReviews, RV_TTL_SEC } from '../lib/reviews.js';
import { fetchGoogleReviews, googleConfig } from '../lib/google-reviews.js';
import { renderReviews } from '../lib/render.js';

const NOW = new Date('2027-01-10T12:00:00Z');
const rev = (o) => ({ stars: 5, name: 'Noor Voorbeeld', text: 'Great night', createdAt: '2027-01-09T20:00:00Z', ...o });

function memKv() {
  const m = new Map(), ttl = new Map();
  return { m, ttl, async get(k) { return m.has(k) ? structuredClone(m.get(k)) : null; }, async del(k) { m.delete(k); },
    async set(k, v, { ttlSec, nx } = {}) { if (nx && m.has(k)) return false; m.set(k, structuredClone(v)); ttl.set(k, ttlSec); return true; } };
}

test('room: only when exactly one room is named', () => {
  assert.equal(roomOf('the alchemist almost felt like a theme park'), 'alchemist');
  assert.equal(roomOf('We played The Vault'), 'vault');
  assert.equal(roomOf('Vault was amazing'), 'vault');
  assert.equal(roomOf('Loved Architect a lot'), 'architect');
  assert.equal(roomOf('Brainfog rocks'), 'brain-fog');
  assert.equal(roomOf('My friend is an architect'), null);
  assert.equal(roomOf('We did The Vault and The Alchemist'), null);
  assert.equal(roomOf(''), null);
});

test('translation from Google: own words lead, both shapes', () => {
  assert.deepEqual(splitTranslation('(Translated by Google) Super\n\n(Original)\nGeweldig'), { text: 'Geweldig', translation: 'Super' });
  assert.deepEqual(splitTranslation('Geweldig\n\n(Translated by Google)\nGreat'), { text: 'Geweldig', translation: 'Great' });
  assert.deepEqual(splitTranslation('Plain'), { text: 'Plain', translation: null });
  assert.deepEqual(splitTranslation('(Translated by Google) Only'), { text: 'Only', translation: null });
});

test('language guess and button label: English only when it is English; no button on an English review', () => {
  assert.equal(isEnglish('The host was great and we had fun'), true);
  assert.equal(isEnglish('Het was erg leuk met onze host'), false);
  assert.equal(isEnglish('Wir hatten sehr viel Spaß mit dem Team, das war toll'), false);
  assert.equal(isEnglish('Fantastico!'), null);
  const mk = (text) => highlights({ reviews: [rev({ text })] }, NOW);
  const card = (items, lang = 'en') => renderReviews({ at: NOW.toISOString(), items }, items, lang);
  const en = mk('Het was erg leuk\n\n(Translated by Google)\nIt was very fun and we had a great time');
  assert.ok(card(en).includes('>Translate to English<')); assert.ok(card(en, 'nl').includes('>Vertaal naar Engels<'));
  assert.ok(card(en).indexOf('Het was erg leuk') < card(en).indexOf('It was very fun'));
  const de = mk('C\'était très bien avec nous\n\n(Translated by Google)\nHet was heel goed met ons');
  assert.ok(card(de).includes('>Show translation<')); assert.ok(!card(de).includes('Translate to English'));
  const own = mk('The host was great and we had fun\n\n(Translated by Google)\nDe host was heel goed');
  assert.ok(!card(own).includes('rv-tr')); assert.ok(!card(mk('Het was erg leuk')).includes('rv-tr'));
  assert.deepEqual(translationCount([...en, ...de, ...own, ...mk('Het was erg leuk'), ...mk('Top!')]), { translated: 2, toEnglish: 1, foreignWithout: 1, unclearWithout: 1 });
  assert.equal(reviewNotice({ items: [{ ...en[0], at: NOW.toISOString() }] }, NOW).detail.translateLabel, 'Translate to English');
});

test('a copy in the old shape is replaced at once', async () => {
  const kv = memKv(); await kv.set('reviews:last', { at: NOW.toISOString(), items: [] });
  const d = await loadReviews({ kv, now: NOW, fetcher: async () => ({ average: 5, total: 1, reviews: [rev({})] }), hosts: async () => ({ names: [], error: null }) });
  assert.equal(d.items.length, 1);
});

test('highlights: 5 stars with text, 30 days, by writing date, first name only', () => {
  const out = highlights({ reviews: [
    rev({ createdAt: '2027-01-02T10:00:00Z', name: 'Bram Achternaam' }), rev({}), rev({ stars: 4 }), rev({ stars: 0 }), rev({ text: ' ' }),
    rev({ createdAt: '2026-11-01T10:00:00Z' }), rev({ name: '', createdAt: '2027-01-05T10:00:00Z' }),
  ] }, NOW);
  assert.deepEqual(out.map((r) => r.name), ['Noor', null, 'Bram']);
  assert.ok(!JSON.stringify(out).includes('Achternaam'));
});

test('cache: 48 hours, one fetch per half hour, last copy when Google fails', async () => {
  const kv = memKv(); let calls = 0;
  const fetcher = async () => { calls++; return { average: 4.8, total: 10, reviews: [rev({})] }; };
  await loadReviews({ kv, now: NOW, fetcher, hosts: async () => ({ names: [], error: null }) });
  assert.equal(kv.ttl.get('reviews:last'), RV_TTL_SEC); assert.equal(RV_TTL_SEC, 48 * 3600);
  await loadReviews({ kv, now: new Date(NOW.getTime() + 29 * 60e3), fetcher, hosts: async () => ({ names: [], error: null }) });
  assert.equal(calls, 1);
  await loadReviews({ kv, now: new Date(NOW.getTime() + 31 * 60e3), fetcher, hosts: async () => ({ names: [], error: null }) });
  assert.equal(calls, 2);
  let bad = 0; const fail = async () => { bad++; throw new Error('HTTP 500'); };
  const late = new Date(NOW.getTime() + 5 * 3600e3);
  const s = await loadReviews({ kv, now: late, fetcher: fail, hosts: async () => ({ names: [], error: null }) });
  assert.equal(s.stale, true); assert.equal(s.items.length, 1);
  await loadReviews({ kv, now: late, fetcher: fail, hosts: async () => ({ names: [], error: null }) });
  assert.equal(bad, 1, 'waits before trying again');
  assert.equal(await loadReviews({ kv: memKv(), now: NOW, fetcher: fail, hosts: async () => ({ names: [], error: null }) }), null);
});

test('own room first', () => {
  const d = demoReviews(NOW);
  assert.equal(forRooms(d, ['architect'])[0].room, 'architect');
  assert.equal(forRooms(d, ['alchemist'])[0].room, 'alchemist');
  assert.equal(forRooms(null, ['vault']).length, 0);
});

test('notices bar: newest of the last 24 hours, last in line, off by default', async () => {
  const d = demoReviews(NOW);
  assert.equal(reviewNotice(d, NOW).text, 'New 5-star review for The Alchemist');
  assert.equal(reviewNotice(d, new Date(NOW.getTime() + 25 * 3600e3)), null);
  const fault = { id: 'f', priority: 'fault', text: 'x' };
  const on = await withReviewNotice([fault], { env: { REVIEWS_ENABLED: '1' }, now: NOW, source: async () => d });
  assert.deepEqual(on.map((n) => n.id), ['f', 'review']);
  assert.deepEqual(await withReviewNotice([fault], { env: {}, now: NOW, source: async () => d }), [fault]);
  assert.equal(reviewsEnabled({ VERCEL_ENV: 'production' }, 'reviews'), false);
  assert.equal(reviewsEnabled({ VERCEL_ENV: 'preview' }, 'reviews'), true);
});

test('card: escapes guest text, one at a time, rounded average; nothing to show gives null', () => {
  const d = { at: NOW.toISOString(), average: 4.800000190734863, total: 1234, items: highlights({ reviews: [rev({ text: '<img src=x onerror=alert(1)> "The Vault"' })] }, NOW) };
  const h = renderReviews(d, d.items, 'en');
  assert.ok(!h.includes('<img')); assert.ok(h.includes('Average 4.8 from 1,234')); assert.ok(h.includes('data-paged="1"'));
  assert.ok(renderReviews(d, d.items, 'nl').includes('Gemiddeld 4,8 uit 1.234'));
  assert.ok(renderReviews({ ...d, stale: true }, d.items, 'en').includes('as of'));
  assert.equal(renderReviews(d, [], 'en'), null); assert.equal(renderReviews(null, [], 'en'), null);
});

test('Google client: GET only, token reuse, one retry on 401, no secrets in errors', async () => {
  const env = { GOOGLE_REVIEWS_CLIENT_ID: 'id', GOOGLE_REVIEWS_CLIENT_SECRET: 'sec', GOOGLE_REVIEWS_REFRESH_TOKEN: 'rt1', GOOGLE_REVIEWS_LOCATION: 'accounts/1/locations/2' };
  const config = googleConfig(env);
  assert.equal(googleConfig({ ...env, GOOGLE_REVIEWS_LOCATION: 'locations/2' }), null);
  const log = []; let first = true;
  const fetchImpl = async (url, o = {}) => {
    log.push([o.method || 'GET', String(url)]);
    if (url.includes('oauth2')) return Response.json({ access_token: 'at', expires_in: 3600 });
    if (first) { first = false; return new Response('', { status: 401 }); }
    return Response.json({ averageRating: 4.8, totalReviewCount: 3, reviews: [
      { starRating: 'FIVE', comment: 'Top', createTime: '2027-01-09T20:00:00Z', reviewer: { displayName: 'Noor V' } },
      { starRating: 'FIVE', createTime: '2027-01-09T20:00:00Z', reviewer: { isAnonymous: true, displayName: 'A Google User' } }] });
  };
  const r = await fetchGoogleReviews({ config, fetchImpl });
  assert.equal(r.reviews[0].stars, 5); assert.equal(r.reviews[1].name, ''); assert.equal(r.reviews[1].text, '');
  await fetchGoogleReviews({ config, fetchImpl });
  assert.equal(log.filter(([, u]) => u.includes('oauth2')).length, 2);
  assert.ok(log.filter(([, u]) => u.includes('mybusiness')).every(([m]) => m === 'GET'));
  await assert.rejects(fetchGoogleReviews({ config: { ...config, refreshToken: 'rt2' }, fetchImpl: async () => Response.json({ error: 'invalid_grant', error_description: 'rt2 sec' }, { status: 400 }) }),
    (e) => e.message.includes('invalid_grant') && !e.message.includes('sec'));
});

test('stored copy holds no last name', async () => {
  const kv = memKv();
  await loadReviews({ kv, now: NOW, fetcher: async () => ({ average: 5, total: 1, reviews: [rev({})] }), hosts: async () => ({ names: [], error: null }) });
  assert.ok(!JSON.stringify(await cachedReviews({ kv })).includes('Voorbeeld'));
});

test('host names: marked as written, whole words only, ordinary words need a capital in a sentence', () => {
  const show = (x, n) => markHosts(x, n).replaceAll(HOST_ON, '[').replaceAll(HOST_OFF, ']');
  assert.equal(show('our host ibrahim, who was brilliant', ['Ibrahim']), 'our host [ibrahim], who was brilliant');
  assert.equal(show("Thanks to Zoe and Noor's team", ['Zoë', 'Noor']), "Thanks to [Zoe] and [Noor]'s team");
  assert.equal(show('Host Jan Willem and Anne-Marie', ['Jan Willem', 'Anne-Marie']), 'Host [Jan Willem] and [Anne-Marie]');
  assert.equal(show('Samantha is not Sam', ['Sam']), 'Samantha is not [Sam]');
  assert.equal(show('Will come back! Our host Will was fun, we will return', ['Will']), 'Will come back! Our host [Will] was fun, we will return');
  assert.equal(show('the same sam', ['Sam']), 'the same sam');
  assert.equal(show('Nobody here', []), 'Nobody here');
});

test('host names: from the rooms in the roster, not the reset layer; no roster still gives reviews', async () => {
  const DAY = 86400e3, ranges = [];
  const roster = [['vault', 'Alex', '2027-01-09'], ['vault', 'Felix', '2026-11-18'], ['alchemist', 'Noor', '2027-01-20'], ['reset', 'Kim', '2027-01-09'], ['vault', null, '2027-01-09']];
  const l1nda = (broken = () => false) => ({ shiftsFor: async (r, from, to) => { // the real API: 403 above 31 days
    if ((Date.parse(to) - Date.parse(from)) / DAY > 31 || broken(from)) throw new Error('L1nda layer HTTP 403');
    ranges.push([from, to]);
    return roster.filter(([, , d]) => d >= from && d <= to).map(([room, firstName, date]) => ({ room, firstName, date })); } });
  const all = await hostNames(NOW, l1nda());
  assert.deepEqual([all.names.sort(), all.error], [['Alex', 'Felix', 'Noor'], null], 'last shift 53 days ago, or only in the coming weeks');
  ranges.sort(); assert.equal(ranges.length, HOST_PERIODS.length);
  for (let i = 1; i < ranges.length; i++) assert.equal(Date.parse(ranges[i][0]) - Date.parse(ranges[i - 1][1]), DAY, 'no gap, no overlap');
  const part = await hostNames(NOW, l1nda((from) => from < '2026-12-01'));
  assert.deepEqual([part.names.sort(), part.error], [['Alex', 'Noor'], 'L1nda layer HTTP 403']);
  const fetcher = async () => ({ average: 5, total: 1, reviews: [rev({ text: 'Alex was <i>great</i>' })] });
  const d = await loadReviews({ kv: memKv(), now: NOW, fetcher, hosts: async () => ({ names: ['Alex'], error: null }) });
  assert.ok(renderReviews(d, d.items, 'en').includes('<b class="rv-host">Alex</b> was &lt;i&gt;great'));
  const off = await loadReviews({ kv: memKv(), now: NOW, fetcher, hosts: async () => { throw new Error('down'); } });
  assert.equal(off.items[0].text, 'Alex was <i>great</i>');
  // Made without a roster: replaced after 5 minutes, not 30.
  const kv = memKv(); await loadReviews({ kv, now: NOW, fetcher, hosts: async () => { throw new Error('down'); } });
  const again = await loadReviews({ kv, now: new Date(NOW.getTime() + 6 * 60e3), fetcher, hosts: async () => ({ names: ['Alex'], error: null }) });
  assert.ok(again.items[0].text.includes(HOST_ON));
});

test('host names, misspelled: marked as written; ordinary words stay ordinary', () => {
  const show = (x, n) => markHosts(x, n).replaceAll(HOST_ON, '[').replaceAll(HOST_OFF, ']');
  const J = ['Julie'];
  for (const w of ['Julia', 'Juli', 'Jullie', 'Julle', 'Juliet']) assert.equal(show(`We loved our time with ${w} today`, J), `We loved our time with [${w}] today`, w);
  assert.equal(show('our host julia was great', J), 'our host [julia] was great');
  assert.equal(show('Our host July was great', J), 'Our host [July] was great');
  assert.equal(show('We played in July and it was fun', J), 'We played in July and it was fun');
  assert.equal(show('Julia was great', J), '[Julia] was great');
  for (const w of ['Ibraheem', 'Ebrahim', 'Ibrahem', 'Ibrahiem']) assert.equal(show(`Thanks ${w}!`, ['Ibrahim']), `Thanks [${w}]!`, w);
  assert.equal(show('Sofie and Filip', ['Sophie', 'Philip']), '[Sofie] and [Filip]');
  const plain = ['Like a movie. Very good, VERY good. Make time. Love it, Even better. We loved The Vault and The Architect.', 'Jullie waren top, wat hebben jullie gelachen',
    'Das Team war toll, die Rätsel im Raum und der Abend waren super', 'Amsterdam is great and so is Sherlocked'];
  for (const x of plain) assert.equal(show(x, ['Luke', 'Vera', 'Mike', 'Lova', 'Sven', 'Paul', 'Thea', 'Lena', 'Ada']), x);
  for (const x of ['Guide was great', 'our host Guide', 'thanks to our guide', 'a great Guide', 'Thank you guide!', 'Daar was een Link']) assert.equal(show(x, ['Guido', 'Lina', 'Daan']), x);
  assert.equal(show('Thanks to Gido', ['Guido']), 'Thanks to [Gido]');
  assert.equal(show('thanks to jullie', J), 'thanks to jullie');
  assert.equal(show('Jullie waren top en jullie host ook', J), 'Jullie waren top en jullie host ook', 'the Dutch word for "you"');
});

test('host names, short forms: only for a host on the roster, only as a name', () => {
  const show = (x, n) => markHosts(x, n).replaceAll(HOST_ON, '[').replaceAll(HOST_OFF, ']');
  const text = 'The features are incredible. Ally made sure our experience was exceptional!';
  assert.equal(show(text, ['Alessandra']), text.replace('Ally', '[Ally]'));
  assert.equal(show(text, ['Julie', 'Allard']), text, 'no host with that short form on the roster');
  assert.equal(show('our host sam was great', ['Samuel']), 'our host [sam] was great');
  assert.equal(show('the same sam, an ale and a really good rally', ['Samuel', 'Alessandra']), 'the same sam, an ale and a really good rally');
  assert.equal(show('Alle puzzels waren top. All in all great. Also fun', ['Alessandra', 'Allard']), 'Alle puzzels waren top. All in all great. Also fun');
});

test('two hosts in one review: both marked, on the card, in the dialog and in the translation', () => {
  const d = { at: NOW.toISOString(), items: highlights({ reviews: [rev({ text: 'Het was erg leuk in The Vault. Met veel dank aan Felix en Julie voor de begeleiding\n\n(Translated by Google)\nIt was great fun. Many thanks to Felix and Julie for the guidance' })] }, NOW, ['Felix', 'Julie']) };
  const h = renderReviews(d, d.items, 'en');
  assert.ok(h.includes('<b class="rv-host">Felix</b> en <b class="rv-host">Julie</b>'));
  const m = (n) => `${HOST_ON}${n}${HOST_OFF}`;
  assert.ok(h.match(/data-detail-body="([^"]*)"/)[1].includes(`${m('Felix')} en ${m('Julie')}`));
  assert.ok(h.match(/data-detail-tr="([^"]*)"/)[1].includes(`${m('Felix')} and ${m('Julie')}`));
  assert.ok(h.match(/data-rv-tr="([^"]*)"/)[1].includes(`${m('Felix')} and ${m('Julie')}`));
});
