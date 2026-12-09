// Telegram webhook handling for the hostdesk bot. One bot, one webhook: this route serves both the
// host self-link (/start <code>, /ontkoppel, /koppel) and, later, the notices pipeline (seam below).
import { safeEqual } from './access.js';
import { redeemLinkCode, unlink } from './hostlink.js';
import { sendTelegram } from './messages.js';
import { recordStatus } from './status.js';

// SEAM for the notices stream: group messages and notice commands go here once that pipeline is built.
export async function handleNoticeUpdate() { return null; }

export async function handleTelegramUpdate(update, { env = process.env, send = sendTelegram, deps = {} } = {}) {
  const msg = update?.message;
  if (!msg || typeof msg.text !== 'string' || !msg.from) return handleNoticeUpdate(update);
  const isPrivate = msg.chat?.type === 'private';
  const m = msg.text.trim().match(/^\/(start|koppel|ontkoppel)(?:@\w+)?(?:\s+(\S+))?/i);
  if (!isPrivate || !m) return handleNoticeUpdate(update);
  const cmd = m[1].toLowerCase();
  let reply;
  if (cmd === 'start' && m[2]) reply = (await redeemLinkCode(m[2], msg.from, deps))?.reply || 'Onbekende code.';
  else if (cmd === 'ontkoppel') reply = await unlink(msg.from, deps);
  else reply = 'Koppelen gaat zo: open de host cockpit, tik op je eigen naam en scan de QR-code met deze telefoon. Daarna tik je hier op Start.';
  try { await send(msg.chat.id, reply, { env }); recordStatus('telegram', true); } catch (e) { recordStatus('telegram', false, e.message); }
  return reply;
}

export function webhookAuthorised(request, env = process.env) {
  const secret = env.TELEGRAM_WEBHOOK_SECRET || env.NOTICES_WEBHOOK_SECRET || '';
  return secret.length >= 16 && safeEqual(request.headers.get('x-telegram-bot-api-secret-token') || '', secret);
}
