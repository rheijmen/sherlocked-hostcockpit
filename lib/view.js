// Pure view logic: from bookings, shifts, notices and settings to what each block shows.
// Every page knows all rooms: its own room(s) open as the main card, the others as small cards.
import { ROOMS, ROOM_IDS, RESET_ROOMS, isTurbo } from './rooms.js';
import { greetingKey } from './i18n.js';

// Opening message to a guest, per booking language. DRAFT texts: replace via Edge Config
// staticTexts.openingMessage { nl, en } (to be edited in OS later). Tokens: {naam}, {tijd}, {kamer}.
export const DEFAULT_OPENING = {
  nl: 'Hoi {naam}! Leuk dat je vandaag om {tijd} {kamer} komt spelen bij Sherlocked. Tot straks!',
  en: "Hi {naam}! Great that you're playing {kamer} at Sherlocked today at {tijd}. See you soon!",
};

// Elements 3 and 4: current game, next game, the rest compact.
export function splitGames(rows, now) {
  const upcoming = rows.filter((r) => (r.end || r.start) > now);
  const current = upcoming.find((r) => r.start <= now) || null;
  const rest = upcoming.filter((r) => r !== current);
  return { current, next: rest[0] || null, later: rest.slice(1) };
}

// Element 5: who hosts now and who is next, per room.
export function hostsFor(shifts, room, now) {
  const mine = shifts.filter((s) => s.room === room).sort((a, b) => a.start.localeCompare(b.start));
  return {
    now: mine.find((s) => s.start <= now && now < s.end) || null,
    next: mine.find((s) => s.start > now) || null,
  };
}

export function buildModel({ view, now, today, tomorrowDate, hour, bookings, tomorrow, shifts, notices, settings, errors = {}, bookingsFetchedAt = null, contacts = null, lang = 'en' }) {
  const st = settings?.staticTexts || {};
  const order = [...view.rooms, ...ROOM_IDS.filter((r) => !view.rooms.includes(r))];
  const hasContact = (id) => Boolean(id && contacts && contacts.has(id));
  const rooms = order.map((id) => {
    const todays = (bookings || []).filter((r) => r.room === id);
    const games = splitGames(todays, now);
    const hosts = shifts ? hostsFor(shifts, id, now) : null;
    if (hosts) for (const k of ['now', 'next']) if (hosts[k]) hosts[k] = { ...hosts[k], canMessage: hasContact(hosts[k].employeeId) };
    const turbo = isTurbo(id, today, settings?.settings?.venue);
    // Resetter on Turbo days: the L1nda "Reset Shifts" layer, now or next today.
    const resetToday = (shifts || []).filter((s) => s.room === 'reset' && s.date === today && s.end > now);
    const resetter = turbo && RESET_ROOMS.includes(id) ? (resetToday.find((s) => s.start <= now) || resetToday[0] || null) : null;
    return {
      id, name: ROOMS[id].name, short: ROOMS[id].short, accent: ROOMS[id].accent, turbo,
      resetter: resetter ? { ...resetter, canMessage: hasContact(resetter.employeeId) } : null,
      home: view.rooms.includes(id),
      ...games,
      countToday: todays.length,
      doneToday: todays.length > 0 && !games.current && !games.next,
      tomorrow: (tomorrow || []).filter((r) => r.room === id).slice(0, 2),
      hosts,
      captain: st.captains?.[id] || null,
    };
  });
  const homeHosts = rooms.filter((r) => r.home).map((r) => r.hosts?.now?.firstName).filter(Boolean);
  const resets = (shifts || []).filter((s) => s.room === 'reset' && s.date === today && s.end > now);
  return {
    view, now, today, tomorrowDate, lang,
    greeting: { key: greetingKey(hour), names: [...new Set(homeHosts)] },
    rooms,
    resets,
    onCall: st.onCall || null,
    templates: { ...DEFAULT_OPENING, ...(st.openingMessage || {}) },
    notices: notices || [],
    errors,
    bookingsFetchedAt,
  };
}
