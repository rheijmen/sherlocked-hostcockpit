// Pure view logic: from bookings, shifts, notices and settings to what each block shows.
import { ROOMS } from './rooms.js';
import { greetingFor } from './time.js';

// Elements 3 and 4: current game, next game, the rest compact; tomorrow's first games below.
export function splitGames(rows, now) {
  const upcoming = rows.filter((r) => (r.end || r.start) > now);
  const current = upcoming.find((r) => r.start <= now) || null;
  const rest = upcoming.filter((r) => r !== current);
  const next = rest[0] || null;
  return { current, next, later: rest.slice(1) };
}

// Element 5: who hosts now and who is next, per room.
export function hostsFor(shifts, room, now) {
  const mine = shifts.filter((s) => s.room === room).sort((a, b) => a.start.localeCompare(b.start));
  const nowShift = mine.find((s) => s.start <= now && now < s.end) || null;
  const nextShift = mine.find((s) => s.start > now) || null;
  return { now: nowShift, next: nextShift };
}

export function buildModel({ view, now, today, tomorrowDate, hour, bookings, tomorrow, shifts, notices, settings, errors = {}, bookingsFetchedAt = null }) {
  const st = settings?.staticTexts || {};
  const rooms = view.rooms.map((id) => {
    const todays = (bookings || []).filter((r) => r.room === id);
    const games = splitGames(todays, now);
    return {
      id, name: ROOMS[id].name, short: ROOMS[id].short, accent: ROOMS[id].accent,
      ...games,
      doneToday: todays.length > 0 && !games.current && !games.next,
      tomorrow: (tomorrow || []).filter((r) => r.room === id).slice(0, 2),
      hosts: shifts ? hostsFor(shifts, id, now) : null,
      captain: st.captains?.[id] || null,
    };
  });
  const hostNames = [...new Set(rooms.map((r) => r.hosts?.now?.firstName).filter(Boolean))];
  const resets = (shifts || []).filter((s) => s.room === 'reset' && s.date === today && s.end > now);
  return {
    view, now, today, tomorrowDate,
    greeting: { text: greetingFor(hour), names: hostNames },
    rooms,
    resets,
    onCall: st.onCall || null,
    notices: notices || [],
    errors,
    bookingsFetchedAt,
  };
}
