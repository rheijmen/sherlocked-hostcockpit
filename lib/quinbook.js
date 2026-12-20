// Quinbook client. THE ONLY place that knows Quinbook's API, so the January move to Quinbook 27
// touches this file only. Read-only: one POST for the token, otherwise GET.
// Routes proven in spike tests 1 and 2 (Quinbook 26, api3.quinbook.com):
//   POST /v1/auth/token (client_credentials, token valid 30 min)
//   GET  /v2/order?datefield=serviceAt&datefrom=D&dateto=D  (cancelled orders excluded by default)
//   GET  /v2/order/{iOrder}  (internal note, per-item slot times, language, real totalPayed)
//   GET  /v2/order?datefield=serviceAt&datefrom=A&dateto=B  also over a range for the person card (bookingsForPhone).
//   GET  /v1/slots/calendar/{date}?iEvent={id}  (per room: booking / mask = free slot / block; spike test 1).
//        Used only for free slots: type "mask", no iOrder, bookCount 0; start/end local datetimes; id = slot id.
//        Key names confirmed from a key-only log on the preview (2026-12-09); that log is removed again.
// No booking data is stored: a 60 s in-memory dedupe per server instance only.
import { roomByEventId, ROOMS } from './rooms.js';
import { noteForRoom } from './room-note.js';
import { slotCaptains } from './slot-captains.js';
import { samePhone } from './phone.js';

const ROOM_NAMES = Object.values(ROOMS).map((r) => r.name);
const ROOM_EVENT_IDS = Object.values(ROOMS).map((r) => r.quinbookEventId);

export const QUINBOOK_WEB = 'https://quinbook.com/seller/bookings';

export function dayLink(isoDate) {
  const [y, m, d] = isoDate.split('-');
  return `${QUINBOOK_WEB}/${d}-${m}-${y}`;
}
export function orderLink(iOrder) { return `${QUINBOOK_WEB}/order/${encodeURIComponent(iOrder)}`; }
export function slotLink(isoDate, iEventSlot) { return `${dayLink(isoDate)}?slot=${encodeURIComponent(iEventSlot)}`; }

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', euro: '€', hellip: '…', ndash: '–', mdash: '—' };
// Notes arrive HTML-encoded on the order. Show them as plain text; never parse them.
export function decodeNote(s) {
  if (s == null) return null;
  const text = String(s)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m)
    .trim();
  return text || null;
}

// Quinbook stores phones as digits with a 00 prefix ("0031612345678"). Show "+31 6 12345678".
export function formatPhone(raw) {
  if (!raw) return null;
  let d = String(raw).replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = `+${d.slice(2)}`;
  else if (d.startsWith('0')) d = `+31${d.slice(1)}`;
  else if (!d.startsWith('+')) d = `+${d}`;
  const m = d.match(/^\+31(6)(\d{8})$/);
  if (m) return `+31 6 ${m[2]}`;
  return d;
}

function parseAttributes(a) {
  if (!a) return {};
  if (typeof a === 'object') return a;
  try { return JSON.parse(a); } catch { return {}; }
}

function gameEnd(room, start) {
  const mins = ROOMS[room]?.gameMinutes;
  if (!mins || !start) return null;
  const d = new Date(`${String(start).slice(0, 19)}Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCMinutes(d.getUTCMinutes() + mins);
  return d.toISOString().slice(0, 19);
}

// One order holds several rooms but one note; each room card shows only its own clause (lib/room-note.js).
// noteAll is the full note when something was left out, so the card can offer it behind "All notes".
function roomNote(note, room) {
  const r = ROOMS[room];
  const { text, filtered } = noteForRoom(note, r.name, ROOM_NAMES, { eventId: r.quinbookEventId, allEventIds: ROOM_EVENT_IDS });
  return { note: text, noteAll: filtered ? note : null };
}

// Turn one order (list row + detail) into booking rows, one per room per slot.
export function toRows(listRow, detail, isoDate) {
  const d = detail || {};
  const items = Array.isArray(d.items) && d.items.length ? d.items : (listRow.orderItems || []);
  const customer = d.customer || listRow.customer || {};
  const unpaid = Boolean(listRow.unpaid ?? d.unpaid);
  const toPay = unpaid && typeof d.total === 'number' && typeof d.totalPayed === 'number'
    ? Math.max(0, Math.round((d.total - d.totalPayed) * 100) / 100) : null;
  const note = decodeNote(d.internalInfo);
  const captains = slotCaptains(note);
  const byKey = new Map();
  for (const it of items) {
    const room = roomByEventId(it.iEvent);
    if (!room) continue; // shop/voucher items and rooms we do not show
    const start = it.slotStart || listRow.serviceAt || null;
    if (start && !String(start).startsWith(isoDate)) continue; // item on another day
    // One row per room per start time within an order: ticket lines without a slot id merge with the slotted line.
    const key = `${room}|${start}`;
    const attrs = parseAttributes(it.attributes);
    const row = byKey.get(key) || {
      id: `${listRow.iOrder}-${room}-${start}`, iOrder: listRow.iOrder,
      room, start, end: gameEnd(room, start) || it.slotEnd || null, // game length per room (Rik), not the Quinbook slot
      firstName: customer.firstName ? String(customer.firstName).trim() : null,
      lastName: (customer.lastName ?? customer.surname) ? String(customer.lastName ?? customer.surname).trim() : null,
      phone: formatPhone(customer.phone1),
      players: 0,
      language: attrs.language ? String(attrs.language).toLowerCase() : null,
      email: customerEmail(customer), // person card only; never rendered on cards
      ...roomNote(note, room), unpaid, toPay,
      orderUrl: orderLink(listRow.iOrder),
      slotUrl: it.iEventSlot ? slotLink(isoDate, it.iEventSlot) : null,
    };
    row.players += Number(it.quantity) || 0;
    // A captain line in the note for this slot's start time replaces the booker as contact (first name only on the card).
    const cap = start ? captains.get(String(start).slice(11, 16)) : null;
    if (cap && !row.contactFromNote) { row.firstName = cap.name.split(/\s+/)[0]; row.lastName = null; row.phone = formatPhone(cap.phone); row.contactFromNote = true; }
    if (!row.slotUrl && it.iEventSlot) row.slotUrl = slotLink(isoDate, it.iEventSlot);
    byKey.set(key, row);
  }
  return [...byKey.values()];
}

// Booker's email for the person card only (Rik, 2026-12-15, decision 21). Read live, never stored, shown nowhere else.
// Field: customer.emailAddress (Quinbook public Swagger, OrderV2CustomerDto, checked 2026-12-15).
export function customerEmail(c) {
  const e = c && (c.emailAddress ?? c.email);
  return e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e).trim()) ? String(e).trim() : null;
}

const localTime = (v) => (v ? String(v).replace(' ', 'T').slice(0, 19) : null);

// Free slots (type "mask") for one room and day from the slots calendar. Only time and link; no customer data.
export function toFreeSlots(json, room, isoDate) {
  const list = Array.isArray(json) ? json : json?.slots || json?.data?.slots || json?.data || [];
  return (Array.isArray(list) ? list : [])
    // Free = an empty slot template ("mask") with no order and nothing booked. iOrder/iCustomer are only null-checked.
    .filter((s) => String(s?.type || '').toLowerCase() === 'mask' && !s.iOrder && !Number(s.bookCount) && !s.deletedAt)
    .map((s) => {
      const start = localTime(s.start);
      const end = localTime(s.end);
      const slotId = s.iEventSlot || s.id || null;
      return { room, start, end, free: true, url: slotId ? slotLink(isoDate, slotId) : dayLink(isoDate) };
    })
    .filter((s) => s.start && s.start.startsWith(isoDate))
    .sort((a, b) => a.start.localeCompare(b.start));
}

// Two separate orders for the same room, start and phone are shown both (never hide a booking),
// each flagged so the host can check in Quinbook.
export function markDuplicates(rows) {
  const groups = new Map();
  for (const r of rows) {
    if (!r.phone) continue;
    const k = `${r.room}|${r.start}|${r.phone.replace(/\D/g, '')}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  for (const g of groups.values()) if (new Set(g.map((r) => r.iOrder)).size > 1) for (const r of g) r.possibleDuplicate = g.length;
  return rows;
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

function nextDay(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

export function createQuinbook({ env = process.env, fetchImpl = fetch, nowMs = () => Date.now() } = {}) {
  const base = String(env.QUINBOOK_BASE_URL || '').replace(/\/$/, '');
  const clientId = env.QUINBOOK_CLIENT_ID;
  const clientSecret = env.QUINBOOK_CLIENT_SECRET || env.QUINBOOK_API_SECRET;
  let token = null; // { value, exp }
  let tokenInflight = null;
  let rateLimited = false; // one token request at a time, shared by parallel callers
  const cache = new Map(); // isoDate -> { at, rows }

  async function getToken() {
    if (token && token.exp > nowMs() + 60_000) return token.value;
    if (!tokenInflight) tokenInflight = fetchToken().finally(() => { tokenInflight = null; });
    return tokenInflight;
  }

  async function fetchToken() {
    if (!base || !clientId || !clientSecret) throw new Error('Quinbook credentials not configured');
    const res = await fetchImpl(`${base}/v1/auth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Quinbook says why in errors[] (e.g. "Invalid Credentials / Inactive user"); log that, never the body.
      const why = await res.json().then((j) => (Array.isArray(j?.errors) ? j.errors.join('; ') : '')).catch(() => '');
      const msg = `Quinbook token HTTP ${res.status}${why ? `: ${why.slice(0, 120)}` : ''}`;
      console.error(JSON.stringify({ integration: 'quinbook', step: 'token', status: res.status, error: why.slice(0, 120) }));
      throw new Error(msg);
    }
    const j = await res.json();
    const value = j.access_token || j.token || j.data?.access_token;
    if (!value) throw new Error('Quinbook token missing in response');
    token = { value, exp: nowMs() + (Number(j.expires_in) || 1800) * 1000 };
    return value;
  }

  async function get(path, attempt = 0) {
    const tok = await getToken();
    const step = path.split('?')[0].replace(/\/\d{3,}/g, '/:id');
    const res = await fetchImpl(`${base}${path}`, { headers: { Authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(20_000) });
    // 401/403: the cached token may predate a rights change in Quinbook (tokens live ~30-60 min).
    // Drop it, log in once more and retry once. 429: back off and retry up to twice.
    if ((res.status === 401 || res.status === 403) && attempt === 0) {
      if (token && token.value === tok) token = null;
      return get(path, 1);
    }
    if (res.status === 429) rateLimited = true; // range lookups fall back to 11 calls at a time
    // 500/502/503 on a read-only list call: one retry after 500 ms (seen when many list calls ran at once).
    if ([500, 502, 503].includes(res.status) && attempt === 0 && path.startsWith('/v2/order?')) {
      console.error(JSON.stringify({ integration: 'quinbook', step, status: res.status, retry: true }));
      await new Promise((r) => setTimeout(r, 500));
      return get(path, 2);
    }
    if (res.status === 429 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
      return get(path, attempt + 1);
    }
    if (!res.ok) {
      console.error(JSON.stringify({ integration: 'quinbook', step, status: res.status }));
      throw new Error(`Quinbook GET ${step} HTTP ${res.status}`);
    }
    return res.json();
  }

  // Order list for a date range, 100 per page. When the first page reports a total, the other pages are
  // fetched in parallel (4 at a time); otherwise page by page until a short page.
  async function listOrders(isoDate, toDate = isoDate, maxPages = 10) {
    const page = (offset) => get(`/v2/order?datefield=serviceAt&datefrom=${isoDate}&dateto=${toDate}&sort=service_at&direction=asc&limit=100&offset=${offset}`);
    const rowsOf = (j) => (Array.isArray(j) ? j : j.items || j.data || []);
    const first = await page(0);
    const all = [...rowsOf(first)];
    if (all.length < 100) return all;
    const total = Number(first?.total ?? first?.meta?.total);
    if (Number.isFinite(total) && total > 100) {
      const offsets = [];
      for (let o = 100; o < Math.min(total, maxPages * 100); o += 100) offsets.push(o);
      const pages = await pool(offsets, 4, (o) => page(o));
      for (const j of pages) all.push(...rowsOf(j));
      return all;
    }
    for (let offset = 100; offset < maxPages * 100; offset += 100) {
      const rows = rowsOf(await page(offset));
      all.push(...rows);
      if (rows.length < 100) break;
    }
    return all;
  }

  // Booking rows for one Amsterdam date, all rooms, sorted by start time.
  async function bookingsForDate(isoDate, { maxAgeMs = 60_000 } = {}) {
    const hit = cache.get(isoDate);
    if (hit && nowMs() - hit.at < maxAgeMs) return { rows: hit.rows, fetchedAt: hit.at };
    const orders = (await listOrders(isoDate)).filter((o) => !o.cancelled
      && (o.orderItems || []).some((i) => roomByEventId(i.iEvent)));
    const details = await pool(orders, 5, (o) => get(`/v2/order/${encodeURIComponent(o.iOrder)}`));
    const rows = markDuplicates(orders.flatMap((o, k) => toRows(o, details[k], isoDate))
      .sort((a, b) => String(a.start).localeCompare(String(b.start))));
    const at = nowMs();
    cache.set(isoDate, { at, rows });
    for (const k of cache.keys()) if (k < isoDate && k !== isoDate) cache.delete(k);
    return { rows, fetchedAt: at };
  }

  // Free slots per room for one date. Never throws: free slots are a nice extra, bookings never wait on them.
  const slotCache = new Map();
  async function freeSlotsForDate(isoDate, roomIds, { maxAgeMs = 120_000 } = {}) {
    const key = `${isoDate}|${roomIds.join(',')}`; // per date and room set (the tomorrow panel asks one room)
    const hit = slotCache.get(key);
    if (hit && nowMs() - hit.at < maxAgeMs) return hit.slots;
    const per = await Promise.all(roomIds.map(async (room) => {
      try {
        const j = await get(`/v1/slots/calendar/${isoDate}?iEvent=${ROOMS[room].quinbookEventId}`);
        return toFreeSlots(j, room, isoDate);
      } catch { return []; }
    }));
    const slots = per.flat();
    slotCache.set(key, { at: nowMs(), slots });
    for (const k of slotCache.keys()) if (k < isoDate) slotCache.delete(k);
    return slots;
  }

  // Hotline names and person card (decision 17): room bookings from `from` to `to` (inclusive dates) from the
  // order list only (no detail calls), one row per room and start, with the customer's phone for matching.
  // Never in the page render or /api/view: only the person card and the lazy hotline names call it.
  // Cost: one list call per 100 orders in the window (about 100 orders a week at the Beurs).
  // Cached in memory for 10 minutes per server instance (never in KV), one fetch at a time per window.
  const rangeCache = new Map();
  const rangeInflight = new Map();
  async function bookingsInRange(from, to, opts = {}) {
    const key = `${from}|${to}`;
    const hit = rangeCache.get(key);
    if (hit && nowMs() - hit.at < (opts.maxAgeMs ?? 600_000)) return hit.rows;
    // Identical lookups in one instance share one in-flight fetch (the first caller's concurrency applies).
    if (!rangeInflight.has(key)) rangeInflight.set(key, fetchRange(from, to, key, opts.concurrency).finally(() => rangeInflight.delete(key)));
    return rangeInflight.get(key);
  }
  // One list call per day, 6 at a time (3 after any 429). 22 at once was faster (~12 s) but drew Quinbook 500s;
  // the hotline now runs this rarely (page memory + near-first), so the slower run is acceptable. Logs the slowest day.
  async function fetchRange(from, to, key, wanted = 6) {
    const t0 = nowMs();
    const days = [];
    for (let d = from; d <= to && days.length < 62; d = nextDay(d)) days.push(d);
    let slowest = 0;
    // Background names: 6 at a time; the person card (a host waiting) asks 11. 22 at once drew Quinbook 500s
    // (2026-12-16 logs). After any 429: 3 for everyone.
    const concurrency = rateLimited ? 3 : Math.max(1, Math.min(11, wanted));
    const perDay = await pool(days, concurrency, async (d) => { const s = nowMs(); const r = await listOrders(d, d); slowest = Math.max(slowest, nowMs() - s); return r; });
    const orders = perDay.flat();
    const rows = [];
    for (const o of orders) {
      if (o.cancelled || !o.customer?.phone1) continue;
      const seen = new Set();
      for (const it of o.orderItems || []) {
        const room = roomByEventId(it.iEvent);
        if (!room) continue;
        const start = localTime(it.slotStart || o.serviceAt);
        const k = `${room}|${start}`;
        if (seen.has(k)) continue;
        seen.add(k);
        // Full name of the booker only here (hotline and person card; Rik, 2026-12-11). Field name lastName assumed
        // from the Quinbook customer object (surname as fallback); not yet seen in a live list row.
        const last = o.customer.lastName ?? o.customer.surname ?? null;
        rows.push({ iOrder: o.iOrder, room, start, firstName: o.customer.firstName ? String(o.customer.firstName).trim() : null, lastName: last ? String(last).trim() : null, phone: o.customer.phone1, email: customerEmail(o.customer), orderUrl: orderLink(o.iOrder) });
      }
    }
    rows.sort((a, b) => String(a.start).localeCompare(String(b.start)));
    console.log(JSON.stringify({ integration: 'quinbook', step: 'range-lookup', days: days.length, orders: orders.length, rows: rows.length, ms: nowMs() - t0, slowestDayMs: slowest, concurrency }));
    rangeCache.clear();
    rangeCache.set(key, { at: nowMs(), rows });
    return rows;
  }

  // Person card: this number's bookings in the window (the phone itself is not returned).
  async function bookingsForPhone(number, from, to) {
    return (await bookingsInRange(from, to, { concurrency: 11 })).filter((r) => samePhone(r.phone, number)).map(({ phone, ...r }) => r);
  }

  // Cached rows for a date, or null: never calls Quinbook (used by /api/live).
  function cachedRows(isoDate, { maxAgeMs = 15 * 60_000 } = {}) {
    const hit = cache.get(isoDate);
    return hit && nowMs() - hit.at < maxAgeMs ? hit.rows : null;
  }

  return { bookingsForDate, freeSlotsForDate, bookingsInRange, bookingsForPhone, cachedRows };
}

let shared = null;
export function getQuinbook() { return (shared ||= createQuinbook()); }
