// Throwaway spike for briefing 13a: the AI step in the notices pipeline.
// Order: fixed rules (cockpit) -> AI via a Make webhook -> validate the AI answer -> fixed rules again -> store.
// The AI can never widen what the fixed rules allow, and the notices bar never depends on the AI.
import { ROOMS, LIMITS, REDIRECT_TEXT, gate, checkRules, parseUpdate, textProblem, confirmation } from './notices.mjs';

export const AI_TIMEOUT_MS = 8000;
export const RAW_MAX = 500; // what a person may type; the screen line itself stays within LIMITS.maxLen
export const RETRY_TEXT = 'Ik kon dit niet automatisch verwerken. Probeer het opnieuw, of gebruik een commando, bv. /vault tekst.';

// POST {text, sender_role, allowed_rooms} to the Make webhook; expects the AI's JSON back.
// Make's "Webhook response" returns Claude's text; tolerate ```json fences or text around the object.
export async function callMake(payload, { url, apiKey, timeoutMs = AI_TIMEOUT_MS, fetchImpl = fetch }) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-make-apikey': apiKey },
      body: JSON.stringify(payload),
      signal: ac.signal,
    });
    if (!res.ok) throw new Error(`make status ${res.status}`);
    const text = await res.text();
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('no JSON in reply');
    return JSON.parse(m[0]);
  } finally {
    clearTimeout(timer);
  }
}

// Check the AI answer against the schema and the sender's rights. Never trust it blindly.
export function validateAiReply(r, allowedRooms) {
  if (!r || typeof r !== 'object' || typeof r.is_notice !== 'boolean') return { valid: false, why: 'shape' };
  if (!r.is_notice) return { valid: true, isNotice: false };
  if (!Array.isArray(r.rooms) || r.rooms.length === 0) return { valid: false, why: 'no rooms' };
  let rooms = [...new Set(r.rooms.map((x) => String(x).toLowerCase().trim()))];
  if (rooms.includes('all')) rooms = ['all'];
  if (rooms.some((x) => !allowedRooms.includes(x))) return { valid: false, why: 'room not allowed' };
  if (r.kind !== 'fault' && r.kind !== 'message') return { valid: false, why: 'kind' };
  const line = typeof r.line === 'string' ? r.line.trim() : '';
  if (line.length < LIMITS.minLen || line.length > LIMITS.maxLen) return { valid: false, why: 'line length' };
  if (textProblem(line)) return { valid: false, why: 'line breaks fixed rules' };
  return { valid: true, isNotice: true, rooms, kind: r.kind, line };
}

// Room names as people type them. A captain naming someone else's room is refused before the AI runs,
// so the AI can never quietly move a notice to the captain's own room.
const ROOM_WORDS = { alchemist: /alchemist/i, architect: /architect/i, vault: /\bvault\b/i, brainfog: /brain\s*fog/i, timecrimes: /time\s*crimes?/i, parlay: /parlay/i };
export function foreignRoomsNamed(text, allowedRooms) {
  if (allowedRooms.includes('all')) return [];
  return Object.keys(ROOM_WORDS).filter((k) => ROOM_WORDS[k].test(text) && !allowedRooms.includes(k));
}

const where = (room) => (room === 'all' ? 'alle kamers' : ROOMS[room] || room);

// Process one Telegram update. ai(payload) is callMake bound to config, or a mock in tests.
// Returns { accepted, via, replies: [text] }. Stores nothing that is not an accepted notice.
export async function processUpdate(update, { config, store, ai, now = Date.now() }) {
  const msg = update.message || update.edited_message;
  const parsed = parseUpdate(update);
  const text = typeof msg?.text === 'string' ? msg.text.trim() : '';
  const isPlain = text !== '' && !text.startsWith('/');
  const isNoticeCommand = parsed.action === 'upsert';

  // Control commands (/solved, /delete), /help, typos, non-text and every gate refusal: deterministic, no AI.
  if (!isPlain && !isNoticeCommand) {
    const v = checkRules(update, parsed, config, store, now);
    if (v.ok) store.apply(parsed);
    return { accepted: v.ok, via: 'rules', replies: v.ok ? [confirmation(parsed)] : v.silent ? [] : [v.reason] };
  }

  // A notice command (/vault ..., /storing ..., /alle ...): fixed rules first; the AI only rewrites the line.
  if (isNoticeCommand) {
    const v = checkRules(update, parsed, config, store, now);
    if (!v.ok) return { accepted: false, via: 'rules', replies: v.silent ? [] : [v.reason] };
    const n = parsed.notice;
    const who = gate(msg, config, store, now).who;
    let line = n.text, via = 'fallback';
    try {
      const r = validateAiReply(await ai({ text: n.text, sender_role: who.role, allowed_rooms: [n.target] }), [n.target]);
      if (r.valid && r.isNotice) { line = r.line; via = 'ai'; }
    } catch { /* timeout or error: post the original text, it already passed the fixed rules */ }
    const notice = { ...n, text: line, original: n.text };
    store.apply({ action: 'upsert', notice });
    return { accepted: true, via, replies: [`${confirmation({ action: 'upsert', notice })} "${line}" Fout? Antwoord op je bericht met /delete.`] };
  }

  // Plain words from a listed sender: gate, fixed rules on the raw text, then the AI decides.
  const g = gate(msg, config, store, now);
  if (g.stop) return { accepted: false, via: 'rules', replies: g.stop.silent ? [] : [g.stop.reason] };
  const who = g.who;
  if (msg.forward_origin || msg.forward_date) return { accepted: false, via: 'rules', replies: ['Doorgestuurde berichten gaan niet op het scherm. Typ de melding zelf.'] };
  if (text.length < LIMITS.minLen) return { accepted: false, via: 'rules', replies: ['Melding is te kort.'] };
  if (text.length > RAW_MAX) return { accepted: false, via: 'rules', replies: [`Bericht is te lang (max ${RAW_MAX} tekens).`] };
  const problem = textProblem(text);
  if (problem) return { accepted: false, via: 'rules', replies: [problem] };
  if (foreignRoomsNamed(text, who.allowedRooms).length)
    return { accepted: false, via: 'rules', replies: [`Je kunt alleen meldingen plaatsen voor je eigen kamer(s): ${who.allowedRooms.map(where).join(', ')}.`] };

  let r;
  try {
    r = validateAiReply(await ai({ text, sender_role: who.role, allowed_rooms: who.allowedRooms }), who.allowedRooms);
  } catch {
    r = { valid: false, why: 'ai unavailable' };
  }
  if (!r.valid) return { accepted: false, via: 'fallback', replies: [RETRY_TEXT] };
  if (!r.isNotice) {
    return { accepted: false, via: 'ai', replies: store.reminderDue(who.uid, now) ? [REDIRECT_TEXT] : [] };
  }

  // Per room: duplicate and max-per-room checks, then store. An edit replaces the earlier version.
  const baseId = `${msg.chat.id}:${msg.message_id}`;
  const edited = Boolean(update.edited_message);
  if (edited) store.apply({ action: 'remove', id: baseId });
  const kind = r.kind === 'fault' ? 'fault' : 'notice';
  const placed = [], refused = [];
  for (const room of r.rooms) {
    const current = store.forRoom(room === 'all' ? null : room).filter((x) => x.target === room);
    if (!edited && current.some((x) => x.text.toLowerCase() === r.line.toLowerCase() && now - x.postedAt < LIMITS.dedupeMs)) { refused.push(`${where(room)}: staat er al`); continue; }
    if (current.length >= LIMITS.maxPerRoom) { refused.push(`${where(room)}: al ${LIMITS.maxPerRoom} meldingen, haal er eerst een weg`); continue; }
    store.apply({ action: 'upsert', notice: { id: `${baseId}:${room}`, chatId: msg.chat.id, author: msg.from?.first_name || 'team', postedAt: msg.date * 1000, edited, kind, target: room, text: r.line, original: text } });
    placed.push(room);
  }
  const replies = [];
  if (placed.length) {
    const rooms = placed.map(where).join(', ');
    replies.push(kind === 'fault'
      ? `Storing op het scherm (${rooms}, blijft tot /solved): "${r.line}" Fout? Antwoord op je bericht met /delete.`
      : `Op het scherm (${rooms}, 48 uur): "${r.line}" Fout? Antwoord op je bericht met /delete.`);
  }
  if (refused.length) replies.push(`Niet geplaatst: ${refused.join('; ')}.`);
  return { accepted: placed.length > 0, via: 'ai', replies };
}
