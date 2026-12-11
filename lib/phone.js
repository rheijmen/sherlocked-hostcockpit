// Phone normalisation and matching (from spike test 4, spikes/missed-calls/phone.js on stream/missed-calls).

// Normalise to E.164 ("+31612345678") where possible; null when there are too few digits.
// Handles "+31 6 ...", "0031...", "06...", "020...", "31612345678" and "612345678".
export function normalisePhone(raw, defaultCountry = '31') {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s) return null;
  s = s.replace(/\(0\)/g, ''); // "+31 (0)6 ..."
  const hadPlus = s.startsWith('+');
  const d = s.replace(/\D/g, '');
  if (d.length < 8) return null;
  if (hadPlus) return '+' + d;
  if (d.startsWith('00')) return '+' + d.slice(2);
  if (d.startsWith('0')) return '+' + defaultCountry + d.slice(1);
  if (d.startsWith(defaultCountry) && d.length === 11) return '+' + d;
  if (d.length === 9 && d.startsWith('6')) return '+' + defaultCountry + d;
  return '+' + d;
}

// Loose key: the last 9 digits. Safety net for formats normalisePhone() gets wrong.
export function tailKey(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  return d.length >= 9 ? d.slice(-9) : null;
}

export function samePhone(a, b) {
  const ea = normalisePhone(a), eb = normalisePhone(b);
  if (ea && eb && ea === eb) return true;
  const ta = tailKey(a), tb = tailKey(b);
  return Boolean(ta && tb && ta === tb);
}

// Today's booking rows that belong to this caller. Several rooms or bookings may match; all are returned.
export function bookingsForCaller(rows, number) {
  if (!number) return [];
  return (rows || []).filter((r) => r.phone && samePhone(r.phone, number));
}

// tel: link for the call QR and the phone's Call button: E.164 without spaces ("+31 6 12345678" -> "tel:+31612345678").
// Self-contained on purpose: lib/render.js inlines it into the page script.
export function telUri(p){let d=String(p||'').replace(/\(0\)/g,'').replace(/[^0-9+]/g,'');if(d.startsWith('00'))d='+'+d.slice(2);else if(/^0[1-9]/.test(d))d='+31'+d.slice(1);else if(d&&!d.startsWith('+'))d='+'+d;return d.length>4?'tel:'+d:'';}

// Dutch national format for reading aloud: "+31202616433" -> "020 261 6433", "+31612345678" -> "06 1234 5678".
// Area codes of 2 digits after the 0 (big cities) give 0xx xxx xxxx; the rest 0xxx xxx xxx. Other countries stay E.164.
const NL_SHORT_AREAS = new Set(['10', '13', '15', '20', '23', '24', '26', '30', '33', '35', '36', '38', '40', '43', '45', '46', '50', '53', '55', '58', '70', '71', '72', '73', '74', '75', '76', '77', '78', '79']);
export function formatNlNational(raw) {
  const e = normalisePhone(raw);
  if (!e) return null;
  if (!e.startsWith('+31') || e.length !== 12) return e;
  const n = e.slice(3);
  if (n.startsWith('6')) return `06 ${n.slice(1, 5)} ${n.slice(5)}`;
  if (NL_SHORT_AREAS.has(n.slice(0, 2))) return `0${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5)}`;
  return `0${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
}
