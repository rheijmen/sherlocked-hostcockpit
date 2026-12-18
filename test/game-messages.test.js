// Game messages (Rik, 2026-12-14). Invented names and numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_MESSAGES, gmFill, gmDue, gmAt, gmClock, hasGameMessages } from '../lib/game-messages.js';
import { renderPage, missedCard } from '../lib/render.js';
import { buildModel } from '../lib/view.js';
import { resolveView } from '../lib/rooms.js';

const V = GAME_MESSAGES.vault;
const S = '2026-12-12T19:00:00';

test('rooms: Vault has 4 steps, Alchemist 1; Architect and Brain Fog none in this build', () => {
  assert.deepEqual(V.map((m) => m.label), ['Invite', 'Start', 'Codename', 'Walkie']);
  assert.deepEqual(GAME_MESSAGES.alchemist.map((m) => m.label), ['Invite']);
  assert.equal(hasGameMessages('architect'), false);
  assert.equal(hasGameMessages('brain-fog'), false);
});

test('texts: start time filled in, codename only when typed, Alchemist start time', () => {
  assert.match(gmFill(V[0], S), /parking lot at 19:00 precisely and await further instructions\.\nPlease confirm this message\.$/);
  assert.equal(gmFill(V[1], S), 'Are you in position?');
  assert.match(gmFill(V[3], S), /^Alright, Team \{team_codename\} Call me Alpha\./, 'placeholder stays until the host types the codename');
  assert.match(gmFill(V[3], S, 'Testfox'), /^Alright, Team Testfox Call me Alpha\./);
  const al = gmFill(GAME_MESSAGES.alchemist[0], S);
  assert.match(al, /Please be at Beursplein 1 at 19:00 and wait to be picked up\./);
  assert.doesNotMatch(al, /\{start_time\}/);
});

test('when: invite 60 min before; start at +3, Turbo at the start; reply-driven ones have no clock', () => {
  assert.equal(gmAt(V[0], false), -60);
  assert.equal(gmAt(V[1], false), 3);
  assert.equal(gmAt(V[1], true), 0);
  assert.equal(gmAt(V[2], false), null);
  assert.equal(gmClock(S, -60), '18:00');
  assert.equal(gmClock('2026-12-12T23:30:00', 45), '00:15');
});

test('due now: invite before the start, Start from its time, nothing long before or after the game', () => {
  assert.equal(gmDue(V, S, '2026-12-12T18:10:00', false, 80), 0);
  assert.equal(gmDue(V, S, '2026-12-12T19:02:00', false, 80), 0, 'normal day: Start is due from 19:03');
  assert.equal(gmDue(V, S, '2026-12-12T19:03:00', false, 80), 1);
  assert.equal(gmDue(V, S, '2026-12-12T19:00:00', true, 80), 1, 'Turbo: Start is due at the start');
  assert.equal(gmDue(V, S, '2026-12-12T16:30:00', false, 80), null);
  assert.equal(gmDue(V, S, '2026-12-12T20:30:00', false, 80), null);
  assert.equal(gmDue(GAME_MESSAGES.alchemist, S, '2026-12-12T18:30:00', false, 90), null, 'no clock rule: no ring');
});

const D = '2026-12-12';
const g = (room, s, e, x = {}) => ({ room, start: `${D}T${s}:00`, end: `${D}T${e}:00`, firstName: 'Testa', phone: '+31 6 00000001', players: 4, language: 'en', note: null, unpaid: false, toPay: null, orderUrl: '#', ...x });

test('page: Game tab exists (hidden until it applies), steps area, codename field; Send message keeps its prefill', () => {
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T18:10:00`, today: D, tomorrowDate: '2026-12-13', hour: 18, bookings: [g('vault', '19:00', '20:20')], tomorrow: [], shifts: [], notices: [], settings: null });
  const page = renderPage(m, 'room=vault');
  assert.match(page, /role="tab" id="tel-tab-game" data-tab="game"[^>]*hidden>Game<\/button><button[^>]*id="tel-tab-msg"/, 'Game is the first tab');
  assert.match(page, /id="gm-steps"/);
  assert.match(page, /id="gm-name-wrap" hidden/);
  assert.match(page, /data-room="vault" data-short="Vault" data-minutes="80"/);
  assert.match(page, /class="phone"[^>]*data-start="2026-12-12T19:00:00"[^>]*data-phone="\+31 6 00000001"[^>]*data-room="vault"/);
  assert.match(page, /id="tel-open-msg"/);
});

test('hotline row: Game data only for a booking today in a room with game messages, not yet finished', () => {
  const base = { view: resolveView({ room: 'vault' }), today: D, tomorrowDate: '2026-12-13', tomorrow: [], shifts: [], notices: [], settings: null, hotline: '+31200000000' };
  const call = [{ kind: 'call', id: 'c1', at: `${D}T15:00:00+00:00`, number: '+31600000002', status: 'missed' }];
  const bookings = [g('vault', '19:00', '20:20', { firstName: 'Testcap', phone: '+31 6 00000002' })];
  const before = missedCard(buildModel({ ...base, now: `${D}T18:00:00`, hour: 18, bookings, missed: call }));
  assert.match(before, /data-src="hotline" data-game-room="vault" data-game-start="2026-12-12T19:00:00" data-game-phone="\+31 6 00000002"/);
  const after = missedCard(buildModel({ ...base, now: `${D}T20:30:00`, hour: 20, bookings, missed: call }));
  assert.doesNotMatch(after, /data-game-room/, 'game over: no Game tab');
  const arch = missedCard(buildModel({ ...base, now: `${D}T18:00:00`, hour: 18, bookings: [g('architect', '19:00', '20:00', { phone: '+31 6 00000002' })], missed: call }));
  assert.doesNotMatch(arch, /data-game-room/, 'Architect is not part of this build');
});

test('every modal: no [x] (removed again, Rik 2026-12-15); Close docked at the bottom; text area grows', () => {
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T18:10:00`, today: D, tomorrowDate: '2026-12-13', hour: 18, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null });
  const page = renderPage(m, 'room=vault');
  assert.doesNotMatch(page, /x-close|tel-x/);
  assert.match(page, /grid-template-areas:'left right' 'status status' 'actions actions'/, 'Close is the last row');
  assert.match(page, /#tel\.person \.tel-card textarea\{flex:1;/);
});

test('texts from OS reach the page; "<" cannot break out of the script', () => {
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T18:10:00`, today: D, tomorrowDate: '2026-12-13', hour: 18, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null });
  m.gameRooms = { vault: [{ id: 'a', label: 'Hello', text: 'Hi </script><b>x</b> at {start_time}', whenText: '', timing: { type: 'manual' }, requires: [] }], architect: [], alchemist: [], 'brain-fog': [] };
  const page = renderPage(m, 'room=vault');
  assert.match(page, /const GM=\{"vault":\[\{"id":"a","label":"Hello","text":"Hi \\u003c\/script>\\u003cb>x\\u003c\/b> at \{start_time\}"/);
  assert.doesNotMatch(page, /Hi <\/script>/);
});

test('{meet_time}: Vault invite says start + 3 on a normal day, the start on a Turbo day; other rooms unaffected', async () => {
  const { DEFAULT_ROOMS, gmFill, gmMeet } = await import('../lib/game-messages.js');
  const vault = DEFAULT_ROOMS.vault;
  const invite = vault.find((m) => m.id === 'invite');
  assert.match(invite.text, /\{meet_time\} precisely/);
  assert.equal(gmMeet(vault, false), 3); assert.equal(gmMeet(vault, true), 0);
  assert.match(gmFill(invite, '2026-12-16T14:00:00', '', gmMeet(vault, false)), /at 14:03 precisely/);
  assert.match(gmFill(invite, '2026-12-19T13:30:00', '', gmMeet(vault, true)), /at 13:30 precisely/);
  assert.match(gmFill(invite, '2026-12-16T23:58:00', '', gmMeet(vault, false)), /at 00:01 precisely/);
  const alch = DEFAULT_ROOMS.alchemist;
  assert.equal(gmMeet(alch, false), 0, 'no after_start message: meet = start');
  assert.match(gmFill(alch[0], '2026-12-16T14:00:00', '', gmMeet(alch, false)), /Beursplein 1 at 14:00/);
  assert.equal(gmMeet(DEFAULT_ROOMS.architect, false), 0);
  assert.match(gmFill({ text: 'Start {start_time}, meet {meet_time}' }, '2026-12-16T14:00:00', '', 3), /Start 14:00, meet 14:03/);
});
