// Throwaway proof for the hudson stream (discovery, 2026-12-15). FAKE DATA ONLY.
// Proves three small things without any key, network or real content:
//   1. A Trello board export (JSON, same shape as "Print, export and share > Export as JSON")
//      can be turned into a compact knowledge snapshot with a card link per entry.
//   2. A plain keyword search over that snapshot finds the right card (the no-AI route).
//   3. The fixed notice rules (phone, e-mail, link) also catch those in a room update, and a
//      simple retention sweep drops updates after N days.
// Run: node spikes/hudson/proof.mjs
import { textProblem } from '../../lib/notice-bot.js';

// --- 1. Fake export, shaped like Trello's board JSON (lists, cards, labels, attachments) ---
const board = {
  name: 'Fake Beurs brain',
  lists: [{ id: 'l1', name: 'The Vault', closed: false }, { id: 'l2', name: 'House', closed: false }, { id: 'l3', name: 'Old', closed: true }],
  cards: [
    { id: 'c1', idList: 'l1', closed: false, name: 'Vault: end door sticks', desc: 'Push firmly at the top corner. If it stays shut, reset the magnet with the grey switch.', shortUrl: 'https://trello.example/c/AAAA1111', dateLastActivity: '2026-12-10T10:00:00.000Z', labels: [{ name: 'fault' }], attachments: [{ id: 'a1', name: 'door.jpg', mimeType: 'image/jpeg' }] },
    { id: 'c2', idList: 'l2', closed: false, name: 'Who do I call?', desc: 'Technical fault: room captain. Guest problem: customer service. Safety: manager on call.', shortUrl: 'https://trello.example/c/BBBB2222', dateLastActivity: '2026-11-02T09:00:00.000Z', labels: [], attachments: [] },
    { id: 'c3', idList: 'l2', closed: false, name: 'Heating and lights at closing', desc: 'Turn the heating to 15. Lights off at the panel behind the desk.', shortUrl: 'https://trello.example/c/CCCC3333', dateLastActivity: '2026-10-01T09:00:00.000Z', labels: [], attachments: [] },
    { id: 'c4', idList: 'l3', closed: false, name: 'Archived thing', desc: 'Should not appear.', shortUrl: 'https://trello.example/c/DDDD4444', dateLastActivity: '2025-01-01T09:00:00.000Z', labels: [], attachments: [] },
    { id: 'c5', idList: 'l1', closed: true, name: 'Closed card', desc: 'Should not appear.', shortUrl: 'https://trello.example/c/EEEE5555', dateLastActivity: '2025-01-01T09:00:00.000Z', labels: [], attachments: [] },
  ],
};

export function snapshot(b) {
  const lists = new Map(b.lists.filter((l) => !l.closed).map((l) => [l.id, l.name]));
  return b.cards
    .filter((c) => !c.closed && lists.has(c.idList))
    .map((c) => ({
      id: c.id, list: lists.get(c.idList), title: c.name, text: c.desc, url: c.shortUrl,
      updatedAt: c.dateLastActivity, labels: c.labels.map((l) => l.name),
      images: c.attachments.filter((a) => /^image\//.test(a.mimeType || '')).map((a) => a.id),
    }));
}

// --- 2. Keyword search, no AI ---
const words = (s) => s.toLowerCase().match(/[a-z0-9à-ÿ]{3,}/g) || [];
export function search(entries, q) {
  const qs = words(q);
  return entries
    .map((e) => {
      const title = words(e.title); const body = words(e.text);
      const score = qs.reduce((n, w) => n + 3 * title.filter((t) => t.startsWith(w)).length + body.filter((t) => t.startsWith(w)).length, 0);
      return { e, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.e);
}

// --- 3. Room updates: fixed rules and retention ---
const DAY = 24 * 3600 * 1000;
export function keepUpdates(updates, now, days) {
  return updates.filter((u) => now - u.postedAt < days * DAY && !textProblem(u.text));
}

// --- checks ---
let fail = 0;
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) fail++; };

const snap = snapshot(board);
check('snapshot keeps open cards on open lists only (3 of 5)', snap.length === 3);
check('every entry carries its card link', snap.every((e) => /^https:\/\//.test(e.url)));
check('image attachments are listed per card', snap.find((e) => e.id === 'c1').images.length === 1);
check('search "door stuck vault" finds the Vault door card first', search(snap, 'door sticks vault')[0]?.id === 'c1');
check('search "who call" finds the contact card first', search(snap, 'who call')[0]?.id === 'c2');
check('search for something not in the brain returns nothing', search(snap, 'parking garage').length === 0);
const bytes = Buffer.byteLength(JSON.stringify(snap));
console.log(`      snapshot size for 3 fake cards: ${bytes} bytes (a 300-card board at this size is about ${Math.round(bytes / 3 * 300 / 1024)} kB)`);

const now = Date.parse('2026-12-15T12:00:00.000Z');
const updates = [
  { room: 'vault', text: 'New lock on the second chest, code card is in the desk drawer.', postedAt: now - 3 * DAY },
  { room: 'vault', text: 'Guest left a bag, call 06 12345678 if they come back.', postedAt: now - 1 * DAY },   // fake number
  { room: 'architect', text: 'Projector replaced.', postedAt: now - 70 * DAY },
];
const kept = keepUpdates(updates, now, 56);
check('an update with a phone number is refused by the existing fixed rules', !kept.some((u) => /12345678/.test(u.text)));
check('an update older than 8 weeks is dropped', !kept.some((u) => u.room === 'architect'));
check('a clean recent update is kept', kept.length === 1 && kept[0].room === 'vault');

process.exit(fail ? 1 : 0);
