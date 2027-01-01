// HTML for the room page. One renderer for the first load and for each refresh.
// Layout: the page's own room as the main card, the other rooms as small cards on the right.
// Clicking a small card makes it the main card; after 3 minutes without clicks the page returns home.
import { esc } from './http.js';
import { renderHudson } from './hudson.js';
import { hhmm, localNow } from './time.js';
import { dayLink, formatPhone } from './quinbook.js';
import { CSS, FLOATER_CSS, FONT_LINK, ICON_LINKS } from './theme.js';
import { FEST_CSS, festLayers, festToggle, festMessage } from './festive.js';
import { CONFETTI_CSS, confettiClient } from './confetti.js';
import { t, withLang, clientStrings } from './i18n.js';
import { telUri, normalisePhone } from './phone.js';
import { versionLabel } from './version.js';
import { DEFAULT_ROOMS, hasGameMessages, gmClock, gmFill, gmAt, gmDue, gmMeet } from './game-messages.js';
import { ROOMS } from './rooms.js';
import { trLabel, HOST_ON, HOST_OFF } from './reviews.js';

// Escaped review text with the marked host names in bold gold.
const hostHtml = (x) => esc(x).replaceAll(HOST_ON, '<b class="rv-host">').replaceAll(HOST_OFF, '</b>');
import { contactActive, amsNow, CONTACT_LIMITS } from './contacts.js';

const LANG = { nl: 'NL', en: 'EN', de: 'DE', fr: 'FR', es: 'ES', it: 'IT' };

function lang(code) {
  if (!code) return '';
  return `<span class="lang lang-${esc(code)}">${esc(LANG[code] || code.toUpperCase())}</span>`;
}

function money(n) {
  return `€ ${Number(n).toFixed(2).replace('.', ',')}`;
}

function hostName(h) {
  // Plain name. Host-to-host messaging via Telegram was removed for good (Rik, 2026-12-11).
  return h ? `<span class="host-plain">${esc(h.firstName)}</span>` : '';
}

// The row's end already is start + the room's game length (lib/quinbook.js).
const gameEnd = (r) => r.end || '';

// Every phone number opens the same person modal (Rik, 2026-12-12); data-person is the normalised number.
function phoneButton(r, phone = r.phone, label = phone, person = null, extra = '') {
  if (!phone) return esc(t('noNumber'));
  const key = person || normalisePhone(String(phone).replace(/^00/, '+')) || '';
  return `<button type="button" class="phone" title="${esc(t(person ? 'openPerson' : 'contactPerson'))}"${key ? ` data-person="${esc(key)}"` : ''}${r.start ? ` data-start="${esc(r.start)}"` : ''}${extra} data-phone="${esc(phone)}" data-name="${esc(r.firstName || '')}" data-time="${esc(hhmm(r.start))}" data-room="${esc(r.room)}" data-lang="${esc(r.language || '')}">${esc(label)}</button>`;
}

// Phone numbers inside free text (notes): 9 to 16 digits, single spaces or dashes between, optional + or 00.
// Not preceded or followed by a digit, and not followed by ":" (so "12-12-2026 18:30" stays text).
export const NOTE_PHONE = /(?<![\d+])(?:\+|00)?\d(?:[ -]?\d){8,15}(?![\d:])/g;
export function notePhone(raw) {
  let d = String(raw).replace(/[^\d+]/g, '');
  if (/^0[1-9]/.test(d)) d = `+31${d.slice(1)}`; // Dutch national format
  return formatPhone(d);
}
export function linkPhones(text, r) {
  let out = '', last = 0;
  for (const m of String(text).matchAll(NOTE_PHONE)) {
    out += esc(text.slice(last, m.index)) + phoneButton(r, notePhone(m[0]), m[0]);
    last = m.index + m[0].length;
  }
  return (out + esc(text.slice(last))).replace(/\n/g, '<br>');
}

// Booking card (Rik, 2026-12-16): time, name and number open the person modal; only the "Open in Quinbook" button
// goes to Quinbook (the card itself is no longer one big link). Free slots keep their click to Quinbook.
function game(r, size) {
  if (!r) return '';
  const pay = r.unpaid ? `<div class="pay">${esc(t('payOnArrival'))}${r.toPay != null ? `: ${money(r.toPay)}` : ''}</div>` : '';
  const all = r.noteAll ? `<details class="note-all"><summary title="${esc(t('allNotes'))}">${esc(t('allNotes'))}</summary>${linkPhones(r.noteAll, r)}</details>` : '';
  const note = r.note ? `<div class="note">${linkPhones(r.note, r)}${all}</div>` : '';
  const dup = r.possibleDuplicate ? `<div class="pay">${esc(t('possibleDuplicate', { n: r.possibleDuplicate }))}</div>` : '';
  // Time bar on top of the card (design 2026-12-09): fills from the right; the label says how long is left.
  const bar = size.includes('lead') ? `<div class="tbar" data-bar-start="${esc(r.start)}" data-bar-end="${esc(gameEnd(r))}" data-bar-len="${esc(r.gameMinutes || '')}" data-bar-refresh><i></i></div><div class="tleft" data-bar-label></div>` : '<div class="tbar track"></div>';
  // Small cards: a quiet "in 54 min" / "starts 20:00" (filled in by the client); tomorrow's cards say so.
  const day = size.includes('tomorrow') ? `<div class="g-day">${esc(t('tomorrow'))}</div>` : '';
  const rel = ''; // no 'in 1 h 15' / 'starts 18:00' on game cards: the big start time says it (Rik, 2026-12-10)
  const open = r.phone ? ` g-open" role="button" tabindex="0" title="${esc(t('openPerson'))}` : '';
  const qb = r.orderUrl ? `<div class="g-actions"><a class="btn-quiet g-qb" href="${esc(r.orderUrl)}" target="_blank" rel="noopener">${esc(t('openInQuinbook'))}</a></div>` : '';
  return `<div class="game ${size}">${bar}${day}
  <div class="g-left"><div class="g-time${open}">${esc(hhmm(r.start))}</div>${r.end ? `<div class="g-end">${esc(t('until'))} ${esc(hhmm(r.end))}</div>` : ''}${rel}${lang(r.language)}</div>
  <div class="g-body"><div class="g-name${open}">${esc(r.firstName || t('noName'))}</div>
  <div class="g-meta">${esc(r.players)} ${esc(t('players'))} · ${phoneButton(r)}</div>${pay}${dup}${note}${qb}</div></div>`;
}

// A free Quinbook slot: time and "Available", very quiet; opens the slot in Quinbook.
function freeSlot(f) {
  return `<div class="game free" role="link" tabindex="0" data-href="${esc(f.url)}" title="${esc(t('openInQuinbook'))}"><div class="g-left"><div class="g-time">${esc(hhmm(f.start))}</div></div><div class="g-body"><span class="free-label">${esc(t('available'))}</span></div></div>`;
}

// The nearest reset, styled like a game bar (brown). Planned after the current game ("N min planned"); once
// that game is over it is the only countdown to the next game ("0 h 19 left (N)"). N is the real gap.
// Turbo with a resetter: "Turbo reset · Resetter: X · next game 16:00", counting down to the next start.
// The reset is a compact game card: same bar on the top border (brown, shrinking from the right while it runs,
// a faint track before it starts), same top-right label, same time column; only the player rows are missing.
function resetBar(x) {
  const who = x.resetter ? `<span class="reset-who"> · ${esc(t('resetterIs', { name: x.resetter }))}</span>` : '';
  const until = `<div class="g-end">${esc(t('until'))} ${esc(hhmm(x.end))}</div>`;
  const left = `<div class="g-left"><div class="g-time">${esc(hhmm(x.from))}</div>${until}</div>`;
  if (x.minutes <= 0) {
    return `<div class="game reset-row overlap">${left}<div class="g-body"><div class="g-name">${esc(t('resetOverlap', { m: -x.minutes }))}</div></div></div>`;
  }
  const title = x.turbo ? t('turboReset') : t('resetTitle');
  const attrs = `data-reset-start="${esc(x.start)}" data-reset-end="${esc(x.end)}" data-reset-len="${esc(x.minutes)}"`;
  const label = x.active ? '' : esc(t('resetPlanned', { m: x.minutes }));
  return `<div class="game reset-row${x.active ? ' active' : ''}${x.turbo ? ' is-turbo' : ''}" ${attrs}><div class="tbar${x.active ? '' : ' track'}"><i></i></div><div class="tleft" data-reset-label>${label}</div>
${left}<div class="g-body"><div class="g-name">${esc(title)}${who}</div></div></div>`;
}

// The room's host line ("Host now: X until 22:00 · Later: Y tomorrow 09:15"), in its card head under the room
// name on every screen size (Rik, 2027-01-01; before that in the page header on wide screens).
// An earlier host in an overlap counts as leaving from this many minutes before their shift ends (orchestrator's
// threshold, 2026-12-20; easy to change).
export const LEAVING_MINUTES = 45;

function hostlineOf(room, model) {
  const h = room.hosts;
  let hostline = '';
  if (h) {
    const nowKey = room.turbo ? 'turboHostNow' : 'hostNow';
    // Overlap: the outgoing host(s) first, then the one who stays. Only the staying host carries .host-plain, which is
    // what Mrs. Hudson reads as "the host under Host now".
    const cur = h.current?.length ? h.current : h.now ? [h.now] : [];
    const until = (s) => `<span class="dim">${esc(t('until'))} ${esc(hhmm(s.end))}</span>`;
    // Long overlaps (Rik, 2026-12-20, "Twee gelijke hosts"): an earlier host is drawn as leaving only in the last
    // LEAVING_MINUTES of their shift; before that all current hosts look the same. Only hosts.now carries .host-plain.
    const minsLeft = (s) => (Date.parse(`${String(s.end).slice(0, 19)}Z`) - Date.parse(`${String(model.now).slice(0, 19)}Z`)) / 60000;
    const who = (s, i) => (i === cur.length - 1 ? hostName(s, room.id)
      : minsLeft(s) <= LEAVING_MINUTES ? `<span class="host-leaving">${esc(s.firstName)}</span>` : `<span class="host-co">${esc(s.firstName)}</span>`);
    const now = cur.length ? `${esc(t(nowKey))} ${cur.map((s, i) => `${who(s, i)} ${until(s)}`).join('<span class="host-sep"> | </span>')}` : esc(t('nobodyRostered'));
    const next = h.next ? ` · ${esc(t('later'))} ${hostName(h.next, room.id)} <span class="dim">${h.next.date !== model.today ? esc(t('tomorrowShort')) : ''}${esc(hhmm(h.next.start))}</span>` : '';
    const reset = room.resetter ? ` · ${esc(t('resetter'))} ${hostName(room.resetter, room.id)} <span class="dim">${room.resetter.start > model.now ? esc(hhmm(room.resetter.start)) : `${esc(t('until'))} ${esc(hhmm(room.resetter.end))}`}</span>` : '';
    hostline = `<div class="hostline">${now}${next}${reset}</div>`; // no captain here (Rik, 2026-12-18)
  } else if (model.errors.l1nda) {
    hostline = `<div class="hostline warn">${esc(t('rosterDown'))}</div>`;
  }
  return hostline;
}

// Handover note (2026-12-16, behind HANDOVER_ENABLED): tomorrow's host after the Tomorrow label, an envelope to leave
// a note (home room only), and in the last hour of today's last shift a quiet prompt (shown by the browser's tick).
const ENVELOPE_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M3 6.5h18v11H3z"/><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="m3 7 9 6.5L21 7"/></svg>';
const minusHour = (iso) => { const d = new Date(`${String(iso).slice(0, 19)}Z`); d.setUTCMinutes(d.getUTCMinutes() - 60); return d.toISOString().slice(0, 19); };
function handoverLabel(room, model) {
  if (!model.handover) return '';
  const h = room.tomorrowHost;
  const who = h ? ` <span class="ho-who">· ${esc(t('hoHost'))} <b>${esc(h.firstName)}</b> ${esc(hhmm(h.start))}</span>` : '';
  if (!room.home) return who;
  const title = t(h ? 'hoWrite' : 'hoWriteNext');
  return `${who}<button type="button" class="ho-btn" data-ho-write data-ho-title="${esc(title)}" data-ho-name="${esc(h?.firstName || '')}" data-ho-from-name="${esc(room.hosts?.now?.firstName || '')}" title="${esc(title)}" aria-label="${esc(title)}">${ENVELOPE_ICON}</button>`;
}
function handoverPrompt(room, model) {
  if (!model.handover || !room.home || !room.lastShiftEnd) return '';
  const title = t(room.tomorrowHost ? 'hoWrite' : 'hoWriteNext');
  return `<button type="button" class="ho-prompt" data-ho-write data-ho-title="${esc(title)}" data-ho-name="${esc(room.tomorrowHost?.firstName || '')}" data-ho-from-name="${esc(room.hosts?.now?.firstName || '')}" data-ho-after="${esc(minusHour(room.lastShiftEnd))}" hidden>${ENVELOPE_ICON} ${esc(t('hoPrompt'))}</button>`;
}

function handoverParts(model) {
  if (!model.handover) return '';
  return `<dialog class="msg ho-dlg" id="ho-dlg"><form method="dialog"><h3 id="ho-title"></h3>
<textarea id="ho-text" maxlength="300" rows="4" placeholder="${esc(t('hoPlaceholder'))}"></textarea><div class="ho-meta"><span class="dim" id="ho-count">0/300</span></div>
<p class="ho-rule">${esc(t('hoRule'))}</p><p class="msg-status" id="ho-status" role="status"></p>
<div class="msg-actions ntc-actions"><button type="button" id="ho-save">${esc(t('hoSave'))}</button><button type="submit">${esc(t('close'))}</button></div></form></dialog>
<div id="ho-env" class="ho-env" hidden><button type="button" class="ho-card" id="ho-card" aria-label="${esc(t('hoTapOpen'))}"><span class="ho-paper"></span><span class="ho-flap"></span><span class="ho-seal"></span></button>
<div class="ho-cap"><b id="ho-from-l"></b><span>${esc(t('hoTapOpen'))}</span></div></div>`;
}

// Tomorrow's rows (and free slots once fetched): time, first name, players, language, note; never a phone number
// and no person modal. Phone numbers inside a note are masked before they leave the server.
function tomorrowGame(r) {
  const note = r.note ? `<div class="note">${esc(String(r.note).replace(NOTE_PHONE, t('phoneHidden'))).replace(/\n/g, '<br>')}</div>` : '';
  const qb = r.orderUrl ? `<div class="g-actions"><a class="btn-quiet g-qb" href="${esc(r.orderUrl)}" target="_blank" rel="noopener">${esc(t('openInQuinbook'))}</a></div>` : '';
  return `<div class="game small dim tomorrow"><div class="tbar track"></div><div class="g-left"><div class="g-time">${esc(hhmm(r.start))}</div>${r.end ? `<div class="g-end">${esc(t('until'))} ${esc(hhmm(r.end))}</div>` : ''}${lang(r.language)}</div>
  <div class="g-body"><div class="g-name">${esc(r.firstName || t('noName'))}</div><div class="g-meta">${esc(r.players)} ${esc(t('players'))}</div>${note}${qb}</div></div>`;
}
export function tomorrowList(rows, free = []) {
  const items = [...(rows || []).map((r) => ({ r })), ...(free || []).filter((f) => !(rows || []).some((b) => b.start === f.start)).map((f) => ({ f }))]
    .sort((a, b) => String((a.r || a.f).start).localeCompare(String((b.r || b.f).start)));
  if (!items.length) return `<p class="empty">${esc(t('tmNone'))}</p>`;
  return items.map((x) => (x.r ? tomorrowGame(x.r) : freeSlot(x.f))).join('');
}

// Uncovered games (decision 42): a quiet line, start times only (no guest or staff names). Up to three times are
// listed; more become "N games between first and last".
export function uncoveredText(starts) {
  if (!starts || !starts.length) return '';
  const ts = starts.map(hhmm);
  if (ts.length === 1) return t('nhOne', { t: ts[0] });
  if (ts.length <= 3) return t('nhFew', { t: `${ts.slice(0, -1).join(', ')} ${t('nhAnd')} ${ts[ts.length - 1]}` });
  return t('nhMany', { n: ts.length, a: ts[0], b: ts[ts.length - 1] });
}
// L1nda's web app (Rik, 2026-12-20: "Check L1nda" should be clickable). Home page for now: a deep link to the day's
// schedule needs the web URL pattern, which the API key cannot see.
const L1NDA_WEB = 'https://sherlocked.l1nda.nl/';
function uncoveredLine(starts, cls = '') {
  const s = uncoveredText(starts);
  return s ? `<div class="nohost${cls}" data-nohost><span class="nh-main">${esc(s)}</span> <span class="dim"><a class="nh-link" href="${esc(L1NDA_WEB)}" target="_blank" rel="noopener">${esc(t('nhCheck'))}</a>${esc(t('nhHint'))}</span></div>` : '';
}

function roomFull(room, model, isMain) {
  const hostline = hostlineOf(room, model);
  const list = [room.current, room.next, ...room.later].filter(Boolean);
  // Current game first; the rest (bookings and free slots) in time order.
  const rest = [...list.slice(1).map((r) => ({ r })), ...(room.free || []).map((f) => ({ f }))]
    .sort((a, b) => String((a.r || a.f).start).localeCompare(String((b.r || b.f).start)));
  const reset = room.reset ? resetBar(room.reset) : '';
  // While a reset runs (no current game), the reset bar is the only timeline; the next game shows "starts 16:00".
  const resetFirst = room.reset && !room.reset.after;
  const leadSize = resetFirst && room.reset.active ? 'big after-reset' : 'big lead';
  let body = (resetFirst ? reset : '') + (list[0] ? game(list[0], leadSize) : '') + (room.reset && room.reset.after ? reset : '')
    + rest.map((x) => (x.r ? game(x.r, 'small') : freeSlot(x.f))).join('');
  if (!list.length) {
    body += `<p class="empty">${esc(t(model.errors.quinbook ? 'bookingsDown' : room.doneToday ? 'noMoreToday' : 'noBookingsToday'))}</p>`;
  }
  if (list.length > 2) body += `<button type="button" class="more-btn mobile-only" data-more>${esc(t('moreGames'))}</button>`;
  // Today in its own box, then the Tomorrow row (sticky at the bottom so it is always in reach), then tomorrow's
  // slots in a second box, collapsed by default (Rik, 2026-12-20). Tomorrow rows carry no phone number at all.
  const n = room.tomorrow.length;
  const tmRow = `<div class="tm-row"><div class="label">${esc(t('tomorrow'))} · <span class="tm-date">${esc(dayDate(model.tomorrowDate, model.lang))}</span>${handoverLabel(room, model)}</div>`
    + `<button type="button" class="btn-quiet tm-toggle" data-tm-toggle="${esc(room.id)}" data-n="${n}" aria-expanded="false">${esc(t('tmShow', { n }))}</button>${uncoveredLine(room.uncovered?.tomorrow, ' tm-nohost')}</div>`;
  const tmBox = `<div class="tm-box" data-tm-box="${esc(room.id)}" hidden>${tomorrowList(room.tomorrow)}</div>`;
  body = `<div class="today-box">${uncoveredLine(room.uncovered?.today)}${body}</div>${handoverPrompt(room, model)}${tmRow}${tmBox}`;
  return `<section class="panel room-full${isMain ? ' is-main' : ''}${room.home ? ' is-home' : ''}" data-room="${esc(room.id)}" data-short="${esc(room.short)}" data-minutes="${esc(room.gameMinutes || ROOMS[room.id]?.gameMinutes || '')}"${room.turbo ? ' data-turbo="1"' : ''} style="--accent:${esc(room.accent)}">
<div class="head"><h2>${esc(room.name)}${room.turbo ? ` <span class="turbo">${esc(t('turbo'))}</span>` : ''}</h2><a class="btn-quiet cal-link head-cal" href="${esc(dayLink(model.today))}" target="_blank" rel="noopener">${esc(t('openCalendar'))}</a><div class="head-right">${hostline}</div></div>
<div class="games">${body}</div></section>`;
}

function roomCard(room, isMain) {
  const g = room.current || room.next;
  let line = `<span class="dim">${esc(t('noMoreToday'))}</span>`;
  if (room.current) line = `${esc(t('nowShort'))} <b>${esc(hhmm(room.current.start))} ${esc(room.current.firstName || '')}</b> ${lang(room.current.language)}${room.next ? ` · ${esc(t('thenShort'))} ${esc(hhmm(room.next.start))}` : ''}`;
  else if (room.next) line = `${esc(t('nextShort'))} <b>${esc(hhmm(room.next.start))} ${esc(room.next.firstName || '')}</b> ${lang(room.next.language)} <span class="dim">${esc(room.next.players)} ${esc(t('playersShort'))}</span>`;
  else if (!g && room.countToday === 0) line = `<span class="dim">${esc(t('noBookingsToday'))}</span>`;
  const curH = room.hosts?.current?.length ? room.hosts.current : room.hosts?.now ? [room.hosts.now] : [];
  const host = curH.length ? `${esc(t('host'))} <span class="host-plain">${curH.map((s) => esc(s.firstName)).join(', ')}</span>` : `<span class="dim">${esc(t('noHostRostered'))}</span>`;
  // Decision 42 on a side card: one short muted mark for today only, so the row stays one line.
  const gaps = room.uncovered?.today || [];
  const gap = gaps.length ? ` <span class="nh-side">${esc(gaps.length <= 2 ? t('nhSide', { t: gaps.map(hhmm).join(', ') }) : t('nhSideMany', { n: gaps.length }))}</span>` : '';
  return `<button type="button" class="panel room-card${isMain ? ' is-main' : ''}" data-card="${esc(room.id)}" style="--accent:${esc(room.accent)}">
${g ? `<div class="tbar side" data-bar-start="${esc(g.start)}" data-bar-end="${esc(gameEnd(g))}" data-bar-len="${esc(g.gameMinutes || '')}"><i></i></div>` : ''}<div class="rc-head"><h3>${esc(room.name)}</h3>${g ? '<span class="tleft side" data-bar-label></span>' : ''}</div><div class="rc-line">${line}</div><div class="rc-host">${host}${gap}</div>${room.home ? `<span class="btn-quiet back-card">${esc(t('backHome'))}</span>` : ''}</button>`;
}

function hostsDeck(model) {
  const rows = model.rooms.map((r) => {
    const h = r.hosts?.now;
    return `<div class="hd-row"><span class="hd-room">${esc(r.short)}</span>${h ? `${hostName(h, r.id)} <span class="dim">${esc(t('until'))} ${esc(hhmm(h.end))}</span>` : `<span class="dim">${esc(t('noHost'))}</span>`}</div>`;
  }).join('');
  return `<section class="panel card hosts-deck mobile-only"><h3>${esc(t('hostsNow'))}</h3>${rows}</section>`;
}

// "Who to contact" (decision 25, A.17). Rows for this room; the browser re-applies the "now" filter every tick
// (contactActive/amsNow are shipped as text), so the block follows the clock without a reload.
export function fmtWhen(w) {
  if (!w) return t('ctAlways');
  const names = t('ctDays').split(',');
  const ds = [...w.days].sort((a, b) => a - b);
  let days;
  if (ds.length === 7) days = t('ctEveryDay');
  else {
    const runs = [];
    for (const d of ds) { const last = runs[runs.length - 1]; if (last && d === last[1] + 1) last[1] = d; else runs.push([d, d]); }
    days = runs.map(([a, b]) => (b - a >= 2 ? `${names[a]}–${names[b]}` : a === b ? names[a] : `${names[a]}, ${names[b]}`)).join(', ');
  }
  return `${days} ${w.from}–${w.to}`;
}

function ctChannel(r) {
  const c = r.channel || {};
  if (c.type === 'call') return `<button type="button" class="phone" data-staff="1" data-phone="${esc(c.value)}" data-name="${esc(r.name)}" data-time="${esc(r.topic)}">${esc(c.value)}</button>`;
  // Telegram handles and group names as plain text: the room computers have no Telegram.
  if (c.type === 'telegram') return `<span class="ct-ch">${esc(t('ctTelegram'))} ${esc(String(c.value).startsWith('@') ? c.value : '@' + c.value)}</span>`;
  return `<span class="ct-ch">${esc(t('ctGroup'))}: ${esc(c.value)}</span>`;
}

const ctLink = (r) => (r.url ? ` <a class="ct-link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" title="${esc(t('ctLink'))}">&#8599;</a>` : '');

// Title plus the "Open in Trello" button (decision 27) when OS set a link; same style as the Quinbook calendar button.
function ctHead(model, key) {
  const btn = model.contactsUrl ? `<a class="btn-quiet cal-link ct-trello" href="${esc(model.contactsUrl)}" target="_blank" rel="noopener noreferrer">${esc(t('openTrello'))}</a>` : '';
  return `<div class="ct-head"><h3>${esc(t(key))}</h3>${btn}</div>`;
}

function contactsCard(model, at = new Date()) {
  const rows = model.contacts || [];
  const { wd, mins } = amsNow(at);
  let k = 0;
  const lines = rows.map((r) => {
    const on = k < CONTACT_LIMITS.shown && contactActive(r.when, wd, mins);
    const first = on && k === 0;
    if (on) k++;
    return `<div class="ct-row${r.urgent ? ' urgent' : ''}${first ? ' ct-first' : ''}" data-when="${esc(JSON.stringify(r.when || null))}"${on ? '' : ' hidden'}><span class="ct-topic">${esc(r.topic)}</span> <span class="ct-name">${esc(r.name)}</span> ${ctChannel(r)}${ctLink(r)}</div>`;
  }).join('');
  const groups = new Map();
  for (const r of rows) { if (!groups.has(r.name)) groups.set(r.name, []); groups.get(r.name).push(r); }
  const all = [...groups].map(([name, rs]) => `<div class="ct-group"><h4>${esc(name)}</h4>${rs.map((r) => `<div class="ct-item"><div><b>${esc(r.topic)}</b>${r.urgent ? ` <span class="ct-tag">${esc(t('ctUrgent'))}</span>` : ''} · ${ctChannel(r)}${ctLink(r)}</div><div class="dim">${esc(fmtWhen(r.when))}${r.note ? ` · ${esc(r.note)}` : ''}</div></div>`).join('')}</div>`).join('');
  const note = model.onCall ? `<div class="oncall ct-note dim">${esc(model.onCall).replace(/\n/g, '<br>')}</div>` : '';
  return `<div class="panel card contacts" id="contacts">${ctHead(model, 'whoToContact')}<div class="ct-rows">${lines}</div>
<div class="ct-none dim"${k ? ' hidden' : ''}>${esc(t('ctNobodyNow'))}</div>${note}<button type="button" class="btn-quiet ct-all" data-contacts-all>${esc(t('allContacts'))} &#8250;</button>
<template id="ct-all-tpl">${all}</template></div>`;
}

function sideCards(model) {
  if (model.contacts && model.contacts.length) return contactsCard(model);
  const onCall = model.onCall ? esc(model.onCall).replace(/\n/g, '<br>') : `<span class="dim">${esc(t('onCallEmpty'))}</span>`;
  return `<div class="panel card">${ctHead(model, 'onCall')}<div class="oncall">${onCall}</div></div>`;
}

// Missed calls to the host desk (element 14): last 24 h, newest first. The number opens the phone dialog;
// a match to today's bookings shows first name, room and start time (all matches, never just one).
// Status icons (Rik, 2026-12-11): gold voicemail, red missed, green incoming (we answered), green outgoing (we
// called back). Drawn inline (currentColor), with the meaning as tooltip and accessible label.
const HANDSET = '<path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" fill="currentColor"/>';
const ARROWS = {
  outgoing: '<path d="M14 10 21 3M16 3h5v5" />',
  answered: '<path d="M21 3 14 10M14 5v5h5" />',
  missed: '<path d="M13 3.5l4 4 5-5M19 2.5h3v3" />',
};
// Ringing handset: the handset with three short lines above it (Rik's reference), pulsing orange while a call rings.
const RINGING_ICON = `<svg viewBox="-1 -1 26 26" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${HANDSET}<path d="M14.5 6.2 15.6 2.6M17.6 8.2l3-2M18.6 11.6h3.4"/></svg>`;
const ICONS = {
  voicemail: '<g stroke-width="3.8"><circle cx="6" cy="11.5" r="4.6"/><circle cx="18" cy="11.5" r="4.6"/><path d="M6 16.1h12"/></g>',
  missed: HANDSET + ARROWS.missed, answered: HANDSET + ARROWS.answered, outgoing: HANDSET + ARROWS.outgoing,
};
export function statusLabel(m) {
  if (m.status === 'voicemail') return t('lbVoicemail');
  if (m.status === 'answered') return t('lbAnswered');
  if (m.status === 'outgoing') return t('lbOutgoing');
  return m.calledBack ? `${t('lbMissed')} · ${t('tipCalledBack')}` : t('lbMissed');
}

// One-word status in the same chip as the language label ("EN") on the room cards.
export function statusWord(m) {
  const key = m.status === 'voicemail' ? 'cwVoicemail' : m.status === 'answered' ? 'cwAnswered' : m.status === 'outgoing' ? 'cwOutgoing' : m.calledBack ? 'cwCalledBack' : 'cwMissed';
  return `<span class="lang st-word">${esc(t(key))}</span>`;
}

export function statusChip(m) {
  const tip = m.status === 'voicemail' ? t('tipVoicemail') : m.status === 'answered' ? t('tipAnswered') : m.status === 'outgoing' ? t('tipOutgoing')
    : m.calledBack ? `${t('tipMissed')} · ${t('tipCalledBack')}` : t('tipMissed');
  const icon = ICONS[m.status] || ICONS.missed;
  return ` <span class="st-ic st-${esc(m.status)}${m.calledBack ? ' called-back' : ''}" title="${esc(tip)}" role="img" aria-label="${esc(tip)}"><svg viewBox="-1 -1 26 26" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg></span>`;
}

const dm = (iso) => { const [, m, d] = String(iso).slice(0, 10).split('-'); return `${d}-${m}`; };

// One booking line: "12-12 · Architect 19:00 · Alchemist 20:30" (rooms on the same day joined).
function bookingLine(b) {
  if (!b) return '';
  const day = b.isToday ? t('todayShort') : dm(b.date);
  return `<div class="mc-match${b.past ? ' past' : ''}"><span class="mc-date">${esc(day)}</span>${b.slots.map((x) => ` · ${esc(x.roomShort)} ${esc(hhmm(x.start))}`).join('')}</div>`;
}

// Pager under a paged list: one pill per page; the current one fills while it waits (auto lists).
const pager = () => `<div class="pager" data-pager hidden></div>`;

export function renderHotline(model) {
  return withLang(model.lang, () => missedCard(model));
}

// Game tab from a hotline row (Rik, 2026-12-14): only when this number has a booking today in a room with game
// messages that is not finished yet; the nearest one. The QR then uses that slot's contact (captain or booker).
function hotlineGame(m, model) {
  const now = String(model.now || '');
  const today = now.slice(0, 10);
  const b = (m.matches || []).filter((r) => hasGameMessages(r.room, model.gameRooms || DEFAULT_ROOMS) && String(r.start).slice(0, 10) === today)
    .map((r) => ({ r, end: `${today}T${gmClock(r.start, ROOMS[r.room]?.gameMinutes || 60)}:00` }))
    .filter((x) => x.end > now || x.end < String(x.r.start)) // a game past midnight counts as not finished
    .sort((a, c) => String(a.r.start).localeCompare(String(c.r.start)))[0];
  return b ? ` data-src="hotline" data-game-room="${esc(b.r.room)}" data-game-start="${esc(b.r.start)}" data-game-phone="${esc(b.r.phone || '')}" data-game-name="${esc(b.r.firstName || '')}"` : ' data-src="hotline"';
}

export function missedCard(model) {
  const list = model.missed;
  if (list === undefined) return '';
  const head = `<h3>${esc(t('hotline'))}${model.hotline ? ` <span class="hotline-num">· ${esc(model.hotline)}</span>` : ''}</h3>`;
  if (list === null) return `<div class="panel card missed" id="missed-calls">${head}<div class="mc-live" id="mc-live" hidden></div><div class="dim">${esc(t('missedDown'))}</div></div>`;
  if (!list.length) return `<div class="panel card missed" id="missed-calls">${head}<div class="mc-live" id="mc-live" hidden></div><div class="dim">${esc(t('missedNone'))}</div></div>`;
  const rows = list.slice(0, 24).map((m) => {
    const first = m.matches[0] || {};
    const shown = m.number ? formatPhone(`00${m.number.slice(1)}`) : null;
    // Known in Quinbook: the first name instead of the number. The button opens the person card.
    const label = m.firstName || shown;
    // The whole row is one click target (Rik, 2026-12-16): icon, time, number, label and preview open the person
    // modal; a voicemail row opens it on Call history with that transcript. One tooltip, on the row.
    const num = m.number
      ? phoneButton({ firstName: m.firstName, start: first.start, room: first.room, language: first.language }, first.phone || shown, label, m.number, hotlineGame(m, model)).replace(/ title="[^"]*"/, ' tabindex="-1"')
      : `<span class="mc-unknown">${esc(t('unknownNumber'))}</span>`;
    const vm = m.preview ? `<div class="mc-vm">“${esc(m.preview)}”</div>` : '';
    const open = m.number ? ` data-row-open role="button" tabindex="0" title="${esc(t(m.preview ? 'tipVoicemail' : 'openPerson'))}"${m.preview ? ` data-vm="${esc(m.transcript || m.preview)}" data-vm-head="${esc(`${hhmm(m.at)} · ${t('stVoicemail')}`)}"` : ''}` : '';
    // Icon first, in a fixed column, so the icons line up (Rik, 2026-12-11): [icon] 20:12  number  [WORD].
    return `<div class="mc-row pg-item ${esc(m.status)}"${open}><div class="mc-ic">${m.number ? statusChip(m).replace(/ title="[^"]*"/, '') : statusChip(m)}</div><div class="mc-time">${m.today ? '' : `<span class="mc-day">${esc(t('yesterdayShort'))}</span>`}${esc(hhmm(m.at))}</div><div class="mc-body"><div class="mc-line">${num} ${statusWord(m)}</div>${bookingLine(m.booking)}${vm}</div></div>`;
  }).join('');
  return `<div class="panel card missed" id="missed-calls">${head}<div class="mc-live" id="mc-live" hidden></div><div class="mc-list" data-paged="4">${rows}</div>${pager()}</div>`;
}

// Review highlights (element 10), the inside of the card (under the small room cards: that column has room, and a busy
// hotline cannot push it off the screen): one review at a time, paged by hand like the hotline.
// A long review is cut to five lines; tapping it opens the whole text in the notice dialog.
export function renderReviews(data, items, lang) {
  if (!data || !items.length) return null;
  return withLang(lang, () => {
    const day = (iso) => dayDate(new Date(iso), lang, 'Europe/Amsterdam');
    const rows = items.map((r) => {
      const who = r.name || t('rvGuest');
      const about = r.room ? ROOMS[r.room].name : 'Sherlocked';
      const flat = (x) => x.replace(/\s+/g, ' ');
      const full = (x) => `${x}\n\n${who}, ${day(r.at)}`;
      const label = r.tr ? trLabel(r.tr, lang) : '';
      const tr = r.tr ? `<button type="button" class="btn-quiet rv-tr" data-rv-tr="${esc(flat(r.tr.text))}" data-own="${esc(flat(r.text))}" data-label="${esc(label)}" aria-pressed="false">${esc(label)}</button>` : '';
      return `<div class="rv pg-item"><div class="rv-open" role="button" tabindex="0" title="${esc(t('rvOpen'))}" data-detail-title="${esc(about)}" data-detail-body="${esc(full(r.text))}"${r.tr ? ` data-detail-tr="${esc(full(r.tr.text))}" data-detail-tr-label="${esc(label)}"` : ''}><div class="rv-top"><span class="rv-stars" role="img" aria-label="${esc(t('rvStars'))}">★★★★★</span><span class="rv-room"${r.room ? ` style="--accent:${esc(ROOMS[r.room].accent)}"` : ''}>${esc(about)}</span></div><div class="rv-text">${hostHtml(flat(r.text))}</div></div><div class="rv-foot"><span class="rv-who">${esc(who)} <span class="dim">· ${esc(day(r.at))}</span></span>${tr}</div></div>`;
    }).join('');
    const num = (n, o) => new Intl.NumberFormat(lang === 'nl' ? 'nl-NL' : 'en-GB', o).format(n);
    const sum = data.average && data.total ? t('rvSum', { avg: num(data.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), n: num(data.total) }) : '';
    const asOf = data.stale ? t('rvAsOf', { t: `${day(data.at)} ${hhmm(localNow(new Date(data.at)))}` }) : '';
    return `<h3>${esc(t('rvTitle'))}</h3><div class="rv-list" data-paged="1">${rows}</div>${pager()}${sum || asOf ? `<div class="rv-sum dim">${esc([sum, asOf].filter(Boolean).join(' · '))}</div>` : ''}`;
  });
}

// Staged loading text (Rik, 2026-12-16): the line changes with the wait, ~0 s what is fetched, ~3 s "taking a little
// longer", ~7 s "almost there". Server markup carries data-ld; the browser arms it (armLoaders) and the timers run there.
export const LD_STAGES = [3000, 7000];
export function loaderHtml(key) {
  return `<span class="ld-wrap" data-ld="${esc(key)}" role="status" aria-live="polite"><span class="ld-dots" aria-hidden="true"><i></i><i></i><i></i></span> <span class="ld-t">${esc(t(key))}</span></span>`;
}

// Person card (decision 17), filled into the contact dialog when a hotline name or number is clicked.
// info: left column (known in Quinbook, bookings 7 days back to upcoming, live, never stored).
// history: the History tab (this number's hotline calls and voicemails, 48 h).
export function renderPerson(p, lang) {
  return withLang(lang, () => {
    const status = p.qbError ? `<span class="chip">${esc(t('qbLookupFailed'))}</span>`
      : p.bookings.length ? `<a class="chip known" href="${esc(p.bookings[0].orderUrl)}" target="_blank" rel="noopener" title="${esc(t('openInQuinbook'))}">${esc(t('knownQb'))}</a>` : '';
    const mail = p.email && !p.qbError ? `<div class="pc-mail"><a href="mailto:${esc(p.email)}" title="${esc(t('sendEmail'))}">${esc(p.email)}</a></div>` : '';
    const bookings = p.qbError ? '' : p.bookings.length
      ? `<ul class="pc-list" data-paged="5">${p.bookings.map((b) => `<li class="pg-item${b.past ? ' past' : ''}"><a href="${esc(b.orderUrl)}" target="_blank" rel="noopener" title="${esc(t('openInQuinbook'))}"><span class="pc-when">${esc(dm(b.start))} ${esc(hhmm(b.start))}</span> ${esc(b.firstName || t('guest'))} · ${esc(b.roomShort)}${b.past ? ` <span class="dim">(${esc(t('pastBooking'))})</span>` : ''}</a></li>`).join('')}</ul>${pager()}`
      : `<p class="dim pc-none">${esc(t('noQbBookings'))}</p>`;
    const history = p.history.length
      ? `<ul class="pc-list" data-paged="5">${p.history.map((h) => `<li class="pg-item"><span class="pc-when">${h.today ? '' : `${esc(t('yesterdayShort'))} `}${esc(hhmm(h.at))}</span>${statusChip(h)} <span class="pc-st">${esc(statusLabel(h))}</span>${h.transcript ? `<div class="mc-vm pc-vm">${esc(h.transcript).replace(/\n/g, '<br>')}</div>` : ''}</li>`).join('')}</ul>${pager()}`
      : `<p class="dim">${esc(t('personHistoryNone'))}</p>`;
    const head = p.bookings.length && !p.qbError ? `<h4>${esc(t('personBookings'))}</h4>` : '';
    const searching = p.searching && !p.qbError ? `<p class="dim pc-searching">${loaderHtml('ldDates')}</p>` : '';
    return { info: `${status ? `<div class="pc-status">${status}</div>` : ''}${mail}${head}${bookings}${searching}`, history, historyCount: p.history.length };
  });
}

export function renderNotices(notices, lang) {
  return withLang(lang, () => renderNoticesInner(notices));
}

function renderNoticesInner(notices) {
  if (!notices.length) return '';
  // One line at a time (faults first), changing every 8 s; arrows to step through when there are several.
  // A notice with a detail (decision 23) opens a small modal when tapped; text and an https link only.
  const det = (n) => (n.detail?.body ? ` role="button" tabindex="0" data-detail-body="${esc(n.detail.body)}" data-detail-url="${esc(n.detail.url || '')}" data-detail-title="${esc(n.text)}"${n.detail.translation ? ` data-detail-tr="${esc(n.detail.translation)}" data-detail-tr-label="${esc(n.detail.translateLabel)}"` : ''}${n.id === 'handover' ? ' data-handover="1"' : ''}${n.id === 'review' ? ' data-confetti="1"' : ''}` : '');
  const more = (n) => (n.detail?.body ? ` <span class="notice-more">${esc(t('noticeMore'))} &#8250;</span>` : '');
  const items = notices.map((n, i) => `<div class="notice ${esc(n.priority)}${i === 0 ? ' on' : ''}${n.detail?.body ? ' has-detail' : ''}"${det(n)}><span class="ntc-tag">${esc(t(n.priority === 'fault' ? 'fault' : n.priority === 'high' ? 'ntcHigh' : 'ntcInfo'))}</span> ${esc(n.text)}${more(n)}</div>`).join('');
  if (notices.length === 1) return `<div class="ticker single">${items}</div>`;
  return `<div class="ticker"><button type="button" class="tk-prev" aria-label="${esc(t('prevNotice'))}">&#8249;</button><div class="tk-items">${items}</div><span class="tk-count">1/${notices.length}</span><button type="button" class="tk-next" aria-label="${esc(t('nextNotice'))}">&#8250;</button></div>`;
}

// "Wed 16 Dec" / "wo 16 dec" (Rik, 2026-12-16). Same Intl call in the browser, so it flips at midnight.
export function dayDate(isoDate, lang = 'en', tz = 'UTC') {
  const d = typeof isoDate === 'string' ? new Date(`${isoDate}T12:00:00Z`) : isoDate;
  return new Intl.DateTimeFormat(lang === 'nl' ? 'nl-NL' : 'en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }).format(d).replace(/\./g, '').replace(',', '');
}

export function renderMain(model) {
  return withLang(model.lang, () => renderHeader(model) + renderMainInner(model));
}

// The page header: logo, greeting, seasonal message (lib/festive.js), clock. On the page it stands above the notices
// bar, outside #main (Rik, 2027-01-01). /api/view still sends header and main as one html, so a page left open on an
// older build keeps working; the browser's refresh() puts each part in its place.
function renderHeader(model) {
  const names = model.greeting.names.length ? `, <span class="who">${esc(model.greeting.names.join(` ${t('and')} `))}</span>` : '';
  return `<header class="top"><a class="logo" href="/?kies" title="${esc(t('chooseRoom'))}"><img src="/brand/sherlocked-os-logo.png" alt="Sherlocked OS"></a>
<div class="greet">${esc(t(model.greeting.key))}${names}</div>${festMessage(model.festive, model.now)}
<div class="clock"><span class="today-date" id="today-date">${esc(dayDate(model.today, model.lang))}</span><span id="clock">${esc(hhmm(model.now))}</span><div class="updated">${esc(t('updated'))} <span id="updated">${esc(hhmm(model.now))}</span></div></div>
<button type="button" class="menu-btn mobile-only" data-menu aria-label="${esc(t('otherRooms'))}" aria-expanded="false"><i></i><i></i><i></i></button></header>`;
}

function renderMainInner(model) {
  const qbErr = model.errors.quinbook
    ? `<div class="error">${esc(t('qbError'))} <a href="${esc(dayLink(model.today))}" target="_blank" rel="noopener">${esc(t('today'))}</a> · <a href="${esc(dayLink(model.tomorrowDate))}" target="_blank" rel="noopener">${esc(t('tomorrow'))}</a></div>` : '';
  const main = model.rooms.find((r) => r.home) || model.rooms[0];
  return `${qbErr}
<div class="layout" data-home="${esc(main.id)}">
<div class="mains">${model.rooms.map((r) => roomFull(r, model, r === main)).join('')}</div>
<div class="rail"><aside class="side">${model.rooms.map((r) => roomCard(r, r === main)).join('')}${hostsDeck(model)}${model.reviews ? '<div class="panel card reviews" id="reviews" hidden></div>' : ''}</aside>
<aside class="side2">${missedCard(model)}${sideCards(model)}</aside></div></div>`;
}

function phoneDialog(model) {
  const tp = model.templates || {};
  return `<dialog class="msg" id="tel" data-tpl-nl="${esc(tp.nl || '')}" data-tpl-en="${esc(tp.en || '')}"><form method="dialog">
<div class="tel-left"><h3><span id="tel-name"></span> <span class="dim" id="tel-when"></span></h3>
<div class="tel-row"><span class="tel-num" id="tel-num"></span><button type="button" class="tel-btn" id="tel-copy" title="${esc(t('telCopyTitle'))}">&#10697; ${esc(t('telCopy'))}</button></div>
<div class="pc" id="tel-person"></div></div>
<div class="tel-right">
<div class="tabs" role="tablist" aria-label="${esc(t('telContactWays'))}"><button type="button" role="tab" id="tel-tab-game" data-tab="game" aria-controls="tel-pane-msg" aria-selected="false" tabindex="-1" hidden>${esc(t('gmTab'))}</button><button type="button" role="tab" id="tel-tab-msg" data-tab="msg" aria-controls="tel-pane-msg" aria-selected="true" class="on">${esc(t('telTabMessage'))}</button><button type="button" role="tab" id="tel-tab-call" data-tab="call" aria-controls="tel-pane-call" aria-selected="false" tabindex="-1">${esc(t('telTabCall'))}</button><button type="button" role="tab" id="tel-tab-hist" data-tab="hist" aria-controls="tel-pane-hist" aria-selected="false" tabindex="-1">${esc(t('telTabHistory'))}</button></div>
<div id="tel-pane-msg" role="tabpanel" aria-labelledby="tel-tab-msg">
<div class="gm-head" id="gm-head" hidden><div class="gm-steps" id="gm-steps" role="group" aria-label="${esc(t('gmTab'))}"></div>
<p class="gm-when" id="gm-when"></p><label class="gm-name" id="gm-name-wrap" hidden><span>${esc(t('gmCodename'))}</span><input id="gm-name" maxlength="40" autocomplete="off"></label></div>
<div class="tel-card"><div class="tel-tools" id="tel-tools"><button type="button" class="tel-btn" id="tel-open-msg">${esc(t('telOpening'))}</button><button type="button" class="tel-btn" id="tel-clear">${esc(t('telClear'))}</button></div>
<textarea id="tel-text" maxlength="600" placeholder="${esc(t('telPlaceholder'))}"></textarea></div>
<div class="tel-send"><div id="tel-qrcode"></div><div class="tel-side"><p>${esc(t('telScan'))} <span id="tel-ch-name">SMS</span> ${esc(t('telScanEnd'))}</p>
<div class="seg" role="group"><button type="button" data-ch="sms" class="on">SMS</button><button type="button" data-ch="wa">WhatsApp</button></div></div></div></div>
<div id="tel-pane-call" role="tabpanel" aria-labelledby="tel-tab-call" hidden><div class="tel-send tel-callpane"><div id="tel-call-qr"></div><div class="tel-side"><p id="tel-call-text"></p><div class="tel-callnum" id="tel-callnum"></div></div></div></div>
<div id="tel-pane-hist" class="pc" role="tabpanel" aria-labelledby="tel-tab-hist" hidden></div></div>
<div class="msg-actions tel-actions"><a class="btn mobile-only" id="tel-call">${esc(t('telCall'))}</a><a class="btn primary mobile-only" id="tel-direct" target="_blank" rel="noopener">${esc(t('telOpenHere'))}</a><button type="button" id="tel-close">${esc(t('close'))}</button></div>
<div class="msg-status" id="tel-status"></div></form></dialog>`;
}



// Client: refresh every 5 minutes; notices every minute; keep the last good screen when a refresh fails;
// swap the main card; countdowns; host messages.
function clientScript(viewQuery, viewId, { demoRinging = false, demoVoicemail = false, gameRooms = null, tkAnim = 'a', handover = null } = {}) {
  return `(()=>{const q=${JSON.stringify(viewQuery)},view=${JSON.stringify(viewId)},L=${JSON.stringify(clientStrings())};let lastOk=Date.now(),current=null,idle=null;
const f=(s,v)=>s.replace(/\\{(\\w+)\\}/g,(m,k)=>v[k]!==undefined?v[k]:m);
const two=n=>String(n).padStart(2,'0');const t=d=>two(d.getHours())+':'+two(d.getMinutes());
${contactActive.toString()}
${amsNow.toString()}
function applyContacts(){const box=document.getElementById('contacts');if(!box)return;const n=amsNow(new Date());let k=0;
box.querySelectorAll('.ct-row').forEach(r=>{let w=null;try{w=JSON.parse(r.dataset.when||'null');}catch(e){}const on=k<${CONTACT_LIMITS.shown}&&contactActive(w,n.wd,n.mins);r.hidden=!on;r.classList.toggle('ct-first',on&&k===0);if(on)k++;});
const none=box.querySelector('.ct-none');if(none)none.hidden=k>0;}
const ctd=document.getElementById('ct-dlg');
document.addEventListener('click',e=>{if(e.target.closest('[data-contacts-all]')){const tp=document.getElementById('ct-all-tpl');if(!tp||!ctd)return;const b=document.getElementById('ct-body');b.innerHTML='';b.appendChild(tp.content.cloneNode(true));ctd.showModal();return;}
if(ctd&&ctd.open&&e.target.closest('#ct-dlg .phone'))ctd.close();},true);
const LDS=${JSON.stringify(LD_STAGES)};
function stages(el,key){if(!el)return;el.innerHTML='<span class="ld-wrap" role="status" aria-live="polite"><span class="ld-dots" aria-hidden="true"><i></i><i></i><i></i></span> <span class="ld-t"></span></span>';arm(el.firstChild,key);}
function arm(w,key){if(!w||w.dataset.armed)return;w.dataset.armed='1';const tx=w.querySelector('.ld-t');tx.textContent=L[key]||L.loading;
setTimeout(()=>{if(w.isConnected)tx.textContent=L.ldSlow;},LDS[0]);setTimeout(()=>{if(w.isConnected)tx.textContent=L.ldAlmost;},LDS[1]);}
function armLoaders(root){(root||document).querySelectorAll('[data-ld]').forEach(w=>arm(w,w.dataset.ld));}
const isLoading=el=>!!(el&&el.querySelector('.ld-wrap'));
const DFMT=new Intl.DateTimeFormat(document.documentElement.lang==='nl'?'nl-NL':'en-GB',{timeZone:'Europe/Amsterdam',weekday:'short',day:'numeric',month:'short'});
// Handover note client (lib/handover.js, api/handover.js).
const HO=${JSON.stringify(handover)};let hoOut=null;
const amsP=d=>Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
const amsIso=d=>{const p=amsP(d);return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second;};
function hoTick(){if(!HO)return;const n=amsIso(new Date());document.querySelectorAll('.ho-prompt').forEach(p=>{p.hidden=!!hoOut||n<(p.dataset.hoAfter||'9');});}
if(HO){const hq='/api/handover?room='+encodeURIComponent(HO.room)+(HO.demo?'&demo=handover':'');const hd=document.getElementById('ho-dlg'),htx=document.getElementById('ho-text'),hst=document.getElementById('ho-status'),hc=document.getElementById('ho-count');let hoName='',hoFrom='';
const cnt=()=>{hc.textContent=htx.value.length+'/300';};htx.addEventListener('input',cnt);
document.addEventListener('click',e=>{const b=e.target.closest('[data-ho-write]');if(!b)return;hoName=b.dataset.hoName||'';hoFrom=b.dataset.hoFromName||'';document.getElementById('ho-title').textContent=b.dataset.hoTitle||'';htx.value=hoOut?hoOut.text:'';hst.textContent='';cnt();hd.showModal();htx.focus();});
document.getElementById('ho-save').onclick=async()=>{hst.textContent='';try{const r=await fetch(hq,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({room:HO.room,action:'write',text:htx.value,from:hoFrom})});const j=await r.json();
if(!r.ok){hst.textContent=L[{empty:'hoErrEmpty',too_long:'hoErrLong',not_allowed:'hoErrNotAllowed'}[j.error]||'hoErr'];return;}hoOut=j.deleted?null:j.note;hst.textContent=j.deleted?L.hoDeleted:hoName?f(L.hoSavedName,{name:hoName}):L.hoSaved;hoTick();}catch(e){hst.textContent=L.hoErr;}};
const when=at=>{const d=new Date(at),p=amsP(d),n=amsP(new Date());const hm=p.hour+':'+p.minute;return f(L.hoWrittenAt,{when:(p.year+p.month+p.day===n.year+n.month+n.day?'':L.hoYesterday+' ')+hm});};
function hoLoad(){fetch(hq,{cache:'no-store'}).then(r=>r.ok?r.json():null).then(j=>{if(!j)return;hoOut=j.outgoing;hoTick();const n=j.incoming;if(!n||n.read)return;
const ev=document.getElementById('ho-env'),card=document.getElementById('ho-card'),title=n.from?f(L.hoFrom,{name:n.from}):L.hoFromAnon;document.getElementById('ho-from-l').textContent=title;card.classList.remove('open');ev.hidden=false;
card.addEventListener('click',()=>{card.classList.add('open');const ms=matchMedia('(prefers-reduced-motion: reduce)').matches?0:900;setTimeout(()=>{ev.hidden=true;openNotice({dataset:{detailTitle:title+' · '+when(n.at),detailBody:n.text,detailUrl:'',handover:'1'}});
fetch(hq,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({room:HO.room,action:'read'})}).then(()=>notices()).catch(()=>{});},ms);},{once:true});}).catch(()=>{});}
hoLoad();
// "Close and delete note": two steps on the same button (first "Delete for everyone?", 4 s to confirm); then the note
// is gone on every computer of this room and the yellow bar updates at once. "Close note" stays the default.
const db=document.getElementById('ntc-delete');let dbT=null;if(db)db.onclick=async()=>{const dl=document.getElementById('ntc-dlg');if(db.hidden||!dl||dl.dataset.handover!=='1'){db.classList.remove('confirm');return;}if(!db.classList.contains('confirm')){db.classList.add('confirm');db.textContent=L.hoDeleteConfirm;clearTimeout(dbT);
dbT=setTimeout(()=>{db.classList.remove('confirm');db.textContent=L.hoCloseDelete;},4000);return;}clearTimeout(dbT);db.disabled=true;
try{const r=await fetch(hq,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({room:HO.room,action:'delete'})});if(r.ok){nd.close();document.getElementById('ho-env').hidden=true;await notices();}}catch(e){}db.disabled=false;};}
// Tomorrow panel: open rooms are remembered for this page session (not stored), re-applied after each refresh;
// the first open per room fetches tomorrow's list with free slots (one small call, nothing stored).
// tmFull holds the fetched list only until the next refresh; tmSeq makes sure a late answer never overwrites newer
// content (quick toggles, or a fetch that returns after a refresh).
const tmOpen=new Set(),tmFull={},tmSeq={};
const tmBox=id=>document.querySelector('[data-tm-box="'+id+'"]');
function tmApply(id){const b=tmBox(id),g=document.querySelector('[data-tm-toggle="'+id+'"]');if(!b||!g)return;const on=tmOpen.has(id);
b.hidden=!on;g.setAttribute('aria-expanded',on);g.textContent=on?L.tmHide:f(L.tmShow,{n:g.dataset.n});if(on&&tmFull[id])b.innerHTML=tmFull[id];}
async function tmFetch(id){const s=tmSeq[id]=(tmSeq[id]||0)+1;const b=tmBox(id);if(!b)return;
if(!b.querySelector('.tm-loading'))b.insertAdjacentHTML('afterbegin','<p class="tm-loading dim">'+L.tmLoading+'</p>');let html=null;
try{const r=await fetch('/api/view?part=tomorrow&tmroom='+encodeURIComponent(id)+'&'+q,{cache:'no-store'});if(r.ok)html=(await r.json()).html||null;}catch(e){}
if(tmSeq[id]!==s)return;const b2=tmBox(id);if(!b2)return;const l=b2.querySelector('.tm-loading');if(l)l.remove();if(html&&tmOpen.has(id)){tmFull[id]=html;b2.innerHTML=html;}}
function tmToggle(id){if(tmOpen.has(id))tmOpen.delete(id);else tmOpen.add(id);tmApply(id);if(tmOpen.has(id)&&!tmFull[id])tmFetch(id);}
// After a refresh: forget the old list, show the fresh booked rows that came with the page at once, refetch free slots.
function tmReapply(){for(const k of Object.keys(tmFull))delete tmFull[k];tmOpen.forEach(id=>{tmApply(id);tmFetch(id);});}
function tick(){applyContacts();hoTick();const dd=document.getElementById('today-date');if(dd)dd.textContent=DFMT.format(new Date()).replace(/\\./g,'').replace(',','');const c=document.getElementById('clock');if(c)c.textContent=t(new Date());
const now=new Date();document.querySelectorAll('[data-bar-start]').forEach(b=>{const s=new Date(b.dataset.barStart),e=b.dataset.barEnd?new Date(b.dataset.barEnd):null;
let frac=0,left=0;if(now<s){left=Math.round((s-now)/60000);frac=Math.min(1,left/120);}else if(e&&now<e){left=Math.round((e-now)/60000);frac=(e-now)/(e-s);}
b.querySelector('i').style.width=(frac*100).toFixed(1)+'%';const lab=b.parentElement.querySelector('[data-bar-label]');
if(lab)lab.textContent=left>0&&left<=720?(now<s?rel(left):f(L.timeLeft,{h:Math.floor(left/60),mm:two(left%60),len:b.dataset.barLen||Math.round((e-s)/60000)})):'';
if(b.dataset.barRefresh!==undefined&&e&&now>=e&&!b.dataset.done){b.dataset.done=1;soon();}});
document.querySelectorAll('[data-rel-start]').forEach(x=>{const s=new Date(x.dataset.relStart),m=Math.round((s-now)/60000);x.textContent=m>0&&m<90?rel(m):now<s?f(L.startsAt,{t:t(s)}):'';});
document.querySelectorAll('[data-reset-start]').forEach(x=>{const s=new Date(x.dataset.resetStart),e=new Date(x.dataset.resetEnd),lab=x.querySelector('[data-reset-label]'),i=x.querySelector('.tbar i'),b=x.querySelector('.tbar');
if(now>=e){x.hidden=true;if(!x.dataset.done){x.dataset.done=1;soon();}return;}
if(now>=s){x.classList.add('active');b.classList.remove('track');i.style.width=((e-now)/(e-s)*100).toFixed(1)+'%';const m=Math.max(1,Math.round((e-now)/60000));
lab.textContent=f(L.timeLeft,{h:Math.floor(m/60),mm:two(m%60),len:x.dataset.resetLen});}});}
function rel(m){return f(L.relIn,{h:Math.floor(m/60),mm:two(m%60)});}
let soonT=null;function soon(){clearTimeout(soonT);soonT=setTimeout(refresh,15000);}
function show(id){const l=document.querySelector('.layout');if(!l)return;id=id||l.dataset.home;current=id===l.dataset.home?null:id;
l.querySelectorAll('.room-full').forEach(e=>e.classList.toggle('is-main',e.dataset.room===id));
l.querySelectorAll('.room-card').forEach(e=>e.classList.toggle('is-main',e.dataset.card===id));
clearTimeout(idle);if(current)idle=setTimeout(()=>show(null),180000);}
document.addEventListener('click',e=>{const v=e.target.closest('.mc-row[data-row-open]');if(v&&!e.target.closest('a')){const b=v.querySelector('.phone');if(b){e.stopPropagation();openTel(v.dataset.vm?Object.assign({},b.dataset,{vm:v.dataset.vm,vmHead:v.dataset.vmHead}):b.dataset);return;}}const p=e.target.closest('.phone');if(p){e.stopPropagation();openTel(p.dataset);return;}
const go=e.target.closest('.g-open');if(go){const b=go.closest('.game').querySelector('.g-meta .phone');if(b){e.stopPropagation();openTel(b.dataset);return;}}
const row=e.target.closest('.game[data-href]');if(row&&!e.target.closest('button,a,details')){window.open(row.dataset.href,'_blank','noopener');return;}
if(e.target.closest('[data-menu]')){const o=document.body.classList.toggle('menu-open');document.querySelectorAll('[data-menu]').forEach(b=>b.setAttribute('aria-expanded',o));return;}
const c=e.target.closest('[data-card]');if(c){show(c.dataset.card);document.body.classList.remove('menu-open');window.scrollTo(0,0);return;}
if(e.target.closest('[data-go-home]')){show(null);return;}
const tg=e.target.closest('[data-tm-toggle]');if(tg){tmToggle(tg.dataset.tmToggle);return;}
const mb=e.target.closest('[data-more]');if(mb){const fr=mb.closest('.room-full');fr.classList.toggle('show-more');mb.textContent=fr.classList.contains('show-more')?L.fewer:L.moreGames;return;}
});
// Paged lists: [data-paged=N] shows N .pg-item at a time; the [data-pager] right after it gets one pill per page.
// Paging is by the user only (arrows, dots); no automatic rotation (Rik, 2026-12-11). data-auto=ms is still supported.
function paginate(root){(root||document).querySelectorAll('[data-paged]').forEach(list=>{const items=[...list.querySelectorAll(':scope > .pg-item')],n=+list.dataset.paged||4;
const pages=Math.ceil(items.length/n),pg=list.nextElementSibling&&list.nextElementSibling.matches('[data-pager]')?list.nextElementSibling:null;clearTimeout(list._t);
if(!pg)return;if(pages<2){pg.hidden=true;items.forEach(x=>x.hidden=false);return;}pg.hidden=false;
const chev=(d,lab)=>'<button type="button" class="pg-arrow" data-step="'+d+'" aria-label="'+lab+'"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="'+(d<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7')+'"/></svg></button>';
pg.innerHTML=chev(-1,L.prevPage)+'<span class="pg-dots">'+Array.from({length:pages},(_,i)=>'<button type="button" class="pg-dot" aria-label="'+(i+1)+'/'+pages+'"><i></i></button>').join('')+'</span>'+chev(1,L.nextPage);
const dots=()=>[...pg.querySelectorAll('.pg-dot')];
const auto=+list.dataset.auto||0;let cur=0;const go=(p)=>{cur=(p+pages)%pages;items.forEach((x,i)=>{x.hidden=Math.floor(i/n)!==cur;x.classList.toggle('pg-first',i===cur*n);});
dots().forEach((b,i)=>{b.classList.toggle('on',i===cur);b.setAttribute('aria-current',i===cur?'page':'false');const bar=b.firstChild;bar.style.transition='none';bar.style.width=i<cur?'100%':'0';
if(i===cur&&auto){void bar.offsetWidth;bar.style.transition='width '+auto+'ms linear';bar.style.width='100%';}else if(i===cur)bar.style.width='100%';});
clearTimeout(list._t);if(auto)list._t=setTimeout(()=>go(cur+1),auto);};
pg.onclick=e=>{const a=e.target.closest('.pg-arrow');if(a){go(cur+(+a.dataset.step));return;}const b=e.target.closest('.pg-dot');if(b)go(dots().indexOf(b));};
if(auto){const card=list.parentElement;card.onmouseenter=()=>{clearTimeout(list._t);const b=dots()[cur].firstChild;b.style.transition='none';b.style.width='100%';};card.onmouseleave=()=>go(cur);}
// Same height on every page (Rik, 2026-12-11): reserve the tallest page so the pager never moves.
list.style.minHeight='';let h=0;for(let p=0;p<pages;p++){items.forEach((x,i)=>x.hidden=Math.floor(i/n)!==p);h=Math.max(h,list.offsetHeight);}if(h)list.style.minHeight=h+'px';
go(0);});}
paginate();
document.querySelectorAll('[data-refresh]').forEach(a=>{a.href='/refresh?to='+encodeURIComponent(location.pathname+location.search);
a.addEventListener('click',()=>{let ts=document.getElementById('ld-toast');if(!ts){ts=document.createElement('div');ts.id='ld-toast';ts.className='ld-toast';document.body.appendChild(ts);}stages(ts,'ldBookings');});});
// Names in the hotline arrive after the page (Quinbook list over three weeks can take seconds).
// Names for the hotline card (2026-12-16): the last named card is kept in page memory only (never localStorage) and put
// back after a refresh while its rows are unchanged (at most 30 min); near first, wide only when near missed a number.
let hlMem=null;const HL_MAX=30*60*1000;
const hlSig=c=>[...c.querySelectorAll('.mc-list .mc-row')].map(r=>r.className+'|'+((r.querySelector('[data-person]')||{}).dataset||{}).person+'|'+((r.querySelector('.mc-time')||{}).textContent||'')).join(';');
function hlPut(h){const cur=document.getElementById('missed-calls');if(!cur)return;cur.outerHTML=h;paginate(document.getElementById('missed-calls').parentElement);if(typeof applyLive==='function')applyLive();}
async function hotlineNames(){if(${demoVoicemail ? 'true' : 'false'})return;const c=document.getElementById('missed-calls');if(!c||!c.querySelector('[data-person]'))return;const sig=hlSig(c);
if(hlMem&&hlMem.sig===sig&&Date.now()-hlMem.at<HL_MAX){hlPut(hlMem.html);return;}
for(const scope of ['near','wide']){try{const r=await fetch('/api/view?part=hotline&scope='+scope+'&'+q,{cache:'no-store'});if(!r.ok)continue;const j=await r.json();const cur=document.getElementById('missed-calls');
if(!j.hotline||!cur||hlSig(cur)!==sig)continue;hlPut(j.hotline);if(scope==='wide'||j.complete){hlMem={sig,html:j.hotline,at:Date.now()};return;}}catch(e){}}}
hotlineNames();
// Review highlights load after the page. The card keeps its last content (page memory only) while a refresh runs.
let rvHtml=null;function rvPut(){const c=document.getElementById('reviews');if(!c)return;c.hidden=!rvHtml;if(!rvHtml){c.innerHTML='';return;}if(c._h===rvHtml)return;c._h=rvHtml;c.innerHTML=rvHtml;paginate(c);}
async function reviews(){if(!document.getElementById('reviews'))return;rvPut();try{const r=await fetch('/api/view?part=reviews&'+q,{cache:'no-store'});if(!r.ok)return;rvHtml=(await r.json()).html;rvPut();}catch(e){}}
reviews();
// A failed poll shows the banner, keeps the old data and retries once after 15 s; the 5-min timer keeps running.
// The access gate (401/403, a redirect, or an HTML page) gets its own line with a Refresh link (2026-12-16).
let refFail=0;
async function refresh(){let auth=false;try{const r=await fetch('/api/view?'+q,{cache:'no-store'});if(r.status===401||r.status===403||r.redirected){auth=true;throw 0;}
if(!r.ok||!(r.headers.get('content-type')||'').includes('json'))throw 0;const j=await r.json();
setNotices(j.notices);const m=document.getElementById('main');
if(!j.quinbookOk&&m.dataset.ok==='1')throw 0;const tp=document.createElement('template');tp.innerHTML=j.html;const nh=tp.content.querySelector('header.top'),oh=document.querySelector('header.top');if(nh&&oh)oh.replaceWith(nh);m.replaceChildren(tp.content);tmReapply();paginate(m);if(typeof applyLive==='function')applyLive();hotlineNames();reviews();m.dataset.ok=j.quinbookOk?'1':'0';lastOk=Date.now();
if(current)show(current);refFail=0;document.body.classList.remove('stale');const b=document.getElementById('stale');if(b)b.hidden=true;}
catch(e){refFail++;document.body.classList.add('stale');const b=document.getElementById('stale');if(b){b.hidden=false;
b.querySelector('.st-data').hidden=auth;b.querySelector('.st-auth').hidden=!auth;b.querySelector('.st-time').textContent=t(new Date(lastOk));}if(refFail===1&&!auth)soon();}tick();}
// Wake-up (laptop sleep, tab back, network back): tick at once and refresh when the data is over a minute old.
let lastWake=0,lastBeat=Date.now();function wake(){if(document.hidden)return;tick();if(Date.now()-lastOk>60000&&Date.now()-lastWake>20000){lastWake=Date.now();refresh();}}
document.addEventListener('visibilitychange',wake);window.addEventListener('pageshow',wake);window.addEventListener('online',wake);
setInterval(()=>{const n=Date.now();if(n-lastBeat>120000)wake();lastBeat=n;},15000);
async function notices(){try{const r=await fetch('/api/view?part=notices&'+q,{cache:'no-store'});if(r.ok){const j=await r.json();setNotices(j.notices);}}catch(e){}}
// Redraw only when the notices themselves changed (the browser's own innerHTML never equals the server's text), so the minute
// poll does not restart the rotation or flicker for nothing. The bar flickers only when a notice is new.
function ntcKeys(el){return [...el.querySelectorAll('.notice')].map(e=>e.textContent+JSON.stringify(e.dataset));}
function setNotices(h){const n=document.getElementById('notices'),d=document.createElement('template');d.innerHTML=h;const was=ntcKeys(n),now=ntcKeys(d.content);
if(was.join('\\n')===now.join('\\n'))return;n.innerHTML=h;startTicker();if(now.some(k=>!was.includes(k)))animTk(n.querySelector('.notice.on'));}
let tk=0,tkTimer=null;
function step(d){const it=[...document.querySelectorAll('#notices .notice')];if(it.length<2)return;tk=(tk+d+it.length)%it.length;
it.forEach((e,i)=>e.classList.toggle('on',i===tk));const c=document.querySelector('#notices .tk-count');if(c)c.textContent=(tk+1)+'/'+it.length;animTk(it[tk]);}
// Change to the next notice, or a new notice coming in: the bar flickers once and the text slides in (A; Rik, 2027-01-01,
// replaces the light sweep of 2026-12-16). Never a continuous blink. B (preview ?demo=typewriter): the text is revealed left to right, at most 1.5 s. Off with reduced motion.
const TKA=${JSON.stringify(tkAnim)};
function animTk(el){if(!el||matchMedia('(prefers-reduced-motion: reduce)').matches)return;const n=document.getElementById('notices');n.classList.add('anim');
if(TKA==='b'){const len=el.textContent.length;el.style.setProperty('--tw',Math.min(1500,Math.max(400,len*30))+'ms');el.style.setProperty('--tws',Math.max(8,Math.min(len,60)));el.classList.remove('tw');void el.offsetWidth;el.classList.add('tw');}
else{n.classList.remove('flash');el.classList.remove('slide');void n.offsetWidth;n.classList.add('flash');el.classList.add('slide');}}
function startTicker(){clearInterval(tkTimer);tk=0;tkTimer=setInterval(()=>step(1),8000);}
document.addEventListener('click',e=>{if(e.target.closest('.tk-next')){step(1);startTicker2();}else if(e.target.closest('.tk-prev')){step(-1);startTicker2();}});
function startTicker2(){clearInterval(tkTimer);tkTimer=setInterval(()=>step(1),8000);}
// Notice detail (decision 23): tap a notice with a detail to read it; the link shows its domain and opens in a new tab.
const nd=document.getElementById('ntc-dlg');${confettiClient()}if(nd)nd.addEventListener('close',()=>cfEnd());
// Translate button (Rik, 2026-12-23): Google's own translation, already in the page; a second tap shows the original.
// Text with marked host names, built as nodes (never as HTML): the odd parts are names.
function hostText(box,x){box.textContent='';x.split(/[\uE000\uE001]/).forEach((p,i)=>{if(i%2){const n=document.createElement('b');n.className='rv-host';n.textContent=p;box.appendChild(n);}else box.appendChild(document.createTextNode(p));});}
function trShow(b,on,box,own,tr){hostText(box,on?tr:own);b.textContent=on?L.rvOriginal:b.dataset.label;b.setAttribute('aria-pressed',on);}
document.addEventListener('click',e=>{const b=e.target.closest('.rv-tr');if(b)trShow(b,b.getAttribute('aria-pressed')!=='true',b.closest('.rv').querySelector('.rv-text'),b.dataset.own,b.dataset.rvTr);});
function openTr(el){const b=document.getElementById('ntc-tr'),box=document.getElementById('ntc-body'),own=el.dataset.detailBody||'',tr=el.dataset.detailTr;b.hidden=!tr;if(!tr)return;b.dataset.label=el.dataset.detailTrLabel;
const c=el.closest('.rv'),cb=c&&c.querySelector('.rv-tr');trShow(b,!!cb&&cb.getAttribute('aria-pressed')==='true',box,own,tr);b.onclick=()=>trShow(b,b.getAttribute('aria-pressed')!=='true',box,own,tr);}
function openNotice(el){if(!nd)return;document.getElementById('ntc-title').textContent=el.dataset.detailTitle||'';hostText(document.getElementById('ntc-body'),el.dataset.detailBody||'');openTr(el);
const u=el.dataset.detailUrl||'',lw=document.getElementById('ntc-link-wrap'),la=document.getElementById('ntc-link');let host='';try{const p=new URL(u);if(p.protocol==='https:')host=p.hostname;}catch(e){}
lw.hidden=!host;if(host){la.href=u;la.textContent=host.replace(/^www\./,'')+' \u2197';}else la.removeAttribute('href');const hd2=!!el.dataset.handover,db=document.getElementById('ntc-delete');nd.dataset.handover=hd2?'1':'';if(db){db.hidden=!hd2;db.classList.remove('confirm');db.textContent=L.hoCloseDelete;}document.getElementById('ntc-close').textContent=hd2?L.hoCloseNote:L.close;cfStart(el,nd);nd.showModal();}
document.addEventListener('click',e=>{const el=e.target.closest('#notices .notice[data-detail-body],.rv-open[data-detail-body]');if(el)openNotice(el);});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches&&e.target.matches('#notices .notice[data-detail-body],.rv-open[data-detail-body]')){openNotice(e.target);}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches&&e.target.matches('[data-row-open],.g-open')){e.target.click();return;}const row=e.target.closest&&e.target.closest('.game[data-href]');if(row&&e.key==='Enter')window.open(row.dataset.href,'_blank','noopener');});
const tel=document.getElementById('tel');let tch='sms',tnum='',tinfo={};
// Game messages (Rik, 2026-12-14): numbered steps per room; the host scans the QR with the desk phone.
const GM=${JSON.stringify(gameRooms || DEFAULT_ROOMS).replace(/</g, '\\u003c')};let gm=null,gmi=0;
${gmClock.toString()}
${gmFill.toString()}
${gmAt.toString()}
${gmMeet.toString()}
${gmDue.toString()}
const gmName=()=>document.getElementById('gm-name').value.trim();
function gmWhen(m){const w=m.timing||{},at=gmAt(m,gm.turbo);
if(m.whenText)return at==null?m.whenText:m.whenText+' ('+gmClock(gm.start,at)+')';
if(w.type==='before_start')return f(L.gmBefore,{n:w.minutes===60?L.gmHour:w.minutes%60===0?f(L.gmHours,{h:w.minutes/60}):f(L.gmMins,{m:w.minutes}),t:gmClock(gm.start,at)});
if(w.type==='after_start')return at?f(L.gmAfterStart,{m:at,t:gmClock(gm.start,at)}):f(L.gmAtStart,{t:gmClock(gm.start,0)});
return L.gmManual;}
const gmNeeds=m=>(m.requires||[]).indexOf('team_codename')>=0;
function gmBlocked(){return ttab==='game'&&gm&&gm.list[gmi]&&gmNeeds(gm.list[gmi])&&!gmName();}
function gmSelect(i){gmi=i;const m=gm.list[i];const due=gmDue(gm.list,gm.start,localNowIso(),gm.turbo,gm.mins);
document.getElementById('gm-steps').innerHTML=gm.list.map((x,k)=>'<button type="button" class="gm-step'+(k===i?' on':'')+(k===due?' due':'')+'" data-gm="'+k+'" aria-pressed="'+(k===i)+'"><b>'+(k+1)+'</b><small>'+x.label+'</small></button>').join('');
document.getElementById('gm-when').textContent=gmWhen(m);document.getElementById('gm-name-wrap').hidden=!gmNeeds(m);
document.getElementById('tel-text').value=gmFill(m,gm.start,gmName(),gmMeet(gm.list,gm.turbo));telRender();}
function localNowIso(){const d=new Date();return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate())+'T'+two(d.getHours())+':'+two(d.getMinutes())+':00';}
const digits=s=>s.replace(/[^0-9+]/g,'');
${telUri.toString()}
let ttab='msg';
function qrInto(box,u,size){try{const q=qrcode(0,'M');q.addData(u);q.make();box.innerHTML=q.createSvgTag({cellSize:size,margin:2,scalable:true});}catch(e){box.textContent=L.telTooLong;}}
function tabs(){return [...tel.querySelectorAll('[role=tab]')].filter(b=>!b.hidden).map(b=>b.dataset.tab);}
function setTab(n,focus){ttab=n;tel.querySelectorAll('[role=tab]').forEach(b=>{const on=b.dataset.tab===n;b.classList.toggle('on',on);b.setAttribute('aria-selected',on);b.tabIndex=on?0:-1;if(on&&focus)b.focus();});
const wasGame=document.getElementById('gm-head').hidden===false;document.getElementById('tel-pane-msg').hidden=n!=='msg'&&n!=='game';document.getElementById('gm-head').hidden=n!=='game';document.getElementById('tel-tools').hidden=n==='game';
if(n==='game'&&gm&&!wasGame){const due=gmDue(gm.list,gm.start,localNowIso(),gm.turbo,gm.mins);gmSelect(due==null?0:due);}else if(n!=='game'&&wasGame)telRender();document.getElementById('tel-pane-call').hidden=n!=='call';document.getElementById('tel-pane-hist').hidden=n!=='hist';document.getElementById('tel-direct').hidden=n!=='msg'&&n!=='game';
if(n==='call'){const u=telUri(tnum);document.getElementById('tel-callnum').textContent=tnum;document.getElementById('tel-call-text').textContent=tinfo.name?f(L.telCallScan,{name:tinfo.name}):L.telCallScanAnon;qrInto(document.getElementById('tel-call-qr'),u,6);}}
function telUrl(){const txt=document.getElementById('tel-text').value;const d=digits(ttab==='game'&&gm&&gm.phone?gm.phone:tnum);
return tch==='wa'?'https://wa.me/'+d.replace(/^[+]/,'')+'?text='+encodeURIComponent(txt):'sms:'+d+'?&body='+encodeURIComponent(txt);}
const isPhone=matchMedia('(max-width:700px)').matches;
function telRender(){const u=telUrl();const dl=document.getElementById('tel-direct');dl.href=u;dl.textContent=isPhone?(tch==='wa'?L.telOpenWa:L.telOpenSms):L.telOpenHere;
document.getElementById('tel-call').href=telUri(tnum);document.getElementById('tel-ch-name').textContent=tch==='wa'?'WhatsApp':'SMS';
const qb=document.getElementById('tel-qrcode');if(gmBlocked()){qb.innerHTML='<p class="gm-need">'+L.gmNeedName+'</p>';dl.removeAttribute('href');}else qrInto(qb,u,4);}
function fillTpl(){const t=tel.dataset[tinfo.lang==='nl'?'tplNl':'tplEn']||'';const room=(document.querySelector('.room-full[data-room="'+tinfo.room+'"]')||{dataset:{}}).dataset.short||'';
document.getElementById('tel-text').value=t.replaceAll('{naam}',tinfo.name||'').replaceAll('{tijd}',tinfo.time||'').replaceAll('{kamer}',room);telRender();}
function openTel(d){tinfo=d;tnum=d.phone;tch='sms';document.getElementById('tel-name').textContent=d.name||L.guest;document.getElementById('tel-when').textContent=d.time||'';
document.getElementById('tel-num').textContent=d.phone;document.getElementById('tel-status').textContent='';tel.querySelectorAll('[data-ch]').forEach(b=>b.classList.toggle('on',b.dataset.ch==='sms'));
document.getElementById('tel-text').value='';
// Game tab: from a booking card of a room with game messages it opens first; from a hotline row only with a game
// booking today (that slot's contact goes in the QR), and there the first tab stays Send message.
const hot=d.src==='hotline',gRoom=hot?d.gameRoom:d.room,gStart=hot?d.gameStart:d.start,rf=document.querySelector('.room-full[data-room="'+gRoom+'"]');
gm=GM[gRoom]&&GM[gRoom].length&&gStart?{room:gRoom,start:gStart,list:GM[gRoom],turbo:!!(rf&&rf.dataset.turbo),mins:+(rf&&rf.dataset.minutes)||90,phone:hot?(d.gamePhone||''):''}:null;
gmi=0;document.getElementById('gm-name').value='';document.getElementById('gm-head').hidden=true;
document.getElementById('tel-tab-game').hidden=!gm;document.getElementById('tel-open-msg').hidden=!!gm;telRender();
// One person modal for every number (Rik, 2026-12-12): person on the left, Send message | Call now | Call history on
// the right, opening on Send message. Bookings near first, then wide (wide only for hotline callers: API says complete).
// Call history shows "Loading..." until the person call returns; it is only fetched once, when the modal opens.
const pc=document.getElementById('tel-person'),ph=document.getElementById('tel-pane-hist');tel.classList.add('person');setTab(d.vm?'hist':gm&&!hot?'game':'msg');
stages(pc,'ldPerson');if(d.vm){const li=document.createElement('div');li.className='pc-vm-now';const h=document.createElement('div');h.className='pc-when';h.textContent=d.vmHead||'';const tx=document.createElement('div');tx.className='mc-vm pc-vm';tx.textContent=d.vm;li.append(h,tx);ph.replaceChildren(li);}else stages(ph,'ldHistory');const n=d.person||'';const hTab=document.getElementById('tel-tab-hist');hTab.textContent=L.telTabHistory;
if(!n){pc.textContent='';ph.textContent=L.personHistoryNone;hTab.textContent=L.telTabHistory+' (0)';}
else{const load=(scope)=>fetch('/api/person?scope='+scope+'&number='+encodeURIComponent(n)+'&lang='+document.documentElement.lang,{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject(r.status)).then(j=>{if(tinfo.person!==n)return j;pc.innerHTML=j.info;ph.innerHTML=j.history;armLoaders(pc);if(j.historyCount!=null)hTab.textContent=L.telTabHistory+' ('+j.historyCount+')';paginate(pc);paginate(ph);if(j.firstName&&!d.name){tinfo.name=j.firstName;document.getElementById('tel-name').textContent=j.firstName;}return j;});
load('near').then(j=>j&&j.complete?null:load('wide')).catch(()=>{if(tinfo.person===n){const s=pc.querySelector('.pc-searching');if(s)s.remove();if(!pc.querySelector('.pc-list,.pc-none'))pc.textContent=L.qbLookupFailed;if(isLoading(ph))ph.textContent='';}});}
if(d.staff)setTab('call');tel.showModal();}
tel.addEventListener('click',e=>{const tb=e.target.closest('[role=tab]');if(tb){setTab(tb.dataset.tab);return;}const gs=e.target.closest('[data-gm]');if(gs){gmSelect(+gs.dataset.gm);return;}const b=e.target.closest('[data-ch]');if(b){tch=b.dataset.ch;tel.querySelectorAll('[data-ch]').forEach(x=>x.classList.toggle('on',x===b));telRender();}});
document.getElementById('tel-text').addEventListener('input',telRender);
document.getElementById('gm-name').addEventListener('input',()=>{if(gm){document.getElementById('tel-text').value=gmFill(gm.list[gmi],gm.start,gmName(),gmMeet(gm.list,gm.turbo));telRender();}});
tel.querySelector('[role=tablist]').addEventListener('keydown',e=>{const k=e.key,ts=tabs(),i=ts.indexOf(ttab);if(!['ArrowLeft','ArrowRight','Home','End'].includes(k))return;e.preventDefault();
setTab(k==='Home'?ts[0]:k==='End'?ts[ts.length-1]:ts[(i+(k==='ArrowRight'?1:-1)+ts.length)%ts.length],true);});
document.getElementById('tel-open-msg').onclick=fillTpl;
document.getElementById('tel-clear').onclick=()=>{document.getElementById('tel-text').value='';telRender();document.getElementById('tel-text').focus();};
document.getElementById('tel-close').onclick=()=>tel.close();
document.getElementById('tel-copy').onclick=async()=>{const s=document.getElementById('tel-status');try{await navigator.clipboard.writeText(digits(tnum));s.textContent=L.telCopied;}
catch(e){const r=document.createRange();r.selectNodeContents(document.getElementById('tel-num'));const sel=getSelection();sel.removeAllRanges();sel.addRange(r);s.textContent=L.telSelected;}};
// Live calls (backlog B2): poll /api/live every 3 s while the tab is visible; the yellow bar and the hotline card
// show a ringing desk call until it is answered or ends: on the hotline card, and as a centred "Incoming call" line in the
// notices bar that pushes the notices aside. The bar keeps its own colour: no glow, no recolour (Rik, 2026-12-12).
const RING=${JSON.stringify(RINGING_ICON)};let ring=[],liveT=null;const hasLive=!!document.getElementById('mc-live');
const who=c=>(c.firstName?c.firstName+' · ':'')+(c.number||L.unknownNumber);
function applyLive(){const bar=document.getElementById('live-call'),row=document.getElementById('mc-live'),card=document.getElementById('missed-calls');const on=ring.length>0;
document.body.classList.toggle('ringing',on);if(card)card.classList.toggle('ringing',on);
if(bar){bar.hidden=!on;bar.innerHTML=on?'<span class="lc-ic">'+RING+'</span><b>'+L.incomingCall+'</b> <span class="lc-who"></span>':'';if(on)bar.querySelector('.lc-who').textContent=ring.map(c=>c.firstName||c.number||L.unknownNumber).join('  ·  ');}
if(row){row.hidden=!on;row.innerHTML=ring.map(()=>'<div class="mc-ring"><div class="mc-ic"><span class="st-ic st-ringing" title="'+L.ringingNow+'" role="img" aria-label="'+L.ringingNow+'">'+RING+'</span></div><div class="mc-time">'+L.ringNowShort+'</div><span class="mc-ring-who"></span><span class="lang st-word">'+L.ringingNow+'</span></div>').join('');
row.querySelectorAll('.mc-ring-who').forEach((e,i)=>{e.textContent=ring[i].firstName||ring[i].number||L.unknownNumber;e.title=who(ring[i]);});}}
async function live(){try{const r=await fetch('/api/live?room='+encodeURIComponent(view),{cache:'no-store'});if(r.ok){const j=await r.json();const k=JSON.stringify(j.ringing||[]);if(k!==JSON.stringify(ring)){ring=j.ringing||[];applyLive();}}}catch(e){}}
function liveLoop(){clearTimeout(liveT);if(!hasLive||document.hidden)return;liveT=setTimeout(async()=>{await live();liveLoop();},3000);}
document.addEventListener('visibilitychange',()=>{if(DEMO)return;if(!document.hidden&&hasLive)live();liveLoop();});
const DEMO=${demoRinging ? 'true' : 'false'};
if(DEMO){ring=[{firstName:'Demo',number:'+31 6 00 00 00 00',startedAt:new Date().toISOString()}];applyLive();}
else if(hasLive){live();liveLoop();}
setInterval(tick,15000);startTicker();setInterval(refresh,5*60*1000);setInterval(notices,60*1000);tick();})();`;
}

function floaters(model, opts) {
  return `<button class="fb-tab" id="fb-tab" type="button">${esc(t('feedback'))}</button>
<div class="fb-panel" id="fb-panel" hidden><form id="fb-form"><b>${esc(t('feedbackTitle'))}</b>
<p class="dim" style="margin:.3rem 0 .5rem;font-size:.95rem">${esc(t('feedbackHint'))}</p>
<label class="fb-label" for="fb-name">${esc(t('fbNameLabel'))} *</label>
<input id="fb-name" name="name" minlength="2" maxlength="40" required autocomplete="off">
<label class="fb-label" for="fb-text">${esc(t('fbTextLabel'))} *</label>
<textarea id="fb-text" name="text" maxlength="1000" required></textarea>
<label class="fb-check"><input type="checkbox" name="wantsReply"> ${esc(t('fbWantsReply'))}</label>
<div class="row"><button type="button" id="fb-close">${esc(t('close'))}</button><button type="submit">${esc(t('send'))}</button></div>
<div class="fb-msg" id="fb-msg"></div></form></div>
${opts.hudson ? renderHudson(model, opts) : ''}
<script>(()=>{const tab=document.getElementById('fb-tab'),p=document.getElementById('fb-panel'),f=document.getElementById('fb-form'),m=document.getElementById('fb-msg');
tab.onclick=()=>{p.hidden=!p.hidden;};document.getElementById('fb-close').onclick=()=>{p.hidden=true;};
f.onsubmit=async(e)=>{e.preventDefault();m.textContent=${JSON.stringify(t('sending'))};try{const r=await fetch('/api/feedback',{method:'POST',headers:{'content-type':'application/json'},
body:JSON.stringify({text:f.text.value,name:f.name.value,wantsReply:f.wantsReply.checked,view:${JSON.stringify(model.view.id)},lang:document.documentElement.lang})});const j=await r.json();m.textContent=j.message;if(r.ok){f.reset();setTimeout(()=>{p.hidden=true;m.textContent='';},2500);}}
catch(_){m.textContent=${JSON.stringify(t('sendFailed'))};}};})();</script>`;
}

export function renderPage(model, viewQuery, opts = {}) {
  return withLang(model.lang, () => renderPageInner(model, viewQuery, opts));
}

export function pageHead(title, lang, extra = '') {
  return `<!doctype html><html lang="${esc(lang || 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} · Host cockpit</title>${ICON_LINKS}${FONT_LINK}<style>${CSS}${FLOATER_CSS}${FEST_CSS}${CONFETTI_CSS}</style>${extra}</head>
`;
}

// First page load (Rik, 2026-12-16): the server waits ~5-12 s on Quinbook (today, then tomorrow). The head and a
// staged loading screen go out at once; the real page follows in the same response and removes it. If the model
// fails, the page still renders (loadModel never throws on a feed error: it shows the error with Quinbook links).
export function bootScreen(lang) {
  return withLang(lang, () => `<body><div id="boot" class="boot"><img src="/brand/sherlocked-os-logo.png" alt="Sherlocked OS">${loaderHtml('ldBookings')}</div>
<script>(()=>{const w=document.querySelector('#boot [data-ld]');if(!w)return;const tx=w.querySelector('.ld-t'),s=${JSON.stringify([t('ldSlow'), t('ldAlmost')])};
setTimeout(()=>{if(w.isConnected)tx.textContent=s[0];},${LD_STAGES[0]});setTimeout(()=>{if(w.isConnected)tx.textContent=s[1];},${LD_STAGES[1]});})();</script>
`);
}

export function streamPage(head, boot, pageP) {
  const enc = new TextEncoder();
  return new ReadableStream({
    async start(c) {
      c.enqueue(enc.encode(head + boot));
      let page;
      try { page = await pageP; } catch (e) {
        console.log(JSON.stringify({ page: 'render_failed', error: String(e?.message || e).slice(0, 200) }));
        page = `<body><main class="boot"><p>${esc(t('qbError'))} <a href="${esc(dayLink(new Date().toISOString().slice(0, 10)))}" target="_blank" rel="noopener">${esc(t('today'))}</a></p><p><a href="/refresh">${esc(t('refresh'))}</a></p></main></body></html>`;
      }
      const i = page.indexOf('<body>');
      c.enqueue(enc.encode(`<script>document.getElementById('boot')?.remove()</script>${i >= 0 ? page.slice(i + 6) : page}`));
      c.close();
    },
  });
}

function renderPageInner(model, viewQuery, opts) {
  return `${pageHead(model.view.title, model.lang)}<body>${renderHeader(model)}
${model.missed !== undefined || opts.demoRinging ? `<div id="live-call" class="live-call" role="status" aria-live="assertive" hidden></div>` : ''}<div id="notices">${renderNoticesInner(model.notices)}</div>
<div id="stale" class="stale-banner" hidden><span class="st-data">${esc(t('staleBanner'))} <span class="st-time"></span>. ${esc(t('openQuinbook'))} <a href="${esc(dayLink(model.today))}" target="_blank" rel="noopener">${esc(t('today'))}</a></span><span class="st-auth" hidden>${esc(t('staleAuth'))} <a href="/refresh" data-refresh>${esc(t('refresh'))}</a></span></div>
<main id="main" data-ok="${model.errors.quinbook ? '0' : '1'}">${renderMainInner(model)}</main>
<footer class="page-foot"><a href="/refresh" data-refresh>${esc(t('refresh'))}</a> · ${esc(t('version'))} ${esc(versionLabel())}${festToggle(model.festive)}</footer>
${phoneDialog(model)}
${handoverParts(model)}
<dialog class="msg ntc-dlg" id="ntc-dlg"><form method="dialog"><h3 id="ntc-title"></h3><p class="ntc-body" id="ntc-body"></p>
<p class="ntc-link" id="ntc-link-wrap" hidden><a id="ntc-link" target="_blank" rel="noopener noreferrer"></a></p>
<div class="msg-actions ntc-actions"><button type="submit" id="ntc-close" autofocus>${esc(t('close'))}</button>${model.handover ? `<button type="button" id="ntc-delete" class="btn-quiet ho-del" hidden>${esc(t('hoCloseDelete'))}</button>` : ''}<button type="button" id="ntc-tr" class="btn-quiet" hidden></button></div></form></dialog>
<dialog class="msg ntc-dlg ct-dlg" id="ct-dlg"><form method="dialog"><h3>${esc(t('allContacts'))}</h3><div class="ct-body" id="ct-body"></div>
<div class="msg-actions ntc-actions"><button type="submit">${esc(t('close'))}</button></div></form></dialog>
<script src="/vendor/qrcode.js"></script><script src="/vendor/qrcode_UTF8.js"></script>
<script>${clientScript(viewQuery, model.view.id, { handover: model.handover ? { room: model.view.id, demo: !!opts.handoverDemo } : null, tkAnim: opts.tkAnim === 'b' ? 'b' : 'a', demoRinging: !!opts.demoRinging, demoVoicemail: !!opts.demoVoicemail, gameRooms: model.gameRooms })}</script>
${floaters(model, opts)}${festLayers(model.festive)}</body></html>`;
}
