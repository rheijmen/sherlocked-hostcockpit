// Telegram webhook handling for the hostdesk bot: the notices pipeline only. Host self-linking and
// host-to-host messages were removed for good (Rik, 2026-12-11).
import { safeEqual } from './access.js';
import { recordStatus } from './status.js';
import { readSettings } from './settings.js';
import { processUpdate, callMake } from './notice-bot.js';
import { createKvNoticeStore, noticeBotConfig } from './notice-bot-store.js';
import { handleHudsonUpdate } from './hudson-updates.js';

export async function sendTelegram(chatId, text, { env = process.env, fetchImpl = fetch } = {}) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) throw Object.assign(new Error('bot not configured'), { code: 'not_configured' });
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Telegram HTTP ${res.status}`);
}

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

// Notices pipeline. Inactive (returns null) until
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
  // Mrs. Hudson room updates (/update, and /delete on one): lib/hudson-updates.js. Null = not ours, carry on.
  const hud = await handleHudsonUpdate(update, { config, store, env, ...(deps.kv ? { kv: deps.kv } : {}) });
  if (hud) {
    if (hud.accepted) console.log(JSON.stringify({ integration: 'telegram', step: 'accepted', via: 'hudson', kind: hud.kind, target: hud.target }));
    for (const text of hud.replies) { try { await send(msg.chat.id, text, { env }); } catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); } }
    return hud;
  }
  const out = await processUpdate(update, { config, store, ai: deps.ai || makeAi(env) });
  if (out?.accepted) console.log(JSON.stringify({ integration: 'telegram', step: 'accepted', via: out.via, kind: out.kind, target: out.target }));
  for (const text of out.replies) {
    try { await send(msg.chat.id, text, { env }); recordStatus('telegram', true).catch(() => {}); }
    catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
  }
  return out;
}

export async function handleTelegramUpdate(update, { env = process.env, send = sendTelegram, deps = {} } = {}) {
  return handleNoticeUpdate(update, { env, send, deps });
}

export function webhookAuthorised(request, env = process.env) {
  const secret = env.TELEGRAM_WEBHOOK_SECRET || env.NOTICES_WEBHOOK_SECRET || '';
  return secret.length >= 16 && safeEqual(request.headers.get('x-telegram-bot-api-secret-token') || '', secret);
}
