// Telegram webhook handling for the hostdesk bot. One bot, one webhook: this route serves both the
// host self-link (/start <code>, /unlink, /link; Dutch /ontkoppel, /koppel as aliases) and, later, the notices pipeline (seam below).
import { safeEqual } from './access.js';
import { redeemLinkCode, unlink } from './hostlink.js';
import { sendTelegram } from './messages.js';
import { recordStatus } from './status.js';
import { readSettings } from './settings.js';
import { processUpdate, callMake } from './notice-bot.js';
import { createKvNoticeStore, noticeBotConfig } from './notice-bot-store.js';

// The AI step: Make webhook (NOTICES_AI_WEBHOOK_URL + key header). Without a URL every call fails, so
// room commands post the original text and plain words get the retry message; the bar never needs the AI.
export function makeAi(env = process.env, { fetchImpl = fetch } = {}) {
  return async (payload) => {
    if (!env.NOTICES_AI_WEBHOOK_URL) throw new Error('ai not configured');
    try {
      const r = await callMake(payload, { url: env.NOTICES_AI_WEBHOOK_URL, apiKey: env.NOTICES_AI_WEBHOOK_KEY || '', fetchImpl });
      recordStatus('make', true).catch(() => {});
      return r;
    } catch (e) { recordStatus('make', false, e.message).catch(() => {}); throw e; }
  };
}

// Notices pipeline: everything that is not a private link command. Inactive (returns null) until
// TELEGRAM_ALLOWED_CHAT_ID is set, so nothing reaches the notices bar before Rik switches it on.
export async function handleNoticeUpdate(update, { env = process.env, send = sendTelegram, deps = {} } = {}) {
  const msg = update?.message || update?.edited_message;
  if (!msg?.chat) return null;
  const config = deps.config || noticeBotConfig(deps.settings || await readSettings({ env }), env);
  if (!config.allowedChatId) {
    // Activation help: show which group talks to the bot, so its id can be set. No text, names or user ids.
    if (['group', 'supergroup'].includes(msg.chat.type)) console.log(JSON.stringify({ integration: 'telegram', step: 'unbound-chat', chatId: msg.chat.id, chatType: msg.chat.type }));
    return null;
  }
  if (['group', 'supergroup'].includes(msg.chat.type) && msg.chat.id !== config.allowedChatId) {
    // Another group (e.g. the same group after an upgrade to a supergroup gets a new -100… id): log only the id.
    console.log(JSON.stringify({ integration: 'telegram', step: 'unbound-chat', chatId: msg.chat.id, chatType: msg.chat.type }));
  }
  const store = deps.store || createKvNoticeStore(deps.kv ? { kv: deps.kv } : {});
  const out = await processUpdate(update, { config, store, ai: deps.ai || makeAi(env) });
  if (out?.accepted) console.log(JSON.stringify({ integration: 'telegram', step: 'accepted', via: out.via, kind: out.kind, target: out.target }));
  for (const text of out.replies) {
    try { await send(msg.chat.id, text, { env }); recordStatus('telegram', true).catch(() => {}); }
    catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
  }
  return out;
}

export async function handleTelegramUpdate(update, { env = process.env, send = sendTelegram, deps = {} } = {}) {
  const msg = update?.message;
  const notices = () => handleNoticeUpdate(update, { env, send, deps });
  if (!msg || typeof msg.text !== 'string' || !msg.from) return notices();
  const isPrivate = msg.chat?.type === 'private';
  const m = msg.text.trim().match(/^\/(start|koppel|link|ontkoppel|unlink)(?:@\w+)?(?:\s+(\S+))?/i);
  if (!isPrivate || !m) return notices();
  const cmd = { ontkoppel: 'unlink', koppel: 'link' }[m[1].toLowerCase()] || m[1].toLowerCase(); // Dutch names: silent aliases
  let reply;
  if (cmd === 'start' && m[2]) reply = (await redeemLinkCode(m[2], msg.from, deps))?.reply || 'Unknown code.';
  else if (cmd === 'unlink') reply = await unlink(msg.from, deps);
  else reply = 'To link: open the host cockpit, tap your own name and scan the QR code with this phone. Then tap Start here.';
  try { await send(msg.chat.id, reply, { env }); recordStatus('telegram', true); } catch (e) { recordStatus('telegram', false, e.message); }
  return reply;
}

export function webhookAuthorised(request, env = process.env) {
  const secret = env.TELEGRAM_WEBHOOK_SECRET || env.NOTICES_WEBHOOK_SECRET || '';
  return secret.length >= 16 && safeEqual(request.headers.get('x-telegram-bot-api-secret-token') || '', secret);
}
