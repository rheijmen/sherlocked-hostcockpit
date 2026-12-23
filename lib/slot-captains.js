// Per-slot captains a host types in the order's Internal Note (Rik, 2026-12-12), one line per slot:
//   "16:30 game: <Name> +31 6 12345678"
// Tolerant of a typo in the word ("gamre", "spel", ...), extra spaces, "16.30", and phone formats
// +31 6 ..., 0031..., 06.... A line that does not fit is not used; the raw note is always shown on the card,
// so nothing is hidden. The portal's "<Room>: Please use <number>" line is NOT a captain line and never
// overrides one.
const LINE = /^\s*(\d{1,2})[:.](\d{2})\s+[a-z]{2,12}\s*:\s*(.+?)\s+((?:\+|00)?\d[\d \-]{7,18}\d)\s*\.?\s*$/i;

function toE164ish(raw) {
  let d = String(raw).replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = `+${d.slice(2)}`;
  else if (d.startsWith('0')) d = `+31${d.slice(1)}`;
  else if (!d.startsWith('+')) d = `+${d}`;
  return /^\+\d{9,15}$/.test(d) ? d : null;
}

/** @returns {Map<string, {name: string, phone: string}>} keyed by "HH:MM" */
export function slotCaptains(note) {
  const out = new Map();
  if (!note) return out;
  for (const line of String(note).split('\n')) {
    const m = line.match(LINE);
    if (!m) continue;
    const h = Number(m[1]);
    if (h > 23 || Number(m[2]) > 59) continue;
    const phone = toE164ish(m[4]);
    const name = m[3].trim().replace(/[,;:-]+$/, '').trim();
    if (!phone || !name || /please use/i.test(name)) continue;
    const key = `${String(h).padStart(2, '0')}:${m[2]}`;
    if (!out.has(key)) out.set(key, { name, phone });
  }
  return out;
}
