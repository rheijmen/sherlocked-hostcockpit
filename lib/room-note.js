// Per-room view of an order's internal note (Rik, 2026-12-10).
// The booking portal writes ONE internalInfo per order, with a clause per room:
//   "The Alchemist: Please use 0049.... The Vault: Please use 0033.... (9 Dec 2026 11:40 via booking.sherlocked.nl)"
// Older notes use one line per room: "The Architect (event:12943): Please use +316...".
// Each room card shows only its own clause. Everything else stays: the "(... via booking.sherlocked.nl)" tail,
// host remarks, cancel notes and clauses for rooms we do not know. If no clause is found for this room, the
// whole note is shown unchanged: never hide information. The full note stays one tap away on the card.

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A clause starts at the start of a line or after ". ", with "<name>[ (event:N)]: Please use".
const CLAUSE = /(^|\.\s+)([^.:\n()]{2,60}?)(?:\s*\(event:(\d+)\))?:\s*Please use\s/gi;
const SIGNATURE = /\s*\((?:updated\s+)?[^()]*via booking\.sherlocked\.nl\)\s*$/i;

/**
 * @param {string|null} note  decoded note text (HTML entities already decoded)
 * @param {string} roomName   this card's room, e.g. "The Vault"
 * @param {string[]} allRoomNames  every room the cockpit knows
 * @param {{ eventId?: number|null, allEventIds?: number[] }} [ids]  Quinbook iEvent ids, for the old (event:N) format
 * @returns {{ text: string|null, filtered: boolean }}  filtered = some other room's clause was left out
 */
export function noteForRoom(note, roomName, allRoomNames, ids = {}) {
  if (!note) return { text: note ?? null, filtered: false };
  const known = new Set(allRoomNames.map((n) => n.toLowerCase()));
  const knownIds = new Set((ids.allEventIds || []).map(Number));
  const me = String(roomName).toLowerCase();
  const myId = ids.eventId != null ? Number(ids.eventId) : null;

  let sawMine = false;
  let droppedOther = false;
  const out = [];

  for (const line of note.split('\n')) {
    const sig = line.match(SIGNATURE);
    const body = sig ? line.slice(0, sig.index) : line;
    const tail = sig ? sig[0] : '';
    const starts = [...body.matchAll(CLAUSE)].map((m) => ({
      at: m.index + m[1].length,
      name: m[2].trim().toLowerCase(),
      id: m[3] ? Number(m[3]) : null,
    }));
    if (!starts.length) { out.push(line); continue; }

    let kept = body.slice(0, starts[0].at);
    starts.forEach((s, i) => {
      const seg = body.slice(s.at, i + 1 < starts.length ? starts[i + 1].at : body.length);
      const mine = s.name === me || (myId != null && s.id === myId);
      const other = !mine && (known.has(s.name) || (s.id != null && knownIds.has(s.id)));
      if (mine) sawMine = true;
      if (other) { droppedOther = true; return; }
      kept += seg;
    });
    kept = kept.replace(/\s+$/, '');
    if (kept || tail) out.push(`${kept}${kept && tail && !/[.!?]$/.test(kept) ? '.' : ''}${tail}`.trim());
  }

  // Fallback: nothing for this room (or nothing recognised) -> the whole note, unchanged.
  if (!sawMine || !droppedOther) return { text: note, filtered: false };
  const text = out.join('\n').trim();
  return text ? { text, filtered: true } : { text: note, filtered: false };
}
