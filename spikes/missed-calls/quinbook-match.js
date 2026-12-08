// Throwaway spike: read-only match test against live Quinbook orders.
// GET only (plus the token POST). Prints counts and rates only, never names or numbers.
// Usage: node spikes/missed-calls/quinbook-match.js 2026-12-07 [more dates...]
const { normalise, tailKey, buildIndex, match } = require('./phone');

const BASE = process.env.QUINBOOK_BASE_URL.replace(/\/$/, '');

async function token() {
  const res = await fetch(`${BASE}/v1/auth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      grant_type: 'client_credentials',
      client_id: process.env.QUINBOOK_CLIENT_ID,
      client_secret: process.env.QUINBOOK_API_SECRET,
    }),
  });
  if (!res.ok) throw new Error(`token HTTP ${res.status}`);
  const j = await res.json();
  return j.access_token || j.token || (j.data && j.data.access_token);
}

async function orders(tok, d) {
  const all = [];
  for (let offset = 0; ; offset += 100) {
    const u = `${BASE}/v2/order?datefield=serviceAt&datefrom=${d}&dateto=${d}&limit=100&offset=${offset}`;
    const res = await fetch(u, { headers: { Authorization: `Bearer ${tok}` } });
    if (!res.ok) throw new Error(`orders HTTP ${res.status}`);
    const j = await res.json();
    const rows = Array.isArray(j) ? j : j.data || j.items || j.orders || [];
    all.push(...rows);
    if (rows.length < 100) break;
  }
  return all;
}

function classify(e) {
  if (!e) return 'unparseable';
  if (e.startsWith('+316')) return 'nl_mobile';
  if (e.startsWith('+31')) return 'nl_fixed';
  return 'foreign';
}

(async () => {
  const dates = process.argv.slice(2);
  const tok = await token();
  const tot = { orders: 0, roomOrders: 0, withPhone: 0, nl_mobile: 0, nl_fixed: 0, foreign: 0,
    unparseable: 0, exactSelf: 0, variantHits: 0, variantTries: 0, multiRow: 0, sharedAcrossOrders: 0,
    rawFormats: {} };
  for (const d of dates) {
    const os = await orders(tok, d);
    const room = os.filter((o) => (o.orderItems || []).some((i) => i.iEvent));
    const idx = buildIndex(room);
    tot.orders += os.length;
    tot.roomOrders += room.length;
    const seen = new Map();
    for (const o of room) {
      const p = o.customer && o.customer.phone1;
      if (!p) continue;
      tot.withPhone++;
      // Shape of the raw value without digits, e.g. "+DD D DDDDDDDD" -> format bucket
      const shape = String(p).replace(/\d/g, 'D').replace(/D+/g, (m) => `D${m.length}`);
      tot.rawFormats[shape] = (tot.rawFormats[shape] || 0) + 1;
      const e = normalise(p);
      tot[classify(e)]++;
      if (!e) continue;
      if (match(idx, e).rows.some((r) => r.iOrder === o.iOrder)) tot.exactSelf++;
      // Simulate how a caller ID might arrive: +31..., 0031..., 0...
      const variants = [e, '00' + e.slice(1)];
      if (e.startsWith('+31')) variants.push('0' + e.slice(3));
      for (const v of variants) {
        tot.variantTries++;
        if (match(idx, v).rows.some((r) => r.iOrder === o.iOrder)) tot.variantHits++;
      }
      if (match(idx, e).rows.length > 1) tot.multiRow++;
      seen.set(e, (seen.get(e) || 0) + 1);
    }
    for (const n of seen.values()) if (n > 1) tot.sharedAcrossOrders += n;
    console.log(`${d}: orders ${os.length}, room orders ${room.length}`);
  }
  console.log(JSON.stringify(tot, null, 2));
})().catch((e) => { console.error('FAILED:', e.message); process.exit(1); });
