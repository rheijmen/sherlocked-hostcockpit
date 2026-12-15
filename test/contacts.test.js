// "Who to contact" (decision 25, A.17). Fake names and numbers only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateContacts, contactActive, amsNow, contactsFor, demoContacts } from '../lib/contacts.js';
import { validateStaticTexts } from '../lib/admin.js';
import { buildModel } from '../lib/view.js';
import { renderMain, fmtWhen } from '../lib/render.js';
import { resolveView } from '../lib/rooms.js';

const row = (x = {}) => ({ topic: 'Sick in the weekend', name: 'Alex', channel: { type: 'call', value: '+31 6 0000 0001' }, ...x });

test('validation: good rows pass, each bad field has its own path', () => {
  assert.deepEqual(validateContacts(demoContacts()).errors, []);
  assert.deepEqual(validateContacts(null), { errors: [], value: [] }, 'null clears');
  const paths = (list) => validateContacts(list).errors.map((e) => e.path);
  assert.deepEqual(paths([row({ topic: '' })]), ['staticTexts.contacts[0].topic']);
  assert.deepEqual(paths([row({ channel: { type: 'call', value: 'call me' } })]), ['staticTexts.contacts[0].channel.value']);
  assert.deepEqual(paths([row({ channel: { type: 'telegram', value: '@ab' } })]), ['staticTexts.contacts[0].channel.value']);
  assert.deepEqual(paths([row({ channel: { type: 'sms', value: 'x' } })]), ['staticTexts.contacts[0].channel.type']);
  assert.deepEqual(paths([row({ when: { days: [7], from: '9:00', to: '25:00' } })]).sort(),
    ['staticTexts.contacts[0].when.days', 'staticTexts.contacts[0].when.from', 'staticTexts.contacts[0].when.to']);
  assert.deepEqual(paths([row({ when: { days: [1], from: '10:00', to: '10:00' } })]), ['staticTexts.contacts[0].when.to']);
  assert.deepEqual(paths([row({ when: { days: [1], from: '00:00', to: '24:00' } })]), [], '24:00 allowed as end');
  assert.deepEqual(paths([row({ url: 'http://example.com' })]), ['staticTexts.contacts[0].url']);
  assert.deepEqual(paths([row({ rooms: ['lobby'] })]), ['staticTexts.contacts[0].rooms']);
  assert.deepEqual(paths([row({ pin: '1234' })]), ['staticTexts.contacts[0].pin'], 'unknown field');
  assert.deepEqual(paths([row({ urgent: 'yes' })]), ['staticTexts.contacts[0].urgent']);
  assert.deepEqual(paths(Array.from({ length: 13 }, () => row())), ['staticTexts.contacts']);
  assert.deepEqual(paths(Array.from({ length: 12 }, () => row({ note: 'x'.repeat(120), url: 'https://example.com/' + 'p'.repeat(400) }))), ['staticTexts.contacts'], 'byte cap');
  assert.deepEqual(paths({}), ['staticTexts.contacts']);
  const st = validateStaticTexts({ contacts: [row({ channel: { type: 'group', value: '' } })] });
  assert.deepEqual(st.errors.map((e) => e.path), ['staticTexts.contacts[0].channel.value']);
  assert.equal(validateStaticTexts({ contacts: [row()] }).value.contacts.length, 1);
});

test('time windows: plain, past midnight, always, end of day', () => {
  const day = { days: [0, 1, 2, 3, 4], from: '09:00', to: '18:00' };
  assert.equal(contactActive(day, 0, 9 * 60), true);
  assert.equal(contactActive(day, 0, 18 * 60), false, 'end is exclusive');
  assert.equal(contactActive(day, 5, 12 * 60), false, 'Saturday not listed');
  const night = { days: [4], from: '22:00', to: '02:00' }; // Friday night
  assert.equal(contactActive(night, 4, 23 * 60), true, 'Friday 23:00');
  assert.equal(contactActive(night, 5, 60), true, 'Saturday 01:00 belongs to Friday');
  assert.equal(contactActive(night, 5, 23 * 60), false, 'Saturday 23:00 is not listed');
  assert.equal(contactActive(night, 4, 60), false, 'Friday 01:00 belongs to Thursday');
  assert.equal(contactActive(null, 3, 0), true);
  assert.equal(contactActive({ days: [6], from: '00:00', to: '24:00' }, 6, 1439), true);
  assert.deepEqual(amsNow(new Date('2026-12-12T22:30:00Z')), { wd: 5, mins: 23 * 60 + 30 }, 'Saturday 23:30 in Amsterdam (winter, UTC+1)');
  assert.deepEqual(amsNow(new Date('2026-07-05T22:30:00Z')), { wd: 0, mins: 30 }, 'summer time: Monday 00:30');
});

test('room filter and order: rows for this room, urgent first', () => {
  const list = [row({ topic: 'A' }), row({ topic: 'B', urgent: true }), row({ topic: 'C', rooms: ['alchemist'] }), row({ topic: 'D', rooms: ['vault'] })];
  assert.deepEqual(contactsFor(list, ['vault']).map((r) => r.topic), ['B', 'A', 'D']);
  assert.deepEqual(contactsFor(undefined, ['vault']), []);
});

test('fmtWhen: runs of days, every day, always', () => {
  assert.equal(fmtWhen(null), 'Always');
  assert.equal(fmtWhen({ days: [0, 1, 2, 3, 4], from: '09:00', to: '18:00' }), 'Mon–Fri 09:00–18:00');
  assert.equal(fmtWhen({ days: [6, 5], from: '08:00', to: '20:00' }), 'Sat, Sun 08:00–20:00');
  assert.equal(fmtWhen({ days: [0, 1, 2, 3, 4, 5, 6], from: '22:00', to: '02:00' }), 'Every day 22:00–02:00');
});

test('room page: block shows only rows that apply now, at most 4; empty list falls back to on-call text', () => {
  const D = '2026-12-12';
  const m = (contacts, onCall = null) => buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T12:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 12, bookings: [], tomorrow: [], shifts: [], notices: [], settings: { staticTexts: { contacts, onCall } } });
  const html = renderMain(m([row({ topic: 'Never now', when: { days: [0], from: '00:00', to: '00:01' } }), ...Array.from({ length: 5 }, (_, i) => row({ topic: `Now ${i}` }))], 'Note line'));
  assert.match(html, /Who to contact/);
  assert.equal((html.match(/class="ct-row[^"]*"[^>]*data-when="null">/g) || []).length, 4, 'four shown now');
  assert.match(html, /Never now<\/span>[\s\S]*?data-staff="1"/);
  assert.match(html, /data-when="\{&quot;days&quot;:\[0\][^"]*" hidden>/, 'not-now row hidden');
  assert.match(html, /class="ct-none dim" hidden/);
  assert.match(html, /Note line/, 'onCall stays as a note');
  assert.match(html, /<template id="ct-all-tpl">[\s\S]*<h4>Alex<\/h4>/);
  const none = renderMain(m([row({ when: { days: [0], from: '00:00', to: '00:01' } })]));
  assert.match(none, /class="ct-none dim">Nobody listed for right now/);
  const tg = renderMain(m([row({ channel: { type: 'telegram', value: 'demo_sam' }, url: 'https://example.com/x' })]));
  assert.match(tg, /Telegram @demo_sam/); assert.doesNotMatch(tg, /t\.me/); assert.match(tg, /href="https:\/\/example\.com\/x" target="_blank"/);
  const fallback = renderMain(m([], 'Call the office'));
  assert.match(fallback, /On call<\/h3><\/div><div class="oncall">Call the office/);
  assert.doesNotMatch(fallback, /Who to contact/);
});

test('Open in Trello (decision 27): validation, button on both cards, none without a link', async () => {
  const { validateStaticTexts } = await import('../lib/admin.js');
  const ok = (v) => validateStaticTexts({ contactsUrl: v });
  assert.equal(ok('https://trello.com/c/abc').value.contactsUrl, 'https://trello.com/c/abc');
  assert.equal(ok(null).value.contactsUrl, null); assert.equal(ok('').value.contactsUrl, null);
  for (const bad of ['http://trello.com/c/a', 'https://evil.com/trello.com', 'https://trello.com.evil.com/x', 'https://trello.com/' + 'x'.repeat(500), 5])
    assert.deepEqual(ok(bad).errors.map((e) => e.path), ['staticTexts.contactsUrl'], String(bad).slice(0, 40));
  const D = '2026-12-12';
  const m = (st) => buildModel({ view: resolveView({ room: 'vault' }), now: `${D}T12:00:00`, today: D, tomorrowDate: '2026-12-13', hour: 12, bookings: [], tomorrow: [], shifts: [], notices: [], settings: { staticTexts: st } });
  const btn = /<a class="btn-quiet cal-link ct-trello" href="https:\/\/trello\.com\/c\/demo" target="_blank" rel="noopener noreferrer">Open in Trello<\/a>/;
  assert.match(renderMain(m({ contacts: [row()], contactsUrl: 'https://trello.com/c/demo' })), btn);
  assert.match(renderMain(m({ contacts: [], contactsUrl: 'https://trello.com/c/demo' })), btn, 'also on the old On call card');
  assert.doesNotMatch(renderMain(m({ contacts: [row()] })), /Open in Trello/);
  assert.doesNotMatch(renderMain(m({ contacts: [row()], contactsUrl: 'https://evil.com/x' })), /Open in Trello/, 'bad stored value is ignored');
});
