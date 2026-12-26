// Gathers everything one room or desk page needs. Each source fails on its own:
// a Quinbook outage still shows the roster and notices, and the reverse.
import { getQuinbook } from './quinbook.js';
import { getL1nda } from './l1nda.js';
import { noticesForRooms } from './notices.js';
import { readSettings } from './settings.js';
import { handoverEnabled, withHandoverNotice } from './handover.js';
import { reviewsEnabled, withReviewNotice } from './reviews.js';
import { recordStatus, sanitizeError } from './status.js';
import { amsterdamParts, localNow, addDays } from './time.js';
import { festiveFor } from './festive.js';
import { buildModel, withGameLength } from './view.js';
import { readGameMessages } from './game-messages.js';
import { ROOM_IDS, ROOMS } from './rooms.js';
import { pickLang } from './i18n.js';
import { listMissed, deskNumbers } from './missed-calls.js';
import { personWindow, nearBookings } from './person.js';
import { bookingsForCaller } from './phone.js';

// One log line per source call: outcome, time and a count. Never names, phones or notes.
async function attempt(id, fn) {
  const t0 = Date.now();
  try {
    const v = await fn();
    recordStatus(id, true);
    const n = Array.isArray(v) ? v.length : Array.isArray(v?.rows) ? v.rows.length : null;
    console.log(JSON.stringify({ integration: id, ok: true, ms: Date.now() - t0, count: n }));
    return { ok: true, value: v };
  } catch (e) {
    recordStatus(id, false, e.message);
    console.log(JSON.stringify({ integration: id, ok: false, ms: Date.now() - t0, error: sanitizeError(e.message) }));
    return { ok: false, error: e.message };
  }
}

export async function loadModel(view, { date = new Date(), deps = {}, lang = null } = {}) {
  const qb = deps.quinbook || getQuinbook();
  const l1 = deps.l1nda || getL1nda();
  const p = amsterdamParts(date);
  const now = localNow(date);
  const today = p.date;
  const tomorrowDate = addDays(today, 1);

  const tLoad = Date.now();
  const quinbook = attempt('quinbook', () => qb.bookingsForDate(today));
  // Missed calls only when the desk numbers are configured (feature off otherwise).
  const missedP = deskNumbers().length ? (deps.missed || listMissed)().catch(() => null) : Promise.resolve(undefined);
  const [bToday, bTomorrow, shifts, notices, settings, free, missed, game] = await Promise.all([
    quinbook,
    // Tomorrow alongside today (2026-12-16): same read-only calls, now concurrent; the token request is shared and
    // 401/429 retries stay in the Quinbook client. Saves the second Quinbook wait (~4-6 s) on a cold page.
    qb.bookingsForDate(tomorrowDate).catch(() => null),
    // From yesterday: L1nda lists a shift under its start date, so a 17:30-02:00 shift is yesterday's after midnight.
    attempt('l1nda', () => l1.shiftsFor(ROOM_IDS, addDays(today, -1), tomorrowDate)),
    (deps.notices || noticesForRooms)(view.rooms).catch(() => []),
    (deps.settings || readSettings)(),
    quinbook.then((r) => (r.ok && qb.freeSlotsForDate ? qb.freeSlotsForDate(today, ROOM_IDS) : [])).catch(() => []),
    missedP,
    (deps.gameMessages || readGameMessages)().catch(() => null),
  ]);


  const model = buildModel({
    view, now, today, tomorrowDate, hour: p.hour,
    bookings: bToday.ok ? bToday.value.rows : [],
    bookingsFetchedAt: bToday.ok ? bToday.value.fetchedAt : null,
    tomorrow: bTomorrow ? bTomorrow.rows : [],
    shifts: shifts.ok ? shifts.value : null,
    notices, settings, free, missed, hotline: deskNumbers()[0] || null,
    errors: { quinbook: !bToday.ok, quinbookTomorrow: !bTomorrow, l1nda: !shifts.ok },
    lang: pickLang(lang, settings?.staticTexts?.language, process.env.COCKPIT_LANG),
  });
  // One line per page/refresh model: total wait on the feeds, to compare render times (no customer data).
  if (shifts.ok && shifts.value?.fresh) logRoster(shifts.value, model, today);
  console.log(JSON.stringify({ step: 'load-model', view: view.id, ms: Date.now() - tLoad, quinbookOk: bToday.ok, tomorrowOk: !!bTomorrow }));
  if (game?.gameMessages?.rooms) model.gameRooms = game.gameMessages.rooms;
  // ?demo=nohost (previews only): the main room shows one uncovered game today and two tomorrow. Times only.
  if (deps.nohostDemo) {
    const r = model.rooms.find((x) => x.home && x.uncovered) || model.rooms.find((x) => x.uncovered) || model.rooms.find((x) => ROOMS[x.id]?.location === 'beurs');
    if (r) r.uncovered = { today: [`${today}T${String(Math.min(p.hour + 2, 23)).padStart(2, '0')}:00:00`], tomorrow: [`${tomorrowDate}T10:00:00`, `${tomorrowDate}T13:30:00`] };
  }
  // Holiday line and animation (Christmas, New Year's Eve, New Year); ?demo=snow|nye|newyear on previews.
  model.festive = festiveFor(date, deps.festDemo || null);
  const hoDemo = deps.handoverDemo ? 'handover' : null;
  model.handover = handoverEnabled(process.env, hoDemo) && view.kind === 'room';
  if (model.handover) model.notices = await withHandoverNotice(model.notices, view, { demo: hoDemo, lang: model.lang });
  // Review highlights: the page only gets an empty card; its content loads afterwards (/api/view?part=reviews), so
  // Google never delays the bookings. The notices line comes from the stored copy.
  const rvDemo = deps.reviewsDemo ? 'reviews' : null;
  model.reviews = reviewsEnabled(process.env, rvDemo);
  if (model.reviews) model.notices = await withReviewNotice(model.notices, { demo: rvDemo, lang: model.lang, now: date, ...(deps.reviews ? { source: deps.reviews } : {}) });
  return model;
}

// Lazy hotline names (GET /api/view?part=hotline): the hotline card again, now with names from this week's and the
// coming two weeks' bookings. Runs after the page is on screen, so a slow Quinbook list never delays the page.
export async function loadHotline(view, { date = new Date(), deps = {}, lang = null, scope = 'wide' } = {}) {
  if (!deskNumbers().length) return null;
  const qb = deps.quinbook || getQuinbook();
  const p = amsterdamParts(date);
  const today = p.date;
  const missed = await (deps.missed || listMissed)().catch(() => null);
  const settings = await (deps.settings || readSettings)();
  const t0 = Date.now();
  const hasNumbers = Array.isArray(missed) && missed.some((m) => m.number);
  // Near first (today/tomorrow day lists, cached): when it matches every number, the wide 22-day lookup is skipped.
  // A failed wide lookup returns null, so the browser keeps the names it already shows (2026-12-16).
  const numbers = hasNumbers ? [...new Set(missed.filter((m) => m.number).map((m) => m.number))] : [];
  const allMatched = (rows) => !!rows && numbers.every((n) => bookingsForCaller(rows, n).length > 0);
  let known = null, complete = false, skipped = false;
  if (hasNumbers) {
    const near = await nearBookings(qb, date).catch(() => null);
    complete = allMatched(near);
    if (scope === 'near' || complete) { known = near; skipped = scope !== 'near'; }
    else if (qb.bookingsInRange) {
      known = await qb.bookingsInRange(...personWindow(today)).catch(() => undefined);
      if (known === undefined) {
        console.log(JSON.stringify({ integration: 'hotline', step: `names-${scope}`, ms: Date.now() - t0, failed: true }));
        return null;
      }
      complete = true;
    }
    console.log(JSON.stringify({ integration: 'hotline', step: `names-${scope}`, ms: Date.now() - t0, ...(skipped ? { skipped: 'near matched all' } : {}) }));
  }
  const bookings = await qb.bookingsForDate(today).then((r) => r.rows).catch(() => []);
  const model = buildModel({ view, now: localNow(date), today, tomorrowDate: addDays(today, 1), hour: p.hour, bookings, tomorrow: [], shifts: null, notices: [], settings, missed, known,
    hotline: deskNumbers()[0] || null, lang: pickLang(lang, settings?.staticTexts?.language, process.env.COCKPIT_LANG) });
  model.hotlineComplete = complete;
  return model;
}

// Tomorrow panel (2026-12-20): one room's bookings (cached day list) and free slots for tomorrow, rendered without
// phone numbers. Called only when a host opens the panel.
export async function tomorrowPanel(view, room, { date = new Date(), deps = {}, lang = null } = {}) {
  if (!ROOM_IDS.includes(room)) return null;
  const qb = deps.quinbook || getQuinbook();
  const tomorrowDate = addDays(amsterdamParts(date).date, 1);
  const settings = await (deps.settings || readSettings)().catch(() => null);
  const [b, free] = await Promise.all([
    qb.bookingsForDate(tomorrowDate),
    qb.freeSlotsForDate ? qb.freeSlotsForDate(tomorrowDate, [room]).catch(() => []) : [],
  ]);
  const rows = withGameLength((b.rows || []).filter((r) => r.room === room), settings);
  const { tomorrowList } = await import('./render.js');
  const { withLang } = await import('./i18n.js');
  return withLang(pickLang(lang, settings?.staticTexts?.language, process.env.COCKPIT_LANG), () => tomorrowList(rows, free));
}

// Roster diagnostics on a FRESH L1nda fetch only (no names): shifts per room for today, and Beurs rooms without a
// current host while the roster call was fine (to spot shifts missing from L1nda's feed).
export function logRoster(shifts, model, today) {
  const count = {};
  for (const id of [...ROOM_IDS, 'reset']) count[id.replace('-', '')] = shifts.filter((s) => s.room === id && s.date === today).length;
  console.log(JSON.stringify({ integration: 'l1nda', step: 'fresh', today: count }));
  for (const r of model.rooms || []) {
    if (ROOMS[r.id]?.location === 'beurs' && !r.hosts?.now) console.log(JSON.stringify({ integration: 'l1nda', step: 'no-host', room: r.id }));
    for (const day of ['today', 'tomorrow']) {
      const n = r.uncovered?.[day]?.length || 0;
      if (n) console.log(JSON.stringify({ integration: 'l1nda', step: 'uncovered', room: r.id, day, slots: n }));
    }
  }
}
