// Made-up data for the introduction video. Nothing here is real: no guest, no host, no number, no call.
// Day 1 is the afternoon shift the video walks through; day 2 is the next morning (the handover note arrives).
export const DAY1 = '2026-12-17'; // a Thursday: no Turbo day, so the Vault invite says start + 3 minutes
export const DAY2 = '2026-12-18';
export const CLOCK = { 1: `${DAY1}T14:42:10+01:00`, 2: `${DAY2}T10:12:20+01:00` };

const order = (n) => `https://quinbook.com/seller/bookings/order/${n}`;
const phone = (n) => `+31 6 000000${String(n).padStart(2, '0')}`;
let seq = 0;
const g = (date, room, time, firstName, players, language, extra = {}) => {
  seq += 1;
  return { id: `${room}-${date}-${time}`, room, start: `${date}T${time}:00`, firstName, phone: phone(seq), players, language, note: null, unpaid: false, toPay: null, orderUrl: order(1000 + seq), slotUrl: null, ...extra };
};

export const BOOKINGS = {
  [DAY1]: [
    g(DAY1, 'vault', '13:30', 'Emma', 4, 'en', { note: 'Birthday group. One player is new to escape rooms.' }),
    g(DAY1, 'vault', '15:30', 'Lucas', 5, 'nl', { note: 'Team outing. Plays in Dutch.' }),
    g(DAY1, 'vault', '17:30', 'Sofia', 3, 'en', { unpaid: true, toPay: 20 }),
    g(DAY1, 'vault', '21:30', 'Noah', 6, 'en'),
    g(DAY1, 'architect', '14:00', 'Liam', 4, 'en'),
    g(DAY1, 'architect', '15:30', 'Tess', 5, 'nl', { note: 'Dutch reset.' }),
    g(DAY1, 'architect', '19:00', 'Finn', 3, 'en'),
    g(DAY1, 'alchemist', '15:00', 'Olivia', 6, 'nl', { note: 'Company event. Two players arrive by taxi.' }),
    g(DAY1, 'alchemist', '17:00', 'Max', 4, 'en'),
    g(DAY1, 'alchemist', '20:00', 'Sara', 5, 'en'),
    g(DAY1, 'brain-fog', '14:15', 'Mia', 4, 'en'),
    g(DAY1, 'brain-fog', '16:30', 'Daan', 2, 'nl'),
  ],
  [DAY2]: [
    g(DAY2, 'vault', '10:30', 'Julia', 4, 'en', { note: 'School friends reunion.' }),
    g(DAY2, 'vault', '12:30', 'Ben', 5, 'nl'),
    g(DAY2, 'vault', '15:30', 'Nora', 6, 'en'),
    g(DAY2, 'architect', '11:00', 'Ruben', 3, 'en'),
    g(DAY2, 'architect', '13:00', 'Lotte', 4, 'nl'),
    g(DAY2, 'alchemist', '11:30', 'Hugo', 5, 'en'),
    g(DAY2, 'alchemist', '14:00', 'Eva', 4, 'en'),
    g(DAY2, 'brain-fog', '12:00', 'Sem', 4, 'nl'),
  ],
};
// A visit earlier in the week for one caller, so the person card shows "7 days back".
export const PAST = [{ ...BOOKINGS[DAY1][1], id: 'past-1', room: 'architect', start: '2026-12-12T16:00:00', orderUrl: order(990) }];

export const FREE = { [DAY1]: [{ room: 'vault', start: `${DAY1}T19:30:00`, end: `${DAY1}T20:50:00`, free: true, url: 'https://quinbook.com/seller/bookings/17-12-2026' }], [DAY2]: [] };

const s = (date, room, from, to, firstName) => ({ room, date, start: `${date}T${from}:00`, end: `${date}T${to}:00`, firstName });
export const SHIFTS = [
  s(DAY1, 'vault', '09:30', '18:00', 'Robin'), s(DAY1, 'vault', '17:30', '23:00', 'Noor'),
  s(DAY1, 'architect', '09:30', '18:00', 'Sam'), s(DAY1, 'architect', '17:30', '22:30', 'Jip'),
  s(DAY1, 'alchemist', '10:00', '18:30', 'Mila'), s(DAY1, 'alchemist', '18:00', '23:30', 'Bo'),
  s(DAY1, 'brain-fog', '10:00', '19:00', 'Kai'),
  s(DAY2, 'vault', '09:30', '18:00', 'Jesse'), s(DAY2, 'vault', '17:30', '23:00', 'Robin'),
  s(DAY2, 'architect', '09:30', '18:00', 'Noor'), s(DAY2, 'alchemist', '10:00', '18:30', 'Sam'), s(DAY2, 'brain-fog', '10:00', '19:00', 'Mila'),
  s('2026-12-19', 'vault', '09:30', '18:00', 'Noor'),
];

const LUCAS = BOOKINGS[DAY1][1].phone, OLIVIA = BOOKINGS[DAY1][7].phone;
const num = (p) => p.replace(/\s/g, '');
// Host desk hotline, newest first. `at` is filled in against the day-1 clock.
export const HOTLINE = [
  { kind: 'voicemail', id: 'vm-1', min: -11, number: num(LUCAS), transcript: 'Hi, this is Lucas. We booked The Vault for half past three today.\nWe are stuck in traffic and may be about ten minutes late. Could you let the host know? Thanks, see you soon.' },
  { kind: 'call', id: 'c-2', min: -44, number: '+31600000071', status: 'missed' },
  { kind: 'call', id: 'c-3', min: -142, number: num(OLIVIA), status: 'answered' },
  { kind: 'call', id: 'c-4', min: -217, number: '+31600000072', status: 'missed', calledBack: true },
];
export const RINGING = { number: BOOKINGS[DAY1][2].phone, firstName: 'Sofia' };

export const NOTICES = [
  { id: 'ntc_video1', priority: 'fault', rooms: ['vault'], text: 'The Vault: lock 3 sticks today',
    detail: { body: 'Use the spare key from the red box behind the desk.\nTell the next host when you are done.', url: '' } },
  { id: 'ntc_video2', priority: 'normal', rooms: [], text: 'Team drinks this Friday after closing. Everyone is welcome!' },
];

// "Who to contact": made-up names, numbers and handles.
export const CONTACTS = [
  { topic: 'Tech: locks and props', name: 'Sam', channel: { type: 'telegram', value: '@demo_sam' }, when: { days: [0, 1, 2, 3, 4], from: '09:00', to: '18:00' }, url: 'https://trello.com/b/example' },
  { topic: 'Bookings and refunds', name: 'Robin', channel: { type: 'call', value: '+31 6 0000 0002' }, when: { days: [0, 1, 2, 3, 4], from: '10:00', to: '17:00' }, note: 'Office hours only' },
  { topic: 'Shift swaps', name: 'Host team', channel: { type: 'group', value: 'Demo hosts group' } },
  { topic: 'Late-night problems', name: 'Alex', channel: { type: 'call', value: '+31 6 0000 0001' }, when: { days: [0, 1, 2, 3, 4, 5, 6], from: '22:00', to: '02:00' }, urgent: true },
];
export const TRELLO = 'https://trello.com/c/demo';
export const DESK_NUMBER = '+31200000000'; // shown as "020 000 0000": not the real host desk number
