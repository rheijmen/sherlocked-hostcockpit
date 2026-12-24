// Part 1 of 2026-12-16: staged loading, streamed first load, date next to the clock, voicemail opens Call history,
// notice change animation. Fake data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { streamPage, pageHead, bootScreen, loaderHtml, dayDate, renderPage } from '../lib/render.js';
import { buildModel } from '../lib/view.js';
import { resolveView } from '../lib/rooms.js';

const read = async (stream, until) => {
  const r = stream.getReader(); const dec = new TextDecoder(); const parts = [];
  for (;;) { const { value, done } = await r.read(); if (done) break; parts.push(dec.decode(value)); if (until && parts.length >= until) break; }
  return parts;
};

test('first load: head and loading screen go out before the page is ready, then the page replaces it', async () => {
  let resolve; const pageP = new Promise((r) => { resolve = r; });
  const s = streamPage(pageHead('The Vault', 'en'), bootScreen('en'), pageP);
  const [first] = await read(s, 1).then((x) => x);
  assert.match(first, /^<!doctype html><html lang="en">/);
  assert.match(first, /<div id="boot" class="boot">[\s\S]*Looking up your bookings\.\.\./);
  assert.match(first, /Hmm, this is taking a little longer\./);
  const s2 = streamPage(pageHead('The Vault', 'nl'), bootScreen('nl'), Promise.resolve('<!doctype html><html><head></head><body><main id="main">ok</main></body></html>'));
  const all = (await read(s2)).join('');
  assert.match(all, /Even je boekingen opzoeken/);
  assert.match(all, /getElementById\('boot'\)\?\.remove\(\)<\/script><main id="main">ok<\/main>/);
  assert.equal((all.match(/<body>/g) || []).length, 1, 'one body tag');
  resolve('<body>x</body>');
  const s3 = streamPage('h', '<body>', Promise.reject(new Error('boom')));
  const orig = console.log; console.log = () => {};
  try { assert.match((await read(s3)).join(''), /Could not load bookings[\s\S]*href="\/refresh"/, 'never a blank page'); } finally { console.log = orig; }
});

test('staged loader markup and texts, EN and NL', () => {
  assert.match(loaderHtml('ldPerson'), /data-ld="ldPerson"[\s\S]*class="ld-dots"[\s\S]*Looking up this number in Quinbook/);
  assert.equal(dayDate('2026-12-16', 'en'), 'Wed 16 Dec');
  assert.equal(dayDate('2026-12-16', 'nl'), 'wo 16 dec');
});

test('page: date left of the clock, voicemail data on the snippet, typewriter only on request', () => {
  const D = '2026-12-16';
  const vm = { kind: 'voicemail', id: 'v1', at: `${D}T13:05:00.000Z`, number: '+31600000000', transcript: 'First line.\nSecond line.' };
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T15:00:00`, today: D, tomorrowDate: '2026-12-17', hour: 15, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null, missed: [vm], hotline: '+31500000000' });
  const page = renderPage(m, 'room=vault');
  assert.match(page, /<span class="today-date" id="today-date">Wed 16 Dec<\/span><span id="clock">/);
  assert.match(page, /data-vm="First line\.\nSecond line\." data-vm-head="[0-9:]+ · Voicemail"/);
  assert.match(page, /setTab\(d\.vm\?'hist':/);
  assert.match(page, /const TKA="a"/);
  assert.ok(page.includes("DFMT.format(new Date()).replace(/\\./g,'')"), 'client keeps the escaped dot');
  assert.match(renderPage(m, 'room=vault', { tkAnim: 'b' }), /const TKA="b"/);
  assert.match(page, /stages\(pc,'ldPerson'\)/);
});

test('first load: tomorrow is fetched alongside today, not after it', async () => {
  const { loadModel } = await import('../lib/load.js');
  const { resolveView } = await import('../lib/rooms.js');
  const started = [];
  let releaseToday;
  const todayGate = new Promise((r) => { releaseToday = r; });
  const qb = {
    bookingsForDate: async (d) => { started.push(d); if (started.length === 1) await todayGate; return { rows: [], fetchedAt: Date.now() }; },
    freeSlotsForDate: async () => [],
  };
  const l1 = { shiftsFor: async () => [] };
  const p = loadModel(resolveView({ room: 'vault' }), { date: new Date('2026-12-16T12:00:00Z'), deps: { quinbook: qb, l1nda: l1, notices: async () => [], settings: async () => ({}), gameMessages: async () => null } });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(started, ['2026-12-16', '2026-12-17'], 'both requests started before today answered');
  releaseToday();
  await p;
});

test('refresh failure: access gate has its own line, one quick retry, wake-up refresh', () => {
  const D = '2026-12-16';
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T15:00:00`, today: D, tomorrowDate: '2026-12-17', hour: 15, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null });
  const page = renderPage(m, 'room=vault');
  assert.match(page, /<span class="st-auth" hidden>Access check failed[^<]*<a href="\/refresh" data-refresh>Refresh<\/a><\/span>/);
  assert.match(page, /r\.status===401\|\|r\.status===403\|\|r\.redirected\)\{auth=true;throw 0;\}/);
  assert.match(page, /if\(refFail===1&&!auth\)soon\(\);/);
  assert.match(page, /addEventListener\('pageshow',wake\);window\.addEventListener\('online',wake\)/);
  assert.match(page, /setInterval\(refresh,5\*60\*1000\)/, '5-min timer unchanged');
});

test('person modal: voicemail transcript large and never clamped; Call history scrolls under fixed tabs', async () => {
  const { CSS } = await import('../lib/theme.js');
  assert.match(CSS, /\.mc-vm\.pc-vm\{font-size:1\.35rem;[^}]*-webkit-line-clamp:none/);
  assert.match(CSS, /#tel\.person #tel-pane-hist:not\(\[hidden\]\)\{flex:1;min-height:0;overflow-y:auto/);
});
