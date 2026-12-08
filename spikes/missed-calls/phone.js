// Throwaway spike code. Phone normalisation and matching for missed calls.
// No real numbers in this file or its tests.

// Normalise a phone number to E.164 ("+31612345678") where possible.
// Returns null if there are too few digits to be a phone number.
function normalise(raw, defaultCountry = '31') {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  // "+31 (0)6 ..." -> drop the "(0)" trunk prefix
  s = s.replace(/\(0\)/g, '');
  const hadPlus = s.startsWith('+');
  let d = s.replace(/\D/g, '');
  if (d.length < 8) return null;
  if (hadPlus) return '+' + d;
  if (d.startsWith('00')) return '+' + d.slice(2);          // 0031..., 0049...
  if (d.startsWith('0')) return '+' + defaultCountry + d.slice(1); // 06..., 020...
  if (d.startsWith(defaultCountry) && d.length === 11) return '+' + d; // 31612345678
  if (d.length === 9 && d.startsWith('6')) return '+' + defaultCountry + d; // 612345678
  return '+' + d; // assume it already includes a country code
}

// Loose key: last 9 digits. Catches odd formats that normalise() gets wrong.
function tailKey(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  return d.length >= 9 ? d.slice(-9) : null;
}

// Build an index from today's room bookings: one entry per order item (room),
// because one order can hold two rooms and one number can book several games.
function buildIndex(orders) {
  const exact = new Map();
  const tail = new Map();
  for (const o of orders) {
    const phone = o.customer && o.customer.phone1;
    const items = (o.orderItems || o.items || []).filter((i) => i.iEvent);
    if (!phone || items.length === 0) continue;
    for (const it of items) {
      const row = {
        iOrder: o.iOrder,
        firstName: o.customer.firstName,
        room: it.eventName,
        serviceAt: it.serviceAt || o.serviceAt,
      };
      const e = normalise(phone);
      const t = tailKey(phone);
      if (e) push(exact, e, row);
      if (t) push(tail, t, row);
    }
  }
  return { exact, tail };
}

function push(map, key, row) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(row);
}

// Match a caller number to bookings. Exact E.164 first, then last-9 digits.
// Returns all matching rows (may be several rooms / several bookings).
function match(index, callerNumber) {
  const e = normalise(callerNumber);
  if (e && index.exact.has(e)) return { how: 'exact', rows: index.exact.get(e) };
  const t = tailKey(callerNumber);
  if (t && index.tail.has(t)) return { how: 'tail', rows: index.tail.get(t) };
  return { how: 'none', rows: [] };
}

module.exports = { normalise, tailKey, buildIndex, match };
