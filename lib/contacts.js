// "Who to contact" (decision 25, contract A.17): rows OS stores in settings.staticTexts.contacts.
// Validation for the admin PUT, the "applies now" rule (shared with the browser), and the room filter.
import { ROOM_IDS } from './rooms.js';

export const CONTACT_LIMITS = { rows: 12, bytes: 6000, topic: 40, name: 40, group: 60, note: 120, url: 500, shown: 4 };
const FIELDS = new Set(['topic', 'name', 'channel', 'when', 'note', 'urgent', 'url', 'rooms']);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const str = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.length <= max;

export function validateContacts(list) {
  const errors = [];
  const P = 'staticTexts.contacts';
  const err = (path, message) => errors.push({ path: P + path, message });
  if (list === null) return { errors, value: [] };
  if (!Array.isArray(list)) { err('', 'Must be a list of rows, or null'); return { errors, value: [] }; }
  if (list.length > CONTACT_LIMITS.rows) err('', `At most ${CONTACT_LIMITS.rows} rows`);
  if (Buffer.byteLength(JSON.stringify(list), 'utf8') > CONTACT_LIMITS.bytes) err('', `At most ${CONTACT_LIMITS.bytes} bytes`);
  const value = [];
  list.slice(0, CONTACT_LIMITS.rows + 1).forEach((r, i) => {
    const at = `[${i}]`;
    if (!r || typeof r !== 'object' || Array.isArray(r)) { err(at, 'Must be an object'); return; }
    for (const k of Object.keys(r)) if (!FIELDS.has(k)) err(`${at}.${String(k).slice(0, 30)}`, 'Unknown field');
    if (!str(r.topic, 1, CONTACT_LIMITS.topic)) err(`${at}.topic`, `1 to ${CONTACT_LIMITS.topic} characters`);
    if (!str(r.name, 1, CONTACT_LIMITS.name)) err(`${at}.name`, `1 to ${CONTACT_LIMITS.name} characters`);
    const c = r.channel;
    if (!c || typeof c !== 'object' || !['call', 'telegram', 'group'].includes(c.type)) err(`${at}.channel.type`, 'call, telegram or group');
    else if (Object.keys(c).some((k) => k !== 'type' && k !== 'value')) err(`${at}.channel`, 'Only type and value');
    else {
      const v = c.value;
      const ok = c.type === 'call' ? typeof v === 'string' && /^[\d +()-]{6,20}$/.test(v) && (v.match(/\d/g) || []).length >= 6
        : c.type === 'telegram' ? typeof v === 'string' && /^@?[A-Za-z0-9_]{5,32}$/.test(v)
          : str(v, 1, CONTACT_LIMITS.group);
      if (!ok) err(`${at}.channel.value`, { call: 'Phone number: digits, spaces, + ( ) -, 6 to 20 characters', telegram: 'Telegram handle: 5 to 32 letters, digits or _', group: `Group name, 1 to ${CONTACT_LIMITS.group} characters` }[c.type]);
    }
    const w = r.when;
    if (w !== undefined && w !== null) {
      if (typeof w !== 'object' || Array.isArray(w) || Object.keys(w).some((k) => !['days', 'from', 'to'].includes(k))) err(`${at}.when`, '{ days, from, to } or null');
      else {
        if (!Array.isArray(w.days) || !w.days.length || w.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6) || new Set(w.days).size !== w.days.length) err(`${at}.when.days`, 'Distinct weekdays 0 to 6, Monday = 0');
        if (typeof w.from !== 'string' || !HHMM.test(w.from)) err(`${at}.when.from`, 'HH:MM');
        if (typeof w.to !== 'string' || !(HHMM.test(w.to) || w.to === '24:00')) err(`${at}.when.to`, 'HH:MM or 24:00');
        else if (w.from === w.to) err(`${at}.when.to`, 'Must differ from from');
      }
    }
    if (r.note !== undefined && r.note !== null && !(typeof r.note === 'string' && r.note.length <= CONTACT_LIMITS.note)) err(`${at}.note`, `Up to ${CONTACT_LIMITS.note} characters`);
    if (r.urgent !== undefined && typeof r.urgent !== 'boolean') err(`${at}.urgent`, 'true or false');
    if (r.url !== undefined && r.url !== null) {
      let ok = typeof r.url === 'string' && r.url.length <= CONTACT_LIMITS.url;
      if (ok) { try { ok = new URL(r.url).protocol === 'https:'; } catch { ok = false; } }
      if (!ok) err(`${at}.url`, `https:// link, up to ${CONTACT_LIMITS.url} characters`);
    }
    if (r.rooms !== undefined && r.rooms !== null && (!Array.isArray(r.rooms) || r.rooms.some((x) => !ROOM_IDS.includes(x)) || new Set(r.rooms).size !== r.rooms.length)) err(`${at}.rooms`, `Distinct room ids: ${ROOM_IDS.join(', ')}`);
    value.push(r);
  });
  return { errors, value: errors.length ? [] : value.map((r) => ({ ...r })) };
}

// Does a row's window cover this moment? wd: weekday with Monday = 0; mins: minutes since midnight (Amsterdam).
// A window whose "to" is earlier than "from" starts on each listed day and runs into the next day.
// Self-contained on purpose: the browser gets this exact function as text (see lib/render.js).
export function contactActive(when, wd, mins) {
  if (!when) return true;
  const m = (s) => (s === '24:00' ? 1440 : (+s.slice(0, 2)) * 60 + (+s.slice(3, 5)));
  const f = m(when.from), t = m(when.to), days = when.days || [];
  if (f < t) return days.includes(wd) && mins >= f && mins < t;
  return (days.includes(wd) && mins >= f) || (days.includes((wd + 6) % 7) && mins < t);
}

// Weekday (Monday = 0) and minutes since midnight in Europe/Amsterdam. Also shipped to the browser as text.
export function amsNow(d) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Amsterdam', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d).map((x) => [x.type, x.value]));
  return { wd: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(p.weekday), mins: (+p.hour) * 60 + (+p.minute) };
}

// Rows for the rooms this computer is in (no rooms on a row = every room), urgent first, then list order.
export function contactsFor(list, rooms) {
  const rs = Array.isArray(list) ? list : [];
  const mine = rs.filter((r) => !r.rooms || !r.rooms.length || !rooms || r.rooms.some((x) => rooms.includes(x)));
  return [...mine.filter((r) => r.urgent), ...mine.filter((r) => !r.urgent)];
}

// Decision 27: the "Open in Trello" button link. https, host trello.com only, max 500.
export function validTrelloUrl(v) {
  if (typeof v !== 'string' || v.length > CONTACT_LIMITS.url) return false;
  try { const u = new URL(v); return u.protocol === 'https:' && u.hostname === 'trello.com'; } catch { return false; }
}
export const DEMO_TRELLO = 'https://trello.com/c/demo';

// Preview-only demo rows (?demo=contacts): obviously fake names and numbers.
export function demoContacts() {
  return [
    { topic: 'Sick in the weekend', name: 'Alex', channel: { type: 'call', value: '+31 6 0000 0001' }, when: { days: [5, 6], from: '08:00', to: '20:00' }, note: 'Always call, never Telegram', urgent: true },
    { topic: 'Late-night problems', name: 'Alex', channel: { type: 'call', value: '+31 6 0000 0001' }, when: { days: [0, 1, 2, 3, 4, 5, 6], from: '22:00', to: '02:00' }, urgent: true },
    { topic: 'Tech: locks and props', name: 'Sam', channel: { type: 'telegram', value: '@demo_sam' }, when: { days: [0, 1, 2, 3, 4], from: '09:00', to: '18:00' }, url: 'https://trello.com/b/example' },
    { topic: 'Shift swaps', name: 'Host team', channel: { type: 'group', value: 'Demo hosts group' } },
    { topic: 'Bookings and refunds', name: 'Robin', channel: { type: 'call', value: '+31 6 0000 0002' }, when: { days: [0, 1, 2, 3, 4], from: '10:00', to: '17:00' }, note: 'Office hours only' },
    { topic: 'Vault lock 3', name: 'Sam', channel: { type: 'call', value: '+31 6 0000 0003' }, rooms: ['vault'] },
  ];
}
