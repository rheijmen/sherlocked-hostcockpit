// Person card data (decision 17). Every phone number on the page opens it (Rik, 2026-12-12), but the wide
// Quinbook lookup (7 days back to PERSON_DAYS_AHEAD ahead) runs only for numbers that called the hotline in the
// last 48 hours, so the card cannot be used to look up an arbitrary number's history. Other numbers get the near
// window only (2 h ago to 24 h ahead: bookings the page already shows). Bookings are read live, never stored.
import { getQuinbook } from './quinbook.js';
import { historyFor } from './missed-calls.js';
import { normalisePhone, samePhone } from './phone.js';
import { amsterdamParts, localNow, addDays } from './time.js';
import { ROOMS } from './rooms.js';

export const PERSON_DAYS_BACK = 7;
export const PERSON_DAYS_AHEAD = 14; // was 60: the full list took ~30 s (Rik's test, 2026-12-11)
export const personWindow = (today) => [addDays(today, -PERSON_DAYS_BACK), addDays(today, PERSON_DAYS_AHEAD)];

// Near window (Rik, 2026-12-11: most callers play now or today): from 2 hours ago to 24 hours ahead, from the
// day lists the page already loads (today and tomorrow, 60 s dedupe), so it costs no extra Quinbook call in the
// common case. The wide window (7 back, 14 ahead) runs after it and fills in other dates.
export async function nearBookings(quinbook, date = new Date()) {
  const today = amsterdamParts(date).date;
  const from = localNow(new Date(date.getTime() - 2 * 3600e3));
  const to = localNow(new Date(date.getTime() + 24 * 3600e3));
  const days = await Promise.all([today, addDays(today, 1)].map((d) => quinbook.bookingsForDate(d).then((r) => r.rows).catch(() => [])));
  return days.flat().filter((r) => r.start && String(r.start) >= from && String(r.start) <= to);
}

export async function loadPerson(rawNumber, { date = new Date(), quinbook = getQuinbook(), history = historyFor, scope = 'wide' } = {}) {
  const number = normalisePhone(rawNumber);
  if (!number) return null;
  const now = localNow(date);
  const today = amsterdamParts(date).date;
  const hist = await history(number);
  const caller = hist.length > 0;
  if (!caller) scope = 'near'; // not a hotline caller: only what the page already shows
  let bookings = [], qbError = false;
  try {
    const t0 = Date.now();
    const rows = scope === 'near'
      ? (await nearBookings(quinbook, date)).filter((r) => r.phone && samePhone(r.phone, number))
      : await quinbook.bookingsForPhone(number, ...personWindow(today));
    console.log(JSON.stringify({ integration: 'hotline', step: `person-${scope}`, ms: Date.now() - t0, matches: rows.length }));
    const all = rows.map((b) => ({ email: b.email || null, firstName: [b.firstName, b.lastName].filter(Boolean).join(' ') || null, room: b.room, roomShort: ROOMS[b.room]?.short || b.room, start: b.start, orderUrl: b.orderUrl, past: String(b.start) < now }));
    // Upcoming first (soonest on top), then the past week (most recent first).
    bookings = [...all.filter((b) => !b.past), ...all.filter((b) => b.past).reverse()];
  } catch { qbError = true; }
  const items = hist.map((h) => {
    const at = localNow(new Date(h.at));
    return { at, today: at.slice(0, 10) === today, status: h.kind === 'voicemail' ? 'voicemail' : h.status, calledBack: Boolean(h.calledBack), transcript: h.kind === 'voicemail' ? h.transcript : null };
  });
  const firstName = bookings.find((b) => !b.past)?.firstName || bookings.at(-1)?.firstName || null;
  // Email of the nearest booking that has one (upcoming first), for the person card only.
  const email = bookings.find((b) => b.email)?.email || null;
  for (const b of bookings) delete b.email;
  return { number, firstName, email, bookings, qbError, history: items, caller, searching: caller && scope === 'near' };
}
