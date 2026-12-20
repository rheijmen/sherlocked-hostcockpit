// Pure view logic: from bookings, shifts, notices and settings to what each block shows.
// Every page knows all rooms: its own room(s) open as the main card, the others as small cards.
import { ROOMS, ROOM_IDS, RESET_ROOMS, isTurbo, gameMinutesFor } from './rooms.js';
import { contactsFor, validTrelloUrl } from './contacts.js';
import { greetingKey } from './i18n.js';
import { bookingsForCaller, formatNlNational } from './phone.js';
import { localNow } from './time.js';

// Opening message to a guest, per booking language. DRAFT texts: replace via Edge Config
// staticTexts.openingMessage { nl, en } (to be edited in OS later). Tokens: {naam}, {tijd}, {kamer}.
export const DEFAULT_OPENING = {
  nl: 'Hoi {naam}! Leuk dat je vandaag om {tijd} {kamer} komt spelen bij Sherlocked. Tot straks!',
  en: "Hi {naam}! Great that you're playing {kamer} at Sherlocked today at {tijd}. See you soon!",
};

// Elements 3 and 4: current game, next game, the rest compact.
// A game is "now" from its start until start + the room's game length (rows carry that as `end`),
// even when the Quinbook slot has already ended. If two overlap, the one that started last is current.
export function splitGames(rows, now) {
  const sorted = [...rows].sort((a, b) => String(a.start).localeCompare(String(b.start)));
  const upcoming = sorted.filter((r) => (r.end || r.start) > now);
  const running = upcoming.filter((r) => r.start <= now);
  const current = running[running.length - 1] || null;
  const rest = upcoming.filter((r) => r !== current && r.start > now);
  const done = sorted.filter((r) => r.end && r.end <= now);
  return { current, next: rest[0] || null, later: rest.slice(1), previous: done[done.length - 1] || null };
}

export const RESET_MAX_GAP_MIN = 120; // a longer gap is a quiet spell, not a reset
const mins = (a, b) => Math.round((Date.parse(`${b}Z`) - Date.parse(`${a}Z`)) / 60000);

// The one reset worth showing: after the current game until the next one, or (once the current game is
// over) the countdown from the previous game's end to the next start. Times are local ISO strings.
// Its length is never a constant: it is next start minus (previous start + that room's game length).
// Turbo (Rik, 2026-12-10): on a Turbo day the slots are 1.5 h apart, so the reset is just shorter (Vault 10 min,
// Architect 30 min). Same row as a normal reset with the real times, labelled "Turbo reset" when a resetter is rostered.
export function resetFor({ current, next, previous }, now, { resetterAt = () => null, turboDay = false } = {}) {
  if (!next) return null;
  const prev = current || (previous && previous.end <= now ? previous : null);
  if (!prev) return null;
  const from = prev.end;
  const gap = mins(from, next.start);
  if (gap > RESET_MAX_GAP_MIN) return null;
  const resetter = resetterAt(current ? from : now) || resetterAt(next.start);
  return { turbo: Boolean(turboDay && resetter && gap > 0), from, start: from, end: next.start, minutes: gap, active: !current, after: Boolean(current), resetter: resetter ? resetter.firstName : null };
}

// Element 5: who hosts now and who is next, per room.
export function hostsFor(shifts, room, now) {
  const mine = shifts.filter((s) => s.room === room).sort((a, b) => a.start.localeCompare(b.start));
  // Shifts overlap at the change-over (e.g. 17:30-18:00, Rik 2026-12-16): every shift that holds "now" is current,
  // in start order. "now" is the newest-started one: the host who stays, used by everything that needs one host
  // (handover sender, Mrs. Hudson bubble, mobile deck). "next" is the first shift that has not started yet.
  const current = mine.filter((s) => s.start <= now && now < s.end);
  return {
    now: current[current.length - 1] || null,
    current,
    next: mine.find((s) => s.start > now) || null,
  };
}

const plusMin = (iso, m) => { const d = new Date(`${String(iso).slice(0, 19)}Z`); d.setUTCMinutes(d.getUTCMinutes() + m); return d.toISOString().slice(0, 19); };
// Each row's end = start + the room's official game length (setting, else default); the length travels with it.
export function withGameLength(rows, settingsDoc) {
  return (rows || []).map((r) => {
    const m = gameMinutesFor(r.room, settingsDoc);
    return m && r.start ? { ...r, end: plusMin(r.start, m), gameMinutes: m } : r;
  });
}

// Uncovered games (decision 42, Rik 2026-12-20, "Bouw de waarschuwing"): a booking whose start no shift of THAT
// room holds (start <= booking.start < end). L1nda drops a shift that clashes with the person's holiday from the
// feed, so we cannot see the hidden shift; we can only notice the hole. Reset-layer shifts are not hosts.
// Returns the start times (ISO local strings), in order. `from`: only bookings that end after it (today: now).
export function uncoveredStarts(bookings, shifts, room, { from = null } = {}) {
  const own = (shifts || []).filter((s) => s.room === room);
  return (bookings || [])
    .filter((b) => b.room === room && b.start && (!from || String(b.end || b.start) > from))
    .filter((b) => !own.some((s) => s.start <= b.start && b.start < s.end))
    .map((b) => b.start).sort();
}

export function buildModel({ view, now, today, tomorrowDate, hour, bookings, tomorrow, shifts, notices, settings, errors = {}, bookingsFetchedAt = null, lang = 'en', free = [], missed = undefined, hotline = null, known = null }) {
  const st = settings?.staticTexts || {};
  bookings = withGameLength(bookings, settings);
  tomorrow = withGameLength(tomorrow, settings);
  const order = [...view.rooms, ...ROOM_IDS.filter((r) => !view.rooms.includes(r))];
  const rooms = order.map((id) => {
    const todays = (bookings || []).filter((r) => r.room === id);
    const games = splitGames(todays, now);
    const hosts = shifts ? hostsFor(shifts, id, now) : null;
    const turbo = isTurbo(id, today, settings?.settings?.venue);
    // Separate resetter (Vault, Architect): the L1nda "Reset Shifts" layer, now or next today. Shown whenever
    // one is rostered; on Turbo days that is the normal case.
    const resetToday = RESET_ROOMS.includes(id) ? (shifts || []).filter((s) => s.room === 'reset' && (s.date === today || s.start <= now) && s.end > now) : [];
    const resetter = resetToday.find((s) => s.start <= now) || resetToday[0] || null;
    const resetterAt = (t) => resetToday.find((s) => s.start <= t && t < s.end) || null;
    return {
      id, name: ROOMS[id].name, short: ROOMS[id].short, accent: ROOMS[id].accent, turbo,
      resetter: resetter || null,
      home: view.rooms.includes(id),
      ...games,
      reset: resetFor(games, now, { resetterAt, turboDay: turbo }),
      // Free Quinbook slots still to come (or running) today, minus any time a booking already holds.
      free: (free || []).filter((f) => f.room === id && (f.end || f.start) > now && !todays.some((b) => b.start === f.start)),
      countToday: todays.length,
      doneToday: todays.length > 0 && !games.current && !games.next,
      // Decision 42: Beurs rooms only, and only when both the roster and that day's bookings were read.
      uncovered: ROOMS[id].location === 'beurs' && shifts && !errors.l1nda ? {
        today: errors.quinbook ? [] : uncoveredStarts(todays, shifts, id, { from: now }),
        tomorrow: errors.quinbookTomorrow ? [] : uncoveredStarts(tomorrow, shifts, id),
      } : null,
      tomorrow: (tomorrow || []).filter((r) => r.room === id), // all of tomorrow's bookings (2026-12-20 morgen-vlak)
      hosts,
      captain: st.captains?.[id] || null,
      // Handover note (2026-12-16): tomorrow's first host for this room, and when today's last shift ends.
      tomorrowHost: (shifts || []).filter((s) => s.room === id && s.date === tomorrowDate).sort((a, b) => a.start.localeCompare(b.start))[0] || null,
      lastShiftEnd: (shifts || []).filter((s) => s.room === id && s.date === today).map((s) => s.end).sort().pop() || null,
    };
  });
  const homeHosts = rooms.filter((r) => r.home).flatMap((r) => (r.hosts?.current || []).map((s) => s.firstName)).filter(Boolean);
  const resets = (shifts || []).filter((s) => s.room === 'reset' && (s.date === today || s.start <= now) && s.end > now);
  return {
    view, now, today, tomorrowDate, lang,
    greeting: { key: greetingKey(hour), names: [...new Set(homeHosts)] },
    rooms,
    resets,
    onCall: st.onCall || null,
    contacts: contactsFor(st.contacts, view.rooms),
    contactsUrl: validTrelloUrl(st.contactsUrl) ? st.contactsUrl : null,
    templates: { ...DEFAULT_OPENING, ...(st.openingMessage || {}) },
    notices: notices || [],
    errors,
    bookingsFetchedAt,
    missed: missedCalls(missed, bookings, today, known),
    hotline: hotline ? formatNlNational(hotline) : null,
  };
}

const fullName = (r) => (r ? [r.firstName, r.lastName].filter(Boolean).join(' ') || null : null);
const firstLine = (s) => { const l = String(s || '').split('\n').map((x) => x.trim()).find(Boolean) || ''; return l.length > 90 ? `${l.slice(0, 89)}…` : l; };

// Hotline rows for the card (element 14, decision 17): undefined = feature off, null = store unreachable.
// Withheld numbers without a voicemail are left out (nothing to act on). A number found in this week's or
// upcoming bookings (`known`, live Quinbook list) shows the first name and that booking's date and rooms;
// without `known` it falls back to today's bookings. Several rooms on that date go on one line.
export function missedCalls(list, bookings, today, known = null) {
  if (list === undefined || list === null) return list;
  return list.filter((m) => m.number || m.kind === 'voicemail').map((m) => {
    const at = localNow(new Date(m.at));
    const seen = new Set();
    const rows = bookingsForCaller([...(bookings || []), ...(known || [])], m.number)
      .filter((r) => { const k = `${r.room}|${r.start}`; if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((x, y) => String(x.start).localeCompare(String(y.start)));
    // The relevant date: the first upcoming booking day, else the most recent past one.
    const days = [...new Set(rows.map((r) => String(r.start).slice(0, 10)))].sort();
    const day = days.find((d) => d >= today) || days.at(-1) || null;
    const onDay = rows.filter((r) => String(r.start).startsWith(day || '-'));
    return {
      kind: m.kind || 'call', id: m.id || m.callId, at, today: at.slice(0, 10) === today, number: m.number, reason: m.reason || null,
      status: m.kind === 'voicemail' ? 'voicemail' : (m.status || 'missed'), calledBack: Boolean(m.calledBack),
      preview: m.kind === 'voicemail' ? firstLine(m.transcript) : null,
      transcript: m.kind === 'voicemail' ? m.transcript || null : null,
      firstName: fullName(onDay[0] || rows[0]),
      booking: day ? { date: day, isToday: day === today, past: day < today, slots: onDay.map((r) => ({ room: r.room, roomShort: ROOMS[r.room]?.short || r.room, start: r.start })) } : null,
      matches: onDay.map((r) => ({ firstName: r.firstName, room: r.room, roomShort: ROOMS[r.room]?.short || r.room, start: r.start, language: r.language || null, phone: r.phone })),
    };
  });
}
