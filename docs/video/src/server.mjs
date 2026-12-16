// Recording-only server for the introduction video. It renders the real cockpit pages (the repo's own renderer and
// view logic, unchanged) from the made-up data in fixture.mjs and answers the calls the page makes while open.
// It never talks to Quinbook, L1nda, Voys, Telegram, Edge Config, the store or the mail service.
//   PORT=3222 node docs/video/src/server.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildModel } from '../../../lib/view.js';
import { renderPage, renderMain, renderNotices, renderHotline, renderPerson, pageHead, bootScreen } from '../../../lib/render.js';
import { resolveView, ROOMS } from '../../../lib/rooms.js';
import { amsterdamParts, localNow, addDays } from '../../../lib/time.js';
import { DEFAULT_ROOMS } from '../../../lib/game-messages.js';
import { checkNote, handoverNotice, publicNote } from '../../../lib/handover.js';
import { samePhone, normalisePhone } from '../../../lib/phone.js';
import { t } from '../../../lib/i18n.js';
import * as F from './fixture.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, '../../../public');
const PORT = Number(process.env.PORT || 3222);
process.env.VERCEL_GIT_COMMIT_SHA ||= process.env.COCKPIT_SHA || '';

// What the recorder can change between scenes (POST /__video/state).
const state = { day: 1, ringing: false, bootDelay: 4300, outgoing: null, incoming: null, feedback: [] };
let offset = 0; // fake clock = real clock + offset; the page gets the same offset (see datePatch)
const setDay = (d) => { state.day = d; offset = Date.parse(F.CLOCK[d]) - Date.now(); };
setDay(1);
const fakeNow = () => new Date(Date.now() + offset);
const day1Start = Date.parse(F.CLOCK[1]);

// Optional local fonts for the recording (FONT_DIR, not in git): licensed files the owner supplies, served only by this
// server. Without FONT_DIR the page falls back as it does when the web-font kit is unreachable.
const FONT_DIR = process.env.FONT_DIR && fs.existsSync(process.env.FONT_DIR) ? process.env.FONT_DIR : null;
const FACES = [['Freight-Big-Pro-Light.otf', '300'], ['Freight-Big-Pro-Book.otf', '400 600'], ['Freight-Big-Pro-Black.otf', '700 900']];
const fontCss = () => (FONT_DIR ? FACES.filter(([f]) => fs.existsSync(path.join(FONT_DIR, f)))
  .map(([f, w]) => `@font-face{font-family:"freight-display-pro";src:url("/__fonts/${f}") format("opentype");font-weight:${w};font-style:normal;font-display:block}`).join('') : '');

// The page's own Date follows the fake clock, so countdowns, the clock and "due" game messages match the fixture.
const datePatch = () => `<script>(()=>{const R=Date,off=${offset};class D extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off);}static now(){return R.now()+off;}}window.Date=D;})();</script>`;

const hotline = () => F.HOTLINE.map((h) => ({ ...h, at: new Date(day1Start + h.min * 60000).toISOString() }));
const notices = () => {
  const list = state.day === 1 ? F.NOTICES : F.NOTICES.slice(1);
  return state.incoming?.readAt ? [handoverNotice(state.incoming, 'en'), ...list] : list;
};
const settings = () => ({ settings: {}, staticTexts: { contacts: F.CONTACTS, contactsUrl: F.TRELLO } });

const KNOWN = [...F.PAST, ...Object.values(F.BOOKINGS).flat()]; // what the live look-up of the past week would find
function model(view, { known = KNOWN } = {}) {
  const date = fakeNow();
  const p = amsterdamParts(date);
  const m = buildModel({
    view, now: localNow(date), today: p.date, tomorrowDate: addDays(p.date, 1), hour: p.hour,
    bookings: F.BOOKINGS[p.date] || [], bookingsFetchedAt: date.toISOString(), tomorrow: F.BOOKINGS[addDays(p.date, 1)] || [],
    shifts: F.SHIFTS, notices: notices(), settings: settings(), free: F.FREE[p.date] || [], missed: hotline(), known,
    hotline: F.DESK_NUMBER, errors: { quinbook: false, l1nda: false }, lang: 'en',
  });
  m.gameRooms = DEFAULT_ROOMS;
  m.handover = view.kind === 'room';
  return m;
}

function person(raw) {
  const number = normalisePhone(raw);
  if (!number) return null;
  const date = fakeNow(), now = localNow(date), today = amsterdamParts(date).date;
  const rows = [...F.PAST, ...Object.values(F.BOOKINGS).flat()].filter((r) => r.phone && samePhone(r.phone, number));
  const all = rows.map((b) => ({ firstName: b.firstName, room: b.room, roomShort: ROOMS[b.room].short, start: b.start, orderUrl: b.orderUrl, past: String(b.start) < now }))
    .sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const bookings = [...all.filter((b) => !b.past), ...all.filter((b) => b.past).reverse()];
  const history = hotline().filter((h) => h.number === number).map((h) => {
    const at = localNow(new Date(h.at));
    return { at, today: at.slice(0, 10) === today, status: h.kind === 'voicemail' ? 'voicemail' : h.status, calledBack: Boolean(h.calledBack), transcript: h.kind === 'voicemail' ? h.transcript : null };
  });
  return { number, firstName: bookings.find((b) => !b.past)?.firstName || bookings.at(-1)?.firstName || null, email: null, bookings, qbError: false, history, caller: history.length > 0, searching: false };
}

const TYPES = { '.png': 'image/png', '.ico': 'image/x-icon', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8' };
const json = (res, body, status = 200) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { ok(JSON.parse(b || '{}')); } catch { ok({}); } }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const q = url.searchParams;
  const p = url.pathname;
  try {
    if (p === '/__video/state') {
      const b = await readBody(req);
      if (b.day) setDay(b.day);
      for (const k of ['ringing', 'bootDelay', 'incoming', 'outgoing']) if (k in b) state[k] = b[k];
      return json(res, { ...state, now: localNow(fakeNow()) });
    }
    if (p === '/__shell') { res.writeHead(200, { 'content-type': TYPES['.html'] }); return res.end(fs.readFileSync(path.join(here, 'shell.html'))); }
    if (p === '/__fonts.css') { res.writeHead(200, { 'content-type': 'text/css' }); return res.end(fontCss()); }
    if (p.startsWith('/__fonts/') && FONT_DIR) {
      const f = path.join(FONT_DIR, path.basename(p));
      if (fs.existsSync(f)) { res.writeHead(200, { 'content-type': 'font/otf' }); return res.end(fs.readFileSync(f)); }
    }
    const roomId = p.slice(1);
    if (ROOMS[roomId]) {
      const view = resolveView({ room: roomId });
      res.writeHead(200, { 'content-type': TYPES['.html'], 'cache-control': 'no-store' });
      res.write(pageHead(view.title, 'en').replace('<head>', `<head>${datePatch()}<style>${fontCss()}</style>`) + bootScreen('en'));
      await wait(state.bootDelay); // the real page waits on Quinbook here; the staged loading texts show meanwhile
      const page = renderPage(model(view), `room=${roomId}`, { tkAnim: 'a', hudson: false });
      return res.end(`<script>document.getElementById('boot')?.remove()</script>${page.slice(page.indexOf('<body>') + 6)}`);
    }
    if (p === '/api/view') {
      const view = resolveView({ room: q.get('room') });
      if (!view) return json(res, { error: 'unknown view' }, 404);
      if (q.get('part') === 'notices') return json(res, { notices: renderNotices(notices(), 'en') });
      if (q.get('part') === 'hotline') return json(res, { hotline: renderHotline(model(view)), complete: true });
      const m = model(view);
      return json(res, { html: renderMain(m), notices: renderNotices(m.notices, 'en'), quinbookOk: true });
    }
    if (p === '/api/person') {
      const pr = person(q.get('number'));
      if (!pr) return json(res, { error: 'not found' }, 404);
      await wait(900); // a short look-up, as with the live Quinbook list
      const { info, history, historyCount } = renderPerson(pr, 'en');
      return json(res, { info, history, historyCount, firstName: pr.firstName, complete: true });
    }
    if (p === '/api/live') return json(res, { ringing: state.ringing ? [{ number: F.RINGING.number, startedAt: fakeNow().toISOString(), firstName: F.RINGING.firstName }] : [] });
    if (p === '/api/handover') {
      if (req.method === 'GET') return json(res, { outgoing: publicNote(state.outgoing), incoming: publicNote(state.incoming) });
      const b = await readBody(req);
      if (b.action === 'read') { if (state.incoming) state.incoming.readAt = fakeNow().toISOString(); return json(res, { incoming: publicNote(state.incoming) }); }
      const c = checkNote(b); // the product's own validation (no phone numbers, e-mail addresses or links)
      if (c.error) return json(res, { error: c.error }, 400);
      state.outgoing = { room: b.room, text: c.text, from: c.from, at: fakeNow().toISOString(), readAt: null };
      return json(res, { note: publicNote(state.outgoing) });
    }
    if (p === '/api/feedback') { state.feedback.push(await readBody(req)); return json(res, { message: t('fbThanks', {}, 'en') }); } // no mail is sent
    const file = path.join(PUBLIC, path.normalize(p));
    if (file.startsWith(PUBLIC) && fs.existsSync(file) && fs.statSync(file).isFile()) { res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); return res.end(fs.readFileSync(file)); }
    res.writeHead(404); res.end('not found');
  } catch (e) { console.error(e); res.writeHead(500); res.end(String(e?.message || e)); }
}).listen(PORT, () => console.log(`video server on http://localhost:${PORT} (made-up data only)`));
