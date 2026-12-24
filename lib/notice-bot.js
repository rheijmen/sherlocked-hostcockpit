// Notices bot (element 13, Telegram side): port of spikes/notices/notices.mjs + ai-step.mjs (2026-12-09).
// Rules first, then the AI (Make webhook) only rewrites or classifies; the AI never widens what the rules allow.
// Store calls are awaited so the same code runs on the in-memory store (tests) and on lib/notices.js
// (production, via lib/notice-bot-store.js). Room keys here are what people type; brainfog maps to the
// cockpit id brain-fog in the store adapter. Time Crimes and Parlay-1 are not on the cockpit: refused.

export const ROOMS = {
  alchemist: 'The Alchemist', architect: 'The Architect', vault: 'The Vault', brainfog: "Sherlock's Brain Fog",
};
export const OFF_COCKPIT = { timecrimes: 'Time Crimes', parlay: 'Parlay-1' };
export const offCockpitText = (room) => `${OFF_COCKPIT[room] || room} is not on the cockpit. Notice not posted.`;
export const NOTICE_TTL_MS = 48 * 3600 * 1000;      // normal notices
export const FAULT_MAX_MS = 14 * 24 * 3600 * 1000;  // safety cap on faults (proposal, Rik decides)

// Commands (privacy mode stays on, so the bot only sees these):
// Commands are English (Rik, 2026-12-09); the Dutch names stay as silent aliases.
//   /all <text>                  notice for all rooms, 48 h (alias /alle)
//   /<room> <text>               notice for one room, 48 h
//   /fault <room|all> <text>     fault, stays until /solved (alias /storing)
//   /solved <room|all>           clears faults for that target (alias /opgelost)
//   /delete                      as a reply to a bot-tracked message: remove that notice (alias /weg)
//   The room argument accepts "all" and "alle".
export function parseUpdate(update) {
  const msg = update.message || update.edited_message;
  if (!msg || typeof msg.text !== 'string') return { action: 'ignore', reason: 'no text message' };
  const m = msg.text.trim().match(/^\/([a-z]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (!m) return { action: 'ignore', reason: 'not a command' };
  let cmd = m[1].toLowerCase();
  const rest = (m[2] || '').trim();
  const base = {
    id: `${msg.chat.id}:${msg.message_id}`,
    chatId: msg.chat.id,
    author: msg.from?.first_name || 'captain',  // team member's first name only
    authorId: msg.from?.id,
    postedAt: msg.date * 1000,
    edited: Boolean(update.edited_message),
  };
  const ALIAS = { alle: 'all', storing: 'fault', opgelost: 'solved', weg: 'delete' };
  if (ALIAS[cmd]) cmd = ALIAS[cmd];
  const target = (t) => (t === 'alle' || t === 'all' ? 'all' : ROOMS[t] ? t : null);
  if (OFF_COCKPIT[cmd]) return { action: 'offCockpit', room: cmd };
  if (['fault', 'solved'].includes(cmd)) {
    const t = rest.split(/\s+/)[0]?.toLowerCase();
    if (OFF_COCKPIT[t]) return { action: 'offCockpit', room: t };
  }

  if (cmd === 'all' || ROOMS[cmd]) {
    if (!rest) return { action: 'ignore', reason: 'empty notice' };
    return { action: 'upsert', notice: { ...base, kind: 'notice', target: target(cmd), text: rest } };
  }
  if (cmd === 'fault') {
    const [t, ...words] = rest.split(/\s+/);
    if (!target(t?.toLowerCase()) || !words.length) return { action: 'ignore', reason: 'usage: /fault <room|all> <text>' };
    return { action: 'upsert', notice: { ...base, kind: 'fault', target: target(t.toLowerCase()), text: words.join(' ') } };
  }
  if (cmd === 'solved') {
    const t = target(rest.toLowerCase());
    if (!t) return { action: 'ignore', reason: 'usage: /solved <room|all>' };
    return { action: 'clearFaults', target: t };
  }
  if (cmd === 'delete' && msg.reply_to_message) {
    return { action: 'remove', id: `${msg.chat.id}:${msg.reply_to_message.message_id}`, by: msg.from?.id };
  }
  return { action: 'ignore', reason: `unknown command /${cmd}` };
}


// ---- Rules and filter (run BEFORE parseUpdate result is applied) ----
// config: { allowedChatId, helpText }. The group is the access (Rik, 2026-12-20): every human member of the allowed
// group posts for every room and /all, and clears faults. The old poster lists in config are no longer read here.
// Built-in house rules (Rik, 2026-12-09). Fallback only: OS pushes the current text as staticTexts.noticeRules.
export const HELP_TEXT = [
  'Hostdesk notices: house rules',
  '1. Only send what the hosts need to know today or tomorrow.',
  '2. One short notice per message (max 200 characters).',
  '3. Guests: first name, room and time only. No phone, e-mail or surname.',
  '4. No links, no forwards. Type it yourself.',
  '5. A fault stays until you type /solved [room].',
  '6. Wrong notice? Reply /delete.',
  '7. Private message? Use your own Telegram and DM.',
  '8. An AI service filters messages. No customer data.',
  'To post: type the notice, tap the rooms, then the times (default: now, 48 hours).',
  'To see what is on the screen and remove a notice: /live.',
  'Commands (optional, post at once): /vault text (also /alchemist /architect /brainfog), /all text, /fault room text, /solved room, /delete as a reply.',
].join('\n');
export const LIMITS = { minLen: 3, maxLen: 200, maxPerRoom: 50, dedupeMs: 10 * 60 * 1000, reminderMs: 60 * 60 * 1000 };
export const REDIRECT_TEXT = 'This is the hostdesk bot. For private or personal messages, use your own Telegram and DM. ' +
  'Only send notices here that the hosts need to know now, for one room or for all rooms. Send /help for the rules.';
const PHONE = /(?:\+|00)?\d[\d\s\-().]{7,}\d/;   // 9+ digits incl. separators
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const LINK = /(https?:\/\/|www\.|t\.me\/)/i;

// Problems with a text that the fixed rules never allow on screen (null = fine).
export function textProblem(text) {
  if (PHONE.test(text) || EMAIL.test(text)) return 'No phone numbers or e-mail addresses on the screen (privacy). Notice not posted.';
  if (LINK.test(text)) return 'No links on the screen. Notice not posted.';
  return null;
}

// Who is sending, and may they talk to the bot at all? Returns { stop: verdict } or { who }.
export async function gate(msg, config, store, now = Date.now()) {
  if (!msg) return { stop: { ok: false, silent: true, reason: 'no message' } };
  if (!msg.from) return { stop: { ok: false, silent: true, reason: 'no sender' } };
  if (msg.from.is_bot) return { stop: { ok: false, silent: true, reason: 'from a bot' } };
  const uid = msg.from?.id;
  // A private chat with the bot: never stored, always redirected (at most once per sender per hour).
  if (msg.chat?.type === 'private') {
    return { stop: (await store.reminderDue(uid, now)) ? { ok: false, reason: REDIRECT_TEXT } : { ok: false, silent: true, reason: 'reminded recently' } };
  }
  if (msg.chat?.id !== config.allowedChatId) return { stop: { ok: false, silent: true, reason: 'wrong chat' } };
  // Anyone in the allowed group may read the house rules.
  if (/^\/(help|start|regels)(@\w+)?\s*$/i.test(msg.text || '')) return { stop: { ok: false, help: true, reason: config.helpText || HELP_TEXT } };
  // The group is the access (Rik, 2026-12-20): every human member may post for every room and for all rooms.
  return { who: { uid, role: 'member', allowedRooms: [...Object.keys(ROOMS), 'all'] } };
}

export async function checkRules(update, result, config, store, now = Date.now()) {
  const msg = update.message || update.edited_message;
  const g = await gate(msg, config, store, now);
  if (g.stop) return g.stop;
  const { uid } = g.who;
  // House rules: OS pushes them as staticTexts.noticeRules (A.14); the built-in text is the fallback.
  if (/^\/(help|start|regels)(@\w+)?\s*$/i.test(msg.text || '')) return { ok: false, help: true, reason: config.helpText || HELP_TEXT };
  if (result.action === 'ignore') {
    // a mistyped command gets help every time; plain chat gets the redirect at most once per sender per hour
    if (/^\//.test(msg.text || '')) return { ok: false, reason: `Not understood: ${result.reason}. Send /help.` };
    return (await store.reminderDue(uid, now)) ? { ok: false, reason: REDIRECT_TEXT } : { ok: false, silent: true, reason: 'reminded recently' };
  }
  if (result.action === 'offCockpit') return { ok: false, reason: offCockpitText(result.room) };
  if (msg.forward_origin || msg.forward_date) return { ok: false, reason: 'Forwarded messages do not go on the screen. Type the notice yourself.' };
  const n = result.notice;
  if (n) {
    if (n.text.length < LIMITS.minLen) return { ok: false, reason: 'Notice is too short.' };
    if (n.text.length > LIMITS.maxLen) return { ok: false, reason: `Notice is too long (max ${LIMITS.maxLen} characters). Please shorten it.` };
    const problem = textProblem(n.text);
    if (problem) return { ok: false, reason: problem };
    if (!n.edited) {
      const current = (await store.forRoom(n.target === 'all' ? null : n.target)).filter((x) => x.target === n.target);
      if (current.some((x) => x.text.toLowerCase() === n.text.toLowerCase() && now - x.postedAt < LIMITS.dedupeMs))
        return { ok: false, reason: 'This notice is already on the screen.' };
      if (current.length >= LIMITS.maxPerRoom) return { ok: false, reason: `${n.target === 'all' ? 'All rooms' : ROOMS[n.target] || n.target} already has ${LIMITS.maxPerRoom} notices (the maximum). Remove one first with /delete.` };
    }
  }
  return { ok: true };
}

// Short confirmation the bot sends back, so the sender sees at once whether it landed.
export function confirmation(result) {
  if (result.action === 'upsert') {
    const where = result.notice.target === 'all' ? 'all rooms' : ROOMS[result.notice.target];
    return result.notice.kind === 'fault' ? `Fault on screen: ${where}. Stays until /solved.` : `On screen: ${where}, 48 hours.`;
  }
  if (result.action === 'clearFaults') return 'Fault(s) cleared.';
  if (result.action === 'remove') return 'Notice removed.';
  return '';
}

// In-memory store for tests and local runs. Production: createKvNoticeStore in lib/notice-bot-store.js.
export function createStore(now = () => Date.now()) {
  const items = new Map();
  const reminded = new Map(); // Telegram user id -> last redirect time; only kept for one hour
  const unknownLogged = new Map(); // Telegram user id -> last unknown-sender log time
  const expiresAt = (n) => n.postedAt + (n.kind === 'fault' ? FAULT_MAX_MS : NOTICE_TTL_MS);
  const sweep = () => { for (const [k, n] of items) if (expiresAt(n) <= now()) items.delete(k); };
  return {
    apply(result) {
      if (result.action === 'upsert') items.set(result.notice.id, result.notice);
      if (result.action === 'remove') for (const k of [...items.keys()]) if (k === result.id || k.startsWith(result.id + ':')) items.delete(k);
      if (result.action === 'clearFaults')
        for (const [k, n] of items) if (n.kind === 'fault' && (result.target === 'all' || n.target === result.target)) items.delete(k);
    },
    forRoom(room) {
      sweep();
      return [...items.values()]
        .filter((n) => room == null || n.target === 'all' || n.target === room)
        .sort((a, b) => (a.kind === b.kind ? b.postedAt - a.postedAt : a.kind === 'fault' ? -1 : 1));
    },
    size() { sweep(); return items.size; },
    get(id) { sweep(); return items.get(id) || [...items.entries()].find(([k]) => k.startsWith(id + ':'))?.[1]; },
    unknownSenderDue(uid, at = now()) {
      if (unknownLogged.has(uid) && at - unknownLogged.get(uid) < LIMITS.reminderMs) return false;
      unknownLogged.set(uid, at); return true;
    },
    // True (and recorded) if this sender has not had the redirect reply in the last hour.
    reminderDue(uid, at = now()) {
      for (const [k, t] of reminded) if (at - t >= LIMITS.reminderMs) reminded.delete(k);
      if (reminded.has(uid)) return false;
      reminded.set(uid, at); return true;
    },
  };
}


// ---- AI step (briefing 13a) ----
// The Make AI prompt only knows captain, customer_service and management. Members have management-level
// posting rights (2026-12-20), so that is what the AI is told.
export const AI_SENDER_ROLE = 'management';
export const AI_TIMEOUT_MS = 8000;
export const RAW_MAX = 500; // what a person may type; the screen line itself stays within LIMITS.maxLen
export const FORWARD_TEXT = 'Forwarded messages do not go on the screen. Type the notice yourself.';
export const RETRY_TEXT = 'I could not process this automatically. Try again, or use a command, e.g. /vault text.';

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
  const off = rooms.filter((x) => OFF_COCKPIT[x]);
  rooms = rooms.filter((x) => !OFF_COCKPIT[x]);
  if (off.length && rooms.length === 0) return { valid: false, why: 'off cockpit', offCockpit: off[0] };
  if (rooms.some((x) => !allowedRooms.includes(x))) return { valid: false, why: 'room not allowed' };
  if (r.kind !== 'fault' && r.kind !== 'message') return { valid: false, why: 'kind' };
  const line = typeof r.line === 'string' ? r.line.trim() : '';
  if (line.length < LIMITS.minLen || line.length > LIMITS.maxLen) return { valid: false, why: 'line length' };
  if (textProblem(line)) return { valid: false, why: 'line breaks fixed rules' };
  return { valid: true, isNotice: true, rooms, kind: r.kind, line };
}

// What the AI may see of plain words: phone numbers, e-mail addresses and links masked, at most RAW_MAX characters.
export function maskForAi(text) {
  return String(text)
    .replace(new RegExp(EMAIL.source, 'gi'), '[e-mail]')
    .replace(/(https?:\/\/|www\.|t\.me\/)\S*/gi, '[link]')
    .replace(new RegExp(PHONE.source, 'g'), '[number]')
    .slice(0, RAW_MAX);
}

// Room names as people type them (a plain notice naming only rooms that are not on the cockpit is refused).
const ROOM_WORDS = { alchemist: /alchemist/i, architect: /architect/i, vault: /\bvault\b/i, brainfog: /brain\s*fog/i, timecrimes: /time\s*crimes?/i, parlay: /parlay/i };
export function offCockpitNamed(text) {
  const named = Object.keys(ROOM_WORDS).filter((k) => ROOM_WORDS[k].test(text));
  return named.length && named.every((k) => OFF_COCKPIT[k]) ? named[0] : null;
}

// Process one Telegram update. ai(payload) is callMake bound to config, or a mock in tests.
// Returns { accepted, via, replies: [text] }, plus draft: { line, suggestedRooms, kind, allowedRooms } when plain
// words are a notice (the caller starts the button flow). Stores nothing that is not an accepted notice.
export async function processUpdate(update, { config, store, ai, now = Date.now() }) {
  const msg = update.message || update.edited_message;
  const parsed = parseUpdate(update);
  const text = typeof msg?.text === 'string' ? msg.text.trim() : '';
  const isPlain = text !== '' && !text.startsWith('/');
  const isNoticeCommand = parsed.action === 'upsert';

  // Control commands (/solved, /delete), /help, typos, non-text and every gate refusal: deterministic, no AI.
  if (!isPlain && !isNoticeCommand) {
    const v = await checkRules(update, parsed, config, store, now);
    if (v.ok) await store.apply(parsed);
    return { accepted: v.ok, via: 'rules', kind: parsed.action, target: parsed.target || null, replies: v.ok ? [confirmation(parsed)] : v.silent ? [] : [v.reason] };
  }

  // A notice command (/vault ..., /fault ..., /all ...): fixed rules first; the AI only rewrites the line.
  if (isNoticeCommand) {
    const v = await checkRules(update, parsed, config, store, now);
    if (!v.ok) return { accepted: false, via: 'rules', replies: v.silent ? [] : [v.reason] };
    const n = parsed.notice;
    const who = (await gate(msg, config, store, now)).who;
    let line = n.text, via = 'fallback';
    try {
      const r = validateAiReply(await ai({ text: n.text, sender_role: AI_SENDER_ROLE, allowed_rooms: [n.target] }), [n.target]);
      if (r.valid && r.isNotice) { line = r.line; via = 'ai'; }
    } catch { /* timeout or error: post the original text, it already passed the fixed rules */ }
    const notice = { ...n, text: line, original: n.text };
    await store.apply({ action: 'upsert', notice });
    return { accepted: true, via, kind: n.kind, target: n.target, replies: [`${confirmation({ action: 'upsert', notice })} "${line}" Wrong? Reply to your message with /delete.`] };
  }

  // Plain words from a group member. The group is a real staff chat (2026-12-20), so the bot stays quiet unless the
  // AI says the text is a notice: only then do the privacy and room rules answer. Forwards and overlong text never
  // reach the AI: a forward gets its refusal at most once per sender per hour, overlong text is silent.
  const g = await gate(msg, config, store, now);
  if (g.stop) return { accepted: false, via: 'rules', replies: g.stop.silent ? [] : [g.stop.reason] };
  const who = g.who;
  // An edited plain message never starts or changes a draft, and is not posted again (2026-12-20).
  if (update.edited_message) return { accepted: false, via: 'rules', replies: [] };
  if (text.length < LIMITS.minLen) return { accepted: false, via: 'rules', replies: [] }; // "ok", "ja", an emoji
  // Local checks that need no AI verdict run first, so this text is never sent to the AI (privacy).
  if (text.length > RAW_MAX) return { accepted: false, via: 'rules', replies: [] }; // a long story is chat
  if (msg.forward_origin || msg.forward_date) {
    return { accepted: false, via: 'rules', replies: (await store.reminderDue(who.uid, now)) ? [FORWARD_TEXT] : [] };
  }

  let r;
  try {
    // The AI never sees a phone number, e-mail address or link (house rule 8), and at most RAW_MAX characters.
    r = validateAiReply(await ai({ text: maskForAi(text), sender_role: AI_SENDER_ROLE, allowed_rooms: who.allowedRooms }), who.allowedRooms);
  } catch {
    r = { valid: false, why: 'ai unavailable' };
  }
  if (!r.valid && r.offCockpit) return { accepted: false, via: 'ai', replies: [offCockpitText(r.offCockpit)] };
  // AI down or a malformed answer: say so at most once per sender per hour, otherwise every chat line gets it.
  if (!r.valid) return { accepted: false, via: 'fallback', replies: (await store.reminderDue(who.uid, now)) ? [RETRY_TEXT] : [] };
  if (!r.isNotice) return { accepted: false, via: 'ai', replies: [] };
  const problem = textProblem(text);
  if (problem) return { accepted: false, via: 'rules', replies: [problem] };
  const off = offCockpitNamed(text);
  if (off) return { accepted: false, via: 'rules', replies: [offCockpitText(off)] };

  // A notice: nothing is posted yet. The caller (lib/telegram.js) starts a draft with room and time buttons
  // (lib/notice-drafts.js); the duplicate and room-cap checks run when the author taps Post.
  const kind = r.kind === 'fault' ? 'fault' : 'notice';
  return { accepted: false, via: 'ai', kind, target: null, replies: [], draft: { line: r.line, suggestedRooms: r.rooms, kind: r.kind, allowedRooms: who.allowedRooms } };
}
