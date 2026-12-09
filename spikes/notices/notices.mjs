// Throwaway spike for test 6: Telegram update -> notice for the cockpit.
// No dependencies. Proves parsing, tagging, secret check and retention logic locally.
// It does NOT prove Telegram delivery or Make; see docs/streams/notices.md.
import http from 'node:http';

export const ROOMS = {
  alchemist: 'The Alchemist', architect: 'The Architect', vault: 'The Vault',
  brainfog: 'Brain Fog', timecrimes: 'Time Crimes', parlay: 'Parlay-1',
};
export const NOTICE_TTL_MS = 48 * 3600 * 1000;      // normal notices
export const FAULT_MAX_MS = 14 * 24 * 3600 * 1000;  // safety cap on faults (proposal, Rik decides)

// Commands (privacy mode stays on, so the bot only sees these):
//   /alle <text>                 notice for all rooms, 48 h
//   /<room> <text>               notice for one room, 48 h
//   /storing <room|alle> <text>  fault, stays until /solved
//   /solved <room|all>           clears faults for that target
//   /delete                      as a reply to a bot-tracked message: remove that notice (Dutch /weg, /opgelost still accepted)
export function parseUpdate(update) {
  const msg = update.message || update.edited_message;
  if (!msg || typeof msg.text !== 'string') return { action: 'ignore', reason: 'no text message' };
  const m = msg.text.trim().match(/^\/([a-z]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
  if (!m) return { action: 'ignore', reason: 'not a command' };
  const cmd = m[1].toLowerCase();
  const rest = (m[2] || '').trim();
  const base = {
    id: `${msg.chat.id}:${msg.message_id}`,
    chatId: msg.chat.id,
    author: msg.from?.first_name || 'captain',  // team member's first name only
    postedAt: msg.date * 1000,
    edited: Boolean(update.edited_message),
  };
  const target = (t) => (t === 'alle' || t === 'all' ? 'all' : ROOMS[t] ? t : null);

  if (cmd === 'alle' || ROOMS[cmd]) {
    if (!rest) return { action: 'ignore', reason: 'empty notice' };
    return { action: 'upsert', notice: { ...base, kind: 'notice', target: target(cmd), text: rest } };
  }
  if (cmd === 'storing') {
    const [t, ...words] = rest.split(/\s+/);
    if (!target(t?.toLowerCase()) || !words.length) return { action: 'ignore', reason: 'usage: /storing <room|alle> <text>' };
    return { action: 'upsert', notice: { ...base, kind: 'fault', target: target(t.toLowerCase()), text: words.join(' ') } };
  }
  if (cmd === 'solved' || cmd === 'opgelost') {   // /solved <room>; the Dutch /opgelost still works
    const t = target(rest.toLowerCase());
    if (!t) return { action: 'ignore', reason: 'usage: /solved <room|all>' };
    return { action: 'clearFaults', target: t };
  }
  if ((cmd === 'delete' || cmd === 'weg') && msg.reply_to_message) {   // /delete as a reply; the Dutch /weg still works
    return { action: 'remove', id: `${msg.chat.id}:${msg.reply_to_message.message_id}` };
  }
  return { action: 'ignore', reason: `unknown command /${cmd}` };
}


// ---- Rules and filter (run BEFORE parseUpdate result is applied) ----
// config: { allowedChatId, captainRooms: { <userId>: ['vault', ...] }, csIds: [], adminIds: [] }  (Telegram numeric ids, from env)
// Roles: captain = notices and faults for their OWN room(s) only; cs (customer service) = any room plus /alle;
// admin (management) = everything, including /solved all.
export const HELP_TEXT = [
  'Hostdesk meldingen: typ gewoon wat de host moet weten; de bot maakt er een korte regel van voor het scherm. Commando\'s werken ook:',
  '/vault tekst  (of /alchemist /architect /brainfog /timecrimes /parlay): melding voor die kamer, 48 uur (captains: alleen je eigen kamer)',
  '/alle tekst: melding voor alle kamers (klantenservice en management)',
  '/storing kamer tekst: storing, blijft staan tot /solved kamer (max 14 dagen)',
  '/delete als antwoord op je melding: haalt hem weg',
  'Regels: kort (max 200 tekens), alleen voornamen, geen telefoonnummers, e-mail of links, niet doorsturen.',
  'Privé of persoonlijk? Gebruik je eigen Telegram. Deze groep is alleen voor meldingen.',
  'Berichten hier worden door een AI-dienst gelezen om de schermregel te maken. Zet er geen klantgegevens in.',
].join('\n');
export const LIMITS = { minLen: 3, maxLen: 200, maxPerRoom: 5, dedupeMs: 10 * 60 * 1000, reminderMs: 60 * 60 * 1000 };
export const REDIRECT_TEXT = 'Dit is de hostdesk-bot. Gebruik je eigen Telegram voor privé- of persoonlijke berichten. ' +
  'Stuur hier alleen meldingen die nu relevant zijn voor jouw rol en kamer, of algemene meldingen voor alle kamers. Stuur /help voor de regels.';
const PHONE = /(?:\+|00)?\d[\d\s\-().]{7,}\d/;   // 9+ digits incl. separators
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const LINK = /(https?:\/\/|www\.|t\.me\/)/i;

// Problems with a text that the fixed rules never allow on screen (null = fine).
export function textProblem(text) {
  if (PHONE.test(text) || EMAIL.test(text)) return 'Geen telefoonnummers of e-mailadressen op het scherm (privacy). Melding niet geplaatst.';
  if (LINK.test(text)) return 'Geen links op het scherm. Melding niet geplaatst.';
  return null;
}

// Who is sending, and may they talk to the bot at all? Returns { stop: verdict } or { who }.
export function gate(msg, config, store, now = Date.now()) {
  if (!msg) return { stop: { ok: false, silent: true, reason: 'no message' } };
  if (msg.from?.is_bot) return { stop: { ok: false, silent: true, reason: 'from a bot' } };
  const uid = msg.from?.id;
  // A private chat with the bot: never stored, always redirected (at most once per sender per hour).
  if (msg.chat?.type === 'private') {
    return { stop: store.reminderDue(uid, now) ? { ok: false, reason: REDIRECT_TEXT } : { ok: false, silent: true, reason: 'reminded recently' } };
  }
  if (msg.chat?.id !== config.allowedChatId) return { stop: { ok: false, silent: true, reason: 'wrong chat' } };
  const isAdmin = config.adminIds.includes(uid);
  const isCs = (config.csIds || []).includes(uid);
  const ownRooms = (config.captainRooms || {})[uid];
  const isCaptain = Array.isArray(ownRooms) && ownRooms.length > 0;
  if (!isAdmin && !isCs && !isCaptain) return { stop: { ok: false, silent: true, reason: 'sender not on list' } };
  const role = isAdmin ? 'management' : isCs ? 'customer_service' : 'captain';
  const allowedRooms = role === 'captain' ? [...ownRooms] : [...Object.keys(ROOMS), 'all'];
  return { who: { uid, isAdmin, isCs, isCaptain, ownRooms: ownRooms || [], role, allowedRooms } };
}

export function checkRules(update, result, config, store, now = Date.now()) {
  const msg = update.message || update.edited_message;
  const g = gate(msg, config, store, now);
  if (g.stop) return g.stop;
  const { uid, isAdmin, isCs, isCaptain, ownRooms } = g.who;
  if (/^\/(help|start)(@\w+)?\s*$/i.test(msg.text || '')) return { ok: false, help: true, reason: HELP_TEXT };
  if (result.action === 'ignore') {
    // a mistyped command gets help every time; plain chat gets the redirect at most once per sender per hour
    if (/^\//.test(msg.text || '')) return { ok: false, reason: `Niet begrepen. ${result.reason}. Stuur /help.` };
    return store.reminderDue(uid, now) ? { ok: false, reason: REDIRECT_TEXT } : { ok: false, silent: true, reason: 'reminded recently' };
  }
  if (msg.forward_origin || msg.forward_date) return { ok: false, reason: 'Doorgestuurde berichten gaan niet op het scherm. Typ de melding zelf.' };
  const n = result.notice;
  if (n?.target === 'all' && !isAdmin && !isCs) return { ok: false, reason: 'Alleen klantenservice en management mogen /alle gebruiken. Kies een kamer, bv. /vault.' };
  if (result.action === 'clearFaults' && result.target === 'all' && !isAdmin) return { ok: false, reason: 'Alleen management mag alle storingen tegelijk wissen.' };
  if (isCaptain && !isAdmin && !isCs) {
    const room = n ? n.target : result.action === 'clearFaults' ? result.target : result.action === 'remove' ? store.get(result.id)?.target : null;
    if (room && room !== 'all' && !ownRooms.includes(room))
      return { ok: false, reason: `Je kunt alleen meldingen plaatsen voor je eigen kamer(s): ${ownRooms.map((r) => ROOMS[r] || r).join(', ')}.` };
  }
  if (n) {
    if (n.text.length < LIMITS.minLen) return { ok: false, reason: 'Melding is te kort.' };
    if (n.text.length > LIMITS.maxLen) return { ok: false, reason: `Melding is te lang (max ${LIMITS.maxLen} tekens). Kort hem in.` };
    const problem = textProblem(n.text);
    if (problem) return { ok: false, reason: problem };
    if (!n.edited) {
      const current = store.forRoom(n.target === 'all' ? null : n.target).filter((x) => x.target === n.target);
      if (current.some((x) => x.text.toLowerCase() === n.text.toLowerCase() && now - x.postedAt < LIMITS.dedupeMs))
        return { ok: false, reason: 'Deze melding staat er al.' };
      if (current.length >= LIMITS.maxPerRoom) return { ok: false, reason: `Er staan al ${LIMITS.maxPerRoom} meldingen voor ${n.target}. Haal er eerst een weg met /delete.` };
    }
  }
  return { ok: true, isAdmin };
}

// Short confirmation the bot sends back, so captains see at once whether it landed.
export function confirmation(result) {
  if (result.action === 'upsert') {
    const where = result.notice.target === 'all' ? 'alle kamers' : ROOMS[result.notice.target];
    return result.notice.kind === 'fault' ? `Storing op het scherm: ${where}. Blijft tot /solved.` : `Op het scherm: ${where}, 48 uur.`;
  }
  if (result.action === 'clearFaults') return 'Storing(en) gewist.';
  if (result.action === 'remove') return 'Melding weggehaald.';
  return '';
}

// Stand-in for a key-value store with expiry (production: one key per notice with a TTL).
export function createStore(now = () => Date.now()) {
  const items = new Map();
  const reminded = new Map(); // Telegram user id -> last redirect time; only kept for one hour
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
    // True (and recorded) if this sender has not had the redirect reply in the last hour.
    reminderDue(uid, at = now()) {
      for (const [k, t] of reminded) if (at - t >= LIMITS.reminderMs) reminded.delete(k);
      if (reminded.has(uid)) return false;
      reminded.set(uid, at); return true;
    },
  };
}

// Minimal endpoint in the shape the cockpit would have: POST /api/telegram (from Telegram or Make),
// GET /api/notices?room=vault (for the page). Secret checked on the header Telegram sends.
// With `processUpdate` (from ai-step.mjs) and `ai` passed in, plain words go through the AI step (13a).
export function createServer({ secret, config, store = createStore(), reply = () => {}, processUpdate = null, ai = null }) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://local');
    if (req.method === 'POST' && url.pathname === '/api/telegram') {
      if (!secret || req.headers['x-telegram-bot-api-secret-token'] !== secret) { res.writeHead(401).end(); return; }
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
      req.on('end', async () => {
        let update; try { update = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
        if (processUpdate && ai) {
          const out = await processUpdate(update, { config, store, ai });
          const m = update.message || update.edited_message;
          for (const t of out.replies) reply(m, t);
          res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ accepted: out.accepted }));
          return;
        }
        const result = parseUpdate(update);
        const verdict = checkRules(update, result, config, store);
        const msg = update.message || update.edited_message;
        if (verdict.ok) { store.apply(result); reply(msg, confirmation(result)); }
        else if (!verdict.silent) reply(msg, verdict.reason);
        // Always 200 so Telegram does not retry a message we chose to refuse.
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ accepted: verdict.ok }));
      });
      return;
    }
    if (req.method === 'GET' && url.pathname === '/api/notices') {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(store.forRoom(url.searchParams.get('room'))));
      return;
    }
    res.writeHead(404).end();
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT || 8787);
  const ids = (v) => (v || '').split(',').filter(Boolean).map(Number);
  // TELEGRAM_CAPTAIN_ROOMS format: "111:vault,alchemist;222:architect"
  const captainRooms = Object.fromEntries((process.env.TELEGRAM_CAPTAIN_ROOMS || '').split(';').filter(Boolean)
    .map((e) => { const [id, rooms] = e.split(':'); return [Number(id), (rooms || '').split(',').filter(Boolean)]; }));
  const config = { allowedChatId: Number(process.env.TELEGRAM_ALLOWED_CHAT_ID), captainRooms, csIds: ids(process.env.TELEGRAM_CS_IDS), adminIds: ids(process.env.TELEGRAM_ADMIN_IDS) };
  createServer({ secret: process.env.NOTICES_WEBHOOK_SECRET, config, reply: (m, t) => console.log('reply:', t) }).listen(port, () => console.log(`listening on ${port}`));
}
