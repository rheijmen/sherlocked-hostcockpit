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
//   /storing <room|alle> <text>  fault, stays until /opgelost
//   /opgelost <room|alle>        clears faults for that target
//   /weg                         as a reply to a bot-tracked message: remove that notice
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
  const target = (t) => (t === 'alle' ? 'all' : ROOMS[t] ? t : null);

  if (cmd === 'alle' || ROOMS[cmd]) {
    if (!rest) return { action: 'ignore', reason: 'empty notice' };
    return { action: 'upsert', notice: { ...base, kind: 'notice', target: target(cmd), text: rest } };
  }
  if (cmd === 'storing') {
    const [t, ...words] = rest.split(/\s+/);
    if (!target(t?.toLowerCase()) || !words.length) return { action: 'ignore', reason: 'usage: /storing <room|alle> <text>' };
    return { action: 'upsert', notice: { ...base, kind: 'fault', target: target(t.toLowerCase()), text: words.join(' ') } };
  }
  if (cmd === 'opgelost') {
    const t = target(rest.toLowerCase());
    if (!t) return { action: 'ignore', reason: 'usage: /opgelost <room|alle>' };
    return { action: 'clearFaults', target: t };
  }
  if (cmd === 'weg' && msg.reply_to_message) {
    return { action: 'remove', id: `${msg.chat.id}:${msg.reply_to_message.message_id}` };
  }
  return { action: 'ignore', reason: `unknown command /${cmd}` };
}

// Stand-in for a key-value store with expiry (production: one key per notice with a TTL).
export function createStore(now = () => Date.now()) {
  const items = new Map();
  const expiresAt = (n) => n.postedAt + (n.kind === 'fault' ? FAULT_MAX_MS : NOTICE_TTL_MS);
  const sweep = () => { for (const [k, n] of items) if (expiresAt(n) <= now()) items.delete(k); };
  return {
    apply(result) {
      if (result.action === 'upsert') items.set(result.notice.id, result.notice);
      if (result.action === 'remove') items.delete(result.id);
      if (result.action === 'clearFaults')
        for (const [k, n] of items) if (n.kind === 'fault' && (result.target === 'all' || n.target === result.target)) items.delete(k);
    },
    forRoom(room) {
      sweep();
      return [...items.values()]
        .filter((n) => n.target === 'all' || n.target === room)
        .sort((a, b) => (a.kind === b.kind ? b.postedAt - a.postedAt : a.kind === 'fault' ? -1 : 1));
    },
    size() { sweep(); return items.size; },
  };
}

// Minimal endpoint in the shape the cockpit would have: POST /api/telegram (from Telegram or Make),
// GET /api/notices?room=vault (for the page). Secret checked on the header Telegram sends.
export function createServer({ secret, allowedChatIds = [], store = createStore() }) {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://local');
    if (req.method === 'POST' && url.pathname === '/api/telegram') {
      if (!secret || req.headers['x-telegram-bot-api-secret-token'] !== secret) { res.writeHead(401).end(); return; }
      let body = '';
      req.on('data', (c) => { body += c; if (body.length > 1e6) req.destroy(); });
      req.on('end', () => {
        let update; try { update = JSON.parse(body); } catch { res.writeHead(400).end(); return; }
        const chatId = (update.message || update.edited_message)?.chat?.id;
        if (allowedChatIds.length && !allowedChatIds.includes(chatId)) { res.writeHead(200).end('ignored'); return; }
        const result = parseUpdate(update);
        store.apply(result);
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ action: result.action }));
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
  createServer({ secret: process.env.NOTICES_WEBHOOK_SECRET }).listen(port, () => console.log(`listening on ${port}`));
}
