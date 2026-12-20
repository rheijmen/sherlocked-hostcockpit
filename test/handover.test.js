// Handover note between hosts (2026-12-16). Fake names only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryKv } from '../lib/kv.js';
import { handoverEnabled, checkNote, writeNote, outgoingNote, incomingNote, markRead, withHandoverNotice, HO_MAX } from '../lib/handover.js';
import { buildModel } from '../lib/view.js';
import { renderPage, renderMain } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';

const at = (s) => new Date(s);

test('switch: off by default, on with HANDOVER_ENABLED=1, demo only off production', () => {
  assert.equal(handoverEnabled({}), false);
  assert.equal(handoverEnabled({ HANDOVER_ENABLED: '1' }), true);
  assert.equal(handoverEnabled({ VERCEL_ENV: 'preview' }, 'handover'), true);
  assert.equal(handoverEnabled({ VERCEL_ENV: 'production' }, 'handover'), false);
});

test('note text rules: required, max 300, no phone, e-mail or link; sender name sanitised', () => {
  assert.equal(checkNote({ text: ' ' }).error, 'empty');
  assert.equal(checkNote({ text: 'x'.repeat(HO_MAX + 1) }).error, 'too_long');
  assert.equal(checkNote({ text: 'Call 06 1234 5678' }).error, 'not_allowed');
  assert.equal(checkNote({ text: 'mail a@b.nl' }).error, 'not_allowed');
  assert.equal(checkNote({ text: 'see www.example.com' }).error, 'not_allowed');
  assert.deepEqual(checkNote({ text: 'All set. Have a good day!', from: 'Alex' }), { text: 'All set. Have a good day!', from: 'Alex' });
  assert.equal(checkNote({ text: 'ok', from: '<script>' }).from, '');
});

test('lifecycle: write today, envelope tomorrow, read once (shared), notice for the rest of that day, gone the day after', async () => {
  const kv = createMemoryKv({ now: () => Date.now() });
  const o = (d) => ({ kv, now: at(d) });
  assert.equal((await writeNote('vault', { text: 'Everything ready. Have a good day!', from: 'Alex' }, o('2026-12-16T21:10:00Z'))).note.date, '2026-12-16');
  assert.equal((await outgoingNote('vault', o('2026-12-16T21:30:00Z'))).text, 'Everything ready. Have a good day!');
  assert.equal(await incomingNote('vault', o('2026-12-16T22:30:00Z')), null, 'not for the same day');
  const w2 = await writeNote('vault', { text: 'Updated: all set.', from: 'Alex' }, o('2026-12-16T21:40:00Z'));
  assert.equal(w2.note.text, 'Updated: all set.', 'writing again replaces');
  const inc = await incomingNote('vault', o('2026-12-17T09:00:00Z'));
  assert.equal(inc.text, 'Updated: all set.'); assert.equal(inc.readAt, null);
  assert.equal(await incomingNote('architect', o('2026-12-17T09:00:00Z')), null, 'per room');
  await markRead('vault', o('2026-12-17T09:05:00Z'));
  const again = await incomingNote('vault', o('2026-12-17T15:00:00Z'));
  assert.ok(again.readAt, 'second computer sees it as read');
  const view = resolveView({ room: 'vault' });
  const env = { HANDOVER_ENABLED: '1' };
  const withN = await withHandoverNotice([{ id: 'n1', text: 'x', priority: 'normal' }], view, { env, kv, lang: 'en', now: at('2026-12-17T15:00:00Z') });
  assert.equal(withN.length, 2); assert.equal(withN[0].text, 'Note from Alex'); assert.equal(withN[0].detail.body, 'Updated: all set.');
  assert.equal(await incomingNote('vault', o('2026-12-18T09:00:00Z')), null, 'read on an earlier day: done');
  assert.equal((await withHandoverNotice([], view, { env: {}, kv, now: at('2026-12-17T15:00:00Z') })).length, 0, 'feature off: nothing added');
  // Unread and 48 h old: expired.
  await writeNote('alchemist', { text: 'Note.' }, o('2026-12-16T08:00:00Z'));
  assert.equal(await incomingNote('alchemist', o('2026-12-18T09:00:00Z')), null);
  assert.ok((await writeNote('vault', { text: '' }, o('2026-12-17T21:00:00Z'))).deleted);
});

test('page: Tomorrow label with tomorrow\'s host, envelope on the home room, prompt in the last hour, dialog and overlay', () => {
  const D = '2026-12-16';
  const shifts = [
    { room: 'vault', firstName: 'Jeroen', date: D, start: `${D}T12:00:00`, end: `${D}T23:00:00` },
    { room: 'vault', firstName: 'Sanne', date: '2026-12-17', start: '2026-12-17T10:00:00', end: '2026-12-17T18:00:00' },
  ];
  const m = buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T21:00:00`, today: D, tomorrowDate: '2026-12-17', hour: 21, bookings: [], tomorrow: [], shifts, notices: [], settings: null });
  assert.doesNotMatch(renderMain(m), /ho-btn/, 'off: nothing');
  m.handover = true;
  const html = renderPage(m, 'room=vault');
  assert.match(html, /Tomorrow · <span class="tm-date">Thu 17 Dec<\/span> <span class="ho-who">· Host: <b>Sanne<\/b> 10:00<\/span><button type="button" class="ho-btn" data-ho-write/);
  assert.match(html, /data-ho-from-name="Jeroen"/);
  assert.match(html, /class="ho-prompt"[^>]*data-ho-after="2026-12-16T22:00:00" hidden/);
  assert.match(html, /<dialog class="msg ho-dlg" id="ho-dlg">/); assert.match(html, /id="ho-env" class="ho-env" hidden/);
  assert.match(html, /const HO=\{"room":"vault","demo":false\}/);
  assert.match(html, /no guest names/);
});

test('close and delete: removes only today\'s incoming note, keeps the one written for tomorrow; none = null; demo', async () => {
  const { deleteIncoming } = await import('../lib/handover.js');
  const kv = createMemoryKv({ now: () => Date.now() });
  const o = (d) => ({ kv, now: at(d) });
  await writeNote('architect', { text: 'All set for the Dutch reset.', from: 'Alex' }, o('2026-12-17T21:00:00Z'));
  await markRead('architect', o('2026-12-18T09:00:00Z'));
  await writeNote('architect', { text: 'For tomorrow: new batteries in drawer 2.', from: 'Sam' }, o('2026-12-18T11:00:00Z'));
  const gone = await deleteIncoming('architect', o('2026-12-18T12:00:00Z'));
  assert.equal(gone.text, 'All set for the Dutch reset.');
  assert.equal(await incomingNote('architect', o('2026-12-18T12:01:00Z')), null, 'gone from the bar and the envelope');
  assert.equal((await outgoingNote('architect', o('2026-12-18T12:01:00Z'))).text, 'For tomorrow: new batteries in drawer 2.', 'outgoing kept');
  assert.equal(await deleteIncoming('architect', o('2026-12-18T12:02:00Z')), null, 'nothing left: no-op');
  assert.equal(await deleteIncoming('vault', o('2026-12-18T12:00:00Z')), null);
  const env = { HANDOVER_ENABLED: '1' };
  assert.equal((await withHandoverNotice([], resolveView({ room: 'architect' }), { env, kv, now: at('2026-12-18T12:05:00Z') })).length, 0, 'no bar item after delete');
  const dkv = createMemoryKv({ now: () => Date.now() });
  const d = { kv: dkv, now: at('2026-12-18T10:00:00Z'), demo: true };
  await markRead('vault', d);
  assert.ok(await deleteIncoming('vault', d));
});

test('both buttons only on the handover note; writer warning says the screen is public', () => {
  const D = '2026-12-18';
  const m = buildModel({ view: resolveView({ room: 'architect' }), now: `${D}T12:00:00`, today: D, tomorrowDate: '2026-12-19', hour: 12, bookings: [], tomorrow: [], shifts: [],
    notices: [{ id: 'handover', text: 'Note from Alex', priority: 'normal', rooms: ['architect'], detail: { body: 'All set.', url: '' } }, { id: 'n2', text: 'Lock 3', priority: 'normal', rooms: [], detail: { body: 'Spare key', url: '' } }], settings: null });
  m.handover = true;
  const html = renderPage(m, 'room=architect');
  assert.match(html, /data-detail-title="Note from Alex" data-handover="1"/);
  assert.doesNotMatch(html, /data-detail-title="Lock 3" data-handover/);
  assert.match(html, /<button type="submit" id="ntc-close" autofocus>Close<\/button><button type="button" id="ntc-delete" class="btn-quiet ho-del" hidden>Close and delete note<\/button>/);
  assert.match(html, /db\.hidden=!hd2/); assert.match(html, /textContent=hd2\?L\.hoCloseNote:L\.close/);
  assert.match(html, /action:'delete'/); assert.match(html, /L\.hoDeleteConfirm/, 'two-step');
  assert.doesNotMatch(html, /unread/);
  assert.match(html, /<p class="ho-rule">Everyone at this computer can read this note\. You can address a colleague by name, but keep it about the work: nothing personal or sensitive/);
  m.handover = false;
  assert.doesNotMatch(renderPage(m, 'room=architect'), /id="ntc-delete"/, 'feature off: no button');
});
