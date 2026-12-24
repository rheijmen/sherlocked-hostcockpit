// Telegram webhook handling for the hostdesk bot: the notices pipeline only. Host self-linking and
// host-to-host messages were removed for good (Rik, 2026-12-11).
import { safeEqual } from './access.js';
import { recordStatus } from './status.js';
import { readSettings } from './settings.js';
import { processUpdate, callMake } from './notice-bot.js';
import { createKvNoticeStore, noticeBotConfig } from './notice-bot-store.js';
import { handleHudsonUpdate } from './hudson-updates.js';
import { getKv } from './kv.js';
import { currentLiveView, removeLive } from './notice-live.js';
import { startDraft, applyTap, applyText, draftView, draftForReply, setDraftMessage, discardDraft } from './notice-drafts.js';

// Updates the webhook asks Telegram for (api/telegram-setup.js): taps on draft buttons come as callback_query.
export const WEBHOOK_ALLOWED_UPDATES = ['message', 'edited_message', 'callback_query'];
export const DRAFT_SEND_FAILED_TEXT = 'Could not show the buttons. Try again, or use a room command like /vault text.';

async function callTelegram(method, body, { env = process.env, fetchImpl = fetch } = {}) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) throw Object.assign(new Error('bot not configured'), { code: 'not_configured' });
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  const j = await res.json().catch(() => ({}));
  return { res, j };
}

// Sends a message; returns the new message id (null if Telegram did not say). replyTo makes it a reply,
// replyMarkup adds inline buttons.
export async function sendTelegram(chatId, text, { env = process.env, fetchImpl = fetch, replyMarkup, replyTo } = {}) {
  const body = { chat_id: chatId, text, disable_web_page_preview: true };
  if (replyMarkup) body.reply_markup = replyMarkup;
  if (replyTo) body.reply_parameters = { message_id: replyTo, allow_sending_without_reply: true };
  const { res, j } = await callTelegram('sendMessage', body, { env, fetchImpl });
  if (!res.ok) throw new Error(`Telegram HTTP ${res.status}`);
  return j?.result?.message_id ?? null;
}

// Replaces the text (and buttons) of a bot message. No replyMarkup = the buttons go away.
// "message is not modified" (a tap that changes nothing) is not an error.
export async function editTelegram(chatId, messageId, text, { env = process.env, fetchImpl = fetch, replyMarkup } = {}) {
  const body = { chat_id: chatId, message_id: messageId, text, disable_web_page_preview: true };
  if (replyMarkup) body.reply_markup = replyMarkup;
  const { res, j } = await callTelegram('editMessageText', body, { env, fetchImpl });
  if (!res.ok && !/not modified/i.test(String(j?.description || ''))) throw new Error(`Telegram HTTP ${res.status}`);
}

// Every tap must be answered, or the button keeps spinning. text shows as a short toast.
export async function answerCallback(callbackQueryId, text = '', { env = process.env, fetchImpl = fetch } = {}) {
  const body = { callback_query_id: callbackQueryId };
  if (text) body.text = String(text).slice(0, 190);
  const { res } = await callTelegram('answerCallbackQuery', body, { env, fetchImpl });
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

const isGroup = (chat) => ['group', 'supergroup'].includes(chat?.type);
const resolveConfig = async (deps, env) => deps.config || noticeBotConfig(deps.settings || await readSettings({ env }), env);

// Taps on inline buttons. d:<draftId>:<action> is the draft flow (lib/notice-drafts.js); l:<noticeId>:rm removes a notice from the
// /live list (lib/notice-live.js). Every tap is answered, also a refused or malformed one, so the button stops spinning.
export async function handleCallback(cq, { env = process.env, edit = editTelegram, answer = answerCallback, deps = {} } = {}) {
  let toast = '';
  try {
    const config = await resolveConfig(deps, env);
    const chatId = cq?.message?.chat?.id;
    const messageId = cq?.message?.message_id;
    if (!config.allowedChatId || chatId !== config.allowedChatId || cq?.from?.is_bot) return null;
    const data = String(cq.data || '');
    const lm = data.match(/^l:([A-Za-z0-9_]{1,40}):rm$/);
    if (lm) {
      const kv = deps.kv || getKv();
      const now = deps.now ?? Date.now();
      const r = await removeLive(lm[1], cq.from?.id, { kv, now });
      toast = r.removed ? 'Removed.' : 'Already removed.';
      const view = await currentLiveView({ kv, now });
      try { await edit(chatId, messageId, view.text, { env, replyMarkup: view.replyMarkup || undefined }); } catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
      if (r.removed) console.log(JSON.stringify({ integration: 'telegram', step: 'removed', via: 'live' }));
      return r;
    }
    const m = data.match(/^d:([A-Za-z0-9]{8}):(.{1,40})$/);
    if (!m) return null;
    const kv = deps.kv || getKv();
    const r = await applyTap(m[1], cq.from?.id, m[2], { kv, now: deps.now ?? Date.now() });
    if (r.refused === 'not_author') toast = `Only ${r.draft.authorName} can choose here.`;
    else if (r.refused === 'done') toast = 'Already posted.'; // a double or late tap: keep the confirmation line
    else if (r.refused === 'unconfirmed') toast = 'Could not confirm. Check /live.'; // claimed, but no notice id stored
    else if (r.refused === 'expired') {
      toast = 'This draft expired. Send it again.';
      try { await edit(chatId, messageId, toast, { env }); } catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
    } else {
      toast = r.answer || '';
      try { await edit(chatId, messageId, r.view.text, { env, replyMarkup: r.view.replyMarkup || undefined }); } catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
      if (r.notice) console.log(JSON.stringify({ integration: 'telegram', step: 'accepted', via: 'draft', kind: r.notice.priority, target: r.notice.rooms.join(',') || 'all' }));
    }
    return r;
  } finally {
    try { await answer(cq?.id, toast, { env }); } catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
  }
}

// A typed start or end: a reply to the bot's draft message, by the author, while the draft is choosing a start or
// end. Anything else (another sender, a command such as /delete, another step) is left to the normal pipeline.
async function handleDraftReply(msg, { env, send, edit, kv, now }) {
  const text = typeof msg.text === 'string' ? msg.text.trim() : '';
  if (!msg.reply_to_message || !text || text.startsWith('/') || msg.from?.is_bot) return null;
  const d = await draftForReply(msg.chat.id, msg.reply_to_message.message_id, { kv, now });
  if (!d || d.authorId !== msg.from?.id || (d.step !== 'start' && d.step !== 'end')) return null;
  const r = await applyText(d.id, msg.from.id, text, { kv, now });
  if (r.refused) return null;
  if (r.answer) {
    try { await send(msg.chat.id, r.answer, { env, replyTo: msg.message_id }); } catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
    return { accepted: false, via: 'draft', replies: [r.answer] };
  }
  try { await edit(d.chatId, d.botMessageId, r.view.text, { env, replyMarkup: r.view.replyMarkup }); } catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
  return { accepted: false, via: 'draft', replies: [] };
}

// Notices pipeline. Inactive (returns null) until
// TELEGRAM_ALLOWED_CHAT_ID is set, so nothing reaches the notices bar before Rik switches it on.
export async function handleNoticeUpdate(update, { env = process.env, send = sendTelegram, edit = editTelegram, answer = answerCallback, deps = {} } = {}) {
  if (update?.callback_query) return handleCallback(update.callback_query, { env, edit, answer, deps });
  const msg = update?.message || update?.edited_message;
  if (!msg?.chat) return null;
  const config = await resolveConfig(deps, env);
  if (!config.allowedChatId) {
    // Activation help: show which group talks to the bot, so its id can be set. No text, names or user ids.
    if (isGroup(msg.chat)) console.log(JSON.stringify({ integration: 'telegram', step: 'unbound-chat', chatId: msg.chat.id, chatType: msg.chat.type }));
    return null;
  }
  if (isGroup(msg.chat) && msg.chat.id !== config.allowedChatId) {
    // Another group (e.g. the same group after an upgrade to a supergroup gets a new -100… id): log only the id.
    console.log(JSON.stringify({ integration: 'telegram', step: 'unbound-chat', chatId: msg.chat.id, chatType: msg.chat.type }));
  }
  const kv = deps.kv || getKv();
  const now = deps.now ?? Date.now();
  if (update.message && msg.chat.id === config.allowedChatId) {
    const typed = await handleDraftReply(msg, { env, send, edit, kv, now });
    if (typed) return typed;
  }
  // /live (alias /nu): the yellow bar as a list with a Remove button per notice, for any member of the allowed group.
  // Anywhere else it falls through, so a private chat gets the redirect and other chats stay ignored, like any command.
  if (update.message && msg.chat.id === config.allowedChatId && !msg.from?.is_bot && /^\/(live|nu)(@\w+)?\s*$/i.test(msg.text || '')) {
    const view = await currentLiveView({ kv, now });
    try { await send(msg.chat.id, view.text, { env, ...(view.replyMarkup ? { replyMarkup: view.replyMarkup } : {}) }); recordStatus('telegram', true).catch(() => {}); }
    catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
    return { accepted: false, via: 'live', replies: [view.text] };
  }
  const store = deps.store || createKvNoticeStore({ kv });
  // Mrs. Hudson room updates (/update, and /delete on one): lib/hudson-updates.js. Null = not ours, carry on.
  const hud = await handleHudsonUpdate(update, { config, store, env, ...(deps.kv ? { kv: deps.kv } : {}) });
  if (hud) {
    if (hud.accepted) console.log(JSON.stringify({ integration: 'telegram', step: 'accepted', via: 'hudson', kind: hud.kind, target: hud.target }));
    for (const text of hud.replies) { try { await send(msg.chat.id, text, { env }); } catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); } }
    return hud;
  }
  const out = await processUpdate(update, { config, store, ai: deps.ai || makeAi(env), now });
  if (out?.accepted) console.log(JSON.stringify({ integration: 'telegram', step: 'accepted', via: out.via, kind: out.kind, target: out.target }));
  for (const text of out.replies) {
    try { await send(msg.chat.id, text, { env }); recordStatus('telegram', true).catch(() => {}); }
    catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
  }
  if (out?.draft) {
    // Plain words the AI called a notice: start a draft and answer the author's message with the room buttons.
    const d = await startDraft({
      authorId: msg.from.id, authorName: msg.from.first_name, chatId: msg.chat.id, messageId: msg.message_id,
      line: out.draft.line, suggestedRooms: out.draft.suggestedRooms, allowedRooms: out.draft.allowedRooms, kind: out.draft.kind,
    }, { kv, now });
    const view = draftView(d, { now });
    let botMessageId;
    try {
      botMessageId = await send(msg.chat.id, view.text, { env, replyMarkup: view.replyMarkup, replyTo: msg.message_id });
      recordStatus('telegram', true).catch(() => {});
    } catch (e) {
      // The buttons never arrived: tell the author once in plain text and drop the orphan draft.
      recordStatus('telegram', false, e.message).catch(() => {});
      try { await send(msg.chat.id, DRAFT_SEND_FAILED_TEXT, { env, replyTo: msg.message_id }); } catch { /* Telegram is down: nothing more to do */ }
      try { await discardDraft(d, { kv }); } catch { /* it expires after 30 minutes anyway */ }
      out.droppedDraftId = d.id;
      return out;
    }
    // Without this link the buttons still work; only a typed time reply would not find the draft.
    try { if (botMessageId != null) await setDraftMessage(d, botMessageId, { kv, now }); } catch (e) { recordStatus('telegram', false, e.message).catch(() => {}); }
    out.draftId = d.id;
  }
  return out;
}

export async function handleTelegramUpdate(update, { env = process.env, send = sendTelegram, edit = editTelegram, answer = answerCallback, deps = {} } = {}) {
  return handleNoticeUpdate(update, { env, send, edit, answer, deps });
}

export function webhookAuthorised(request, env = process.env) {
  const secret = env.TELEGRAM_WEBHOOK_SECRET || env.NOTICES_WEBHOOK_SECRET || '';
  return secret.length >= 16 && safeEqual(request.headers.get('x-telegram-bot-api-secret-token') || '', secret);
}
