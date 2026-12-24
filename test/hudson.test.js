// Mrs. Hudson step 1 (decision 29): switch, snapshot, search, updates, API and markup. Invented data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hudsonEnabled, isDemo, snapshotFromBoard, stripContacts, search, excerpt, updatesFor, demoSnapshot, demoUpdates, loadHudson, renderHudson, HUDSON_STRINGS, BOARDS, KEEP_DAYS } from '../lib/hudson.js';
import { GET } from '../api/hudson.js';
import { renderPage } from '../lib/render.js';
import { buildModel } from '../lib/view.js';
import { resolveView } from '../lib/rooms.js';

const NOW = Date.parse('2026-12-16T12:00:00.000Z');
const DAY = 24 * 3600 * 1000;
const PREVIEW = { VERCEL_ENV: 'preview' };
const PROD = { VERCEL_ENV: 'production' };
const call = async (qs, env) => { const r = await GET(new Request(`https://cockpit.test/api/hudson?${qs}`), { env, now: NOW }); return { status: r.status, body: await r.json() }; };
const model = (lang = 'en') => buildModel({ view: resolveView({ room: 'vault' }), now: '2026-12-16T12:00:00', today: '2026-12-16', tomorrowDate: '2026-12-17', hour: 12, bookings: [], tomorrow: [], shifts: [], notices: [], settings: {}, errors: {}, lang });

test('off by default; on by env; the demo flag works on previews only', () => {
  assert.equal(hudsonEnabled({}, null), false);
  assert.equal(hudsonEnabled(PROD, null), false);
  assert.equal(hudsonEnabled(PROD, 'hudson'), false, 'production ignores ?demo=hudson');
  assert.equal(hudsonEnabled(PREVIEW, 'hudson'), true);
  assert.equal(hudsonEnabled(PREVIEW, 'notice'), false);
  assert.equal(hudsonEnabled({ ...PROD, HUDSON_ENABLED: '1' }, null), true);
  assert.equal(hudsonEnabled({ HUDSON_CHAT_ENABLED: '1' }, null), true, 'old env name still read');
  assert.equal(isDemo('hudson', PROD), false);
});

test('the page carries no Mrs. Hudson markup unless switched on', () => {
  const off = renderPage(model(), 'room=vault', {});
  assert.ok(!off.includes('hud-pill') && !off.includes('hud-panel'));
  const on = renderPage(model(), 'room=vault', { hudson: true, hudsonDemo: true });
  for (const id of ['hud-pill', 'hud-bubble', 'hud-panel', 'hud-updates', 'hud-search', 'hud-q']) assert.ok(on.includes(`id="${id}"`), id);
  assert.match(on, /Demo data/);
  assert.ok(!renderPage(model(), 'room=vault', { hudson: true }).includes('class="hud-demo"'), 'no demo label without the demo flag');
});

test('panel texts follow the page language, English by default', () => {
  assert.match(renderHudson(model('nl'), {}), /Zoeken/);
  assert.match(renderHudson(model('en'), {}), /Search/);
  assert.deepEqual(Object.keys(HUDSON_STRINGS.nl).sort(), Object.keys(HUDSON_STRINGS.en).sort(), 'every text exists in both languages');
});

test('the Ask tab is shown as coming later and cannot be used', () => {
  assert.match(renderHudson(model(), {}), /<button class="hud-tab" role="tab" type="button" disabled[^>]*>Ask · coming later/);
});

test('page config is safe inside a script tag', () => {
  const m = model(); m.view = { ...m.view, id: 'vault</script><script>alert(1)' };
  assert.ok(!renderHudson(m, {}).includes('</script><script>alert(1)'));
});

test('snapshot: only boards in scope, open cards on open lists, with a link', () => {
  const board = (name) => ({ name, lists: [{ id: 'a', name: 'Open', closed: false }, { id: 'b', name: 'Old', closed: true }], cards: [
    { id: 1, idList: 'a', closed: false, name: 'Keep', desc: 'text', shortUrl: 'https://www.example.com/c/1' },
    { id: 2, idList: 'b', closed: false, name: 'On a closed list', desc: '', shortUrl: 'https://www.example.com/c/2' },
    { id: 3, idList: 'a', closed: true, name: 'Archived', desc: '', shortUrl: 'https://www.example.com/c/3' },
    { id: 4, idList: 'a', closed: false, name: 'No link', desc: '' },
  ] });
  const snap = snapshotFromBoard(board('The Vault'));
  assert.deepEqual(snap.map((e) => e.title), ['Keep']);
  assert.equal(snap[0].room, 'vault');
  assert.equal(snapshotFromBoard(board('General Information'))[0].room, null);
  for (const out of ['MT private', 'Stock', "Alchemist Upgrades 25'", 'Maintenance']) assert.deepEqual(snapshotFromBoard(board(out)), [], out);
  assert.deepEqual(Object.keys(BOARDS).sort(), ['Beurs Operations', 'General Information', 'The Alchemist', 'The Architect', 'The Vault']);
});

test('staff phone numbers and e-mail addresses never reach the snapshot', () => {
  assert.equal(stripContacts('Call 06 12345678 or mail help@example.com'), 'Call [see Who to contact] or mail [see Who to contact]');
  assert.equal(stripContacts('Game starts 19:30 on 12-12-2026, 4 players'), 'Game starts 19:30 on 12-12-2026, 4 players');
  const snap = snapshotFromBoard({ name: 'General Information', lists: [{ id: 'a', name: 'L' }], cards: [{ id: 1, idList: 'a', name: 'Who', desc: 'Ring +31 20 000 0000', shortUrl: 'https://www.example.com/c/1' }] });
  assert.ok(!/\d{3}/.test(snap[0].text));
  for (const e of demoSnapshot()) assert.ok(!/\d{7,}|@/.test(`${e.title} ${e.text}`.replace(/\s/g, '')), e.id);
});

test('a member-posted update has a readable label in both languages', () => {
  assert.equal(HUDSON_STRINGS.en.by_member, 'Team');
  assert.equal(HUDSON_STRINGS.nl.by_member, 'Team');
});

test('search finds the right card, own room first, nothing for unknown words', () => {
  const snap = demoSnapshot();
  assert.equal(search(snap, 'door sticks', { room: 'vault' })[0].id, 'demo-v1');
  assert.equal(search(snap, 'who call')[0].id, 'demo-g1');
  assert.equal(search(snap, 'reset checklist', { room: 'architect' })[0].id, 'demo-a2', 'same score: the host room wins');
  assert.equal(search(snap, 'reset checklist', { room: 'vault' })[0].id, 'demo-v2');
  assert.deepEqual(search(snap, 'parking garage'), []);
  assert.deepEqual(search(snap, ''), []);
  assert.deepEqual(search(snap, 'a b'), [], 'words under three letters are ignored');
  assert.equal(search(snap, 'PROJECTOR')[0].id, 'demo-a1', 'case does not matter');
  assert.ok(search(snap, 'the').length <= 8);
  const r = search(snap, 'door')[0];
  assert.deepEqual(Object.keys(r).sort(), ['board', 'excerpt', 'id', 'list', 'title', 'url']);
});

test('a card that matches more of the words ranks above one that repeats a single word', () => {
  const e = (id, title, text) => ({ id, board: 'The Vault', room: 'vault', list: 'L', title, text, url: 'https://www.example.com/x' });
  const snap = [e('one', 'Door door door', 'door door'), e('both', 'Lock', 'the door has a lock')];
  assert.equal(search(snap, 'door lock')[0].id, 'both');
});

test('excerpt is short and ends on a word', () => {
  const x = excerpt('word '.repeat(100));
  assert.ok(x.length <= 183 && x.endsWith('...'));
  assert.equal(excerpt('  short   text '), 'short text');
});

test('updates: own room and all rooms, newest first, kept eight weeks at most', () => {
  const ups = updatesFor(demoUpdates(NOW), ['vault'], NOW);
  assert.deepEqual(ups.map((u) => u.id), ['demo-u1', 'demo-u2', 'demo-u3', 'demo-u6']);
  assert.ok(ups.every((u) => u.room === 'vault' || u.room === 'all'));
  assert.equal(ups[1].kind, 'fault');
  assert.equal(KEEP_DAYS, 56);
  const old = [{ id: 'x', room: 'vault', text: 'Old thing here', postedAt: new Date(NOW - 57 * DAY).toISOString() }, { id: 'f', room: 'vault', text: 'From the future', postedAt: new Date(NOW + DAY).toISOString() }];
  assert.deepEqual(updatesFor(old, ['vault'], NOW), []);
});

test('updates with a phone number, e-mail address or link are dropped by the fixed notice rules', () => {
  const at = new Date(NOW - DAY).toISOString();
  const ups = updatesFor([
    { id: 'a', room: 'vault', text: 'Guest left a bag, call 06 12345678', postedAt: at },
    { id: 'b', room: 'vault', text: 'Mail someone@example.com about it', postedAt: at },
    { id: 'c', room: 'vault', text: 'See https://www.example.com/x', postedAt: at },
    { id: 'd', room: 'vault', text: 'Clean update', postedAt: at, url: 'javascript:alert(1)' },
  ], ['vault'], NOW);
  assert.deepEqual(ups.map((u) => u.id), ['d']);
  assert.equal(ups[0].url, null, 'only https links are passed on');
});

test('without the demo flag there is no data at all in this step', async () => {
  assert.deepEqual(await loadHudson({ demo: false }), { snapshot: [], updates: [], demo: false });
  assert.ok((await loadHudson({ demo: true, now: NOW })).snapshot.length > 5);
});

test('API: 404 when off, also in production with the demo flag', async () => {
  assert.equal((await call('view=vault', {})).status, 404);
  assert.equal((await call('view=vault&demo=hudson', PROD)).status, 404);
  assert.equal((await call('view=nowhere&demo=hudson', PREVIEW)).status, 404);
});

test('API: updates for the room, search results for a query', async () => {
  const u = await call('view=vault&demo=hudson', PREVIEW);
  assert.equal(u.status, 200);
  assert.equal(u.body.updates.length, 4);
  assert.equal(u.body.roomNames.vault, 'The Vault');
  const s = await call('view=architect&demo=hudson&q=projector', PREVIEW);
  assert.equal(s.body.results[0].id, 'demo-a1');
  assert.ok(!('updates' in s.body));
  assert.deepEqual((await call('view=vault&demo=hudson&q=', PREVIEW)).body.results, []);
  assert.deepEqual((await call(`view=vault&demo=hudson&q=${'x'.repeat(500)}`, PREVIEW)).body.results, []);
});

test('API: switched on in production without a source gives empty lists, not demo data', async () => {
  const env = { ...PROD, HUDSON_ENABLED: '1' };
  assert.deepEqual((await call('view=vault', env)).body.updates, []);
  assert.deepEqual((await call('view=vault&q=door', env)).body.results, []);
  assert.deepEqual((await call('view=vault&demo=hudson&q=door', env)).body.results, [], 'the demo flag adds nothing in production');
});

test('the panel is a drawer over the page: a scrim, and no rule that resizes or moves the page', async () => {
  const { HUDSON_CSS } = await import('../lib/hudson.js');
  const page = renderPage(model(), 'room=vault', { hudson: true });
  assert.ok(page.includes('id="hud-scrim" hidden'));
  assert.ok(!/hud-open|(^|[},])\s*(body|main|#main)\b/m.test(HUDSON_CSS), 'opening the drawer must not change the page layout');
  assert.match(HUDSON_CSS, /prefers-reduced-motion:reduce\)\{#hud-panel\{animation:none/);
  const z = (id) => Number(HUDSON_CSS.match(new RegExp(`#${id}\\{[^}]*z-index:(\\d+)`))[1]);
  assert.ok(z('hud-panel') > z('hud-scrim') && z('hud-scrim') >= 1000, 'far above everything on the page');
  const { CSS, FLOATER_CSS } = await import('../lib/theme.js');
  const pageMax = Math.max(...[...`${CSS}${FLOATER_CSS}`.matchAll(/z-index:(\d+)/g)].map((m) => Number(m[1])));
  assert.ok(pageMax < z('hud-scrim'), `no page style may reach the scrim (page max ${pageMax})`);
  assert.match(HUDSON_CSS, /#hud-scrim\{position:fixed;inset:0;[^}]*rgba\(0,0,0,\.6\)/, 'the scrim covers the whole viewport, bar included');
  assert.match(HUDSON_CSS, /#hud-panel\{position:fixed;right:0;top:0;bottom:0;/, 'the drawer runs from the very top to the bottom');
});
