// Host messages via the Telegram bot (approved by Rik, 2026-12-09).
// Click a host's name on the room page, pick or type a short line; the bot sends it as a private message,
// with the room computer it came from. The bot can only write to people who started it once (/start).
// Who is who: settings.hostContacts [{ l1ndaEmployeeId, telegramUserId, name }] in Edge Config (managed in OS,
// v1.1 draft). Only rostered hosts with a contact get a clickable name.
// Guards: page is behind the IP whitelist; 1-300 characters; no phone numbers, e-mail or links;
// 20 messages per IP per hour, 6 per host per 10 minutes.
import { getKv } from './kv.js';
import { readSettings } from './settings.js';
import { recordStatus } from './status.js';
import { ROOMS, DESKS } from './rooms.js';
import { linksFor } from './hostlink.js';
import { t as tr } from './i18n.js';

const PHONE = /(?:\+|00)?\d[\d\s\-().]{7,}\d/;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const LINK = /(https?:\/\/|www\.|t\.me\/)/i;
export const MSG_LIMITS = { perIpHour: 20, perTarget10Min: 6, maxLen: 300 };

export function contactMap(settingsDoc) {
  const m = new Map();
  for (const c of settingsDoc?.settings?.hostContacts || []) {
    if (Number.isSafeInteger(c?.l1ndaEmployeeId) && Number.isSafeInteger(c?.telegramUserId)) m.set(c.l1ndaEmployeeId, c);
  }
  return m;
}

export async function sendTelegram(chatId, text, { env = process.env, fetchImpl = fetch } = {}) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) throw Object.assign(new Error('bot not configured'), { code: 'not_configured' });
  const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 403) throw Object.assign(new Error('Telegram HTTP 403'), { code: 'not_started' });
  if (!res.ok) throw new Error(`Telegram HTTP ${res.status}`);
}

export async function handleHostMessage({ employeeId, room, view, text, ip, lang = 'en' }, deps = {}) {
  const L = (k, v) => tr(k, v, lang === 'nl' ? 'nl' : 'en');
  const env = deps.env || process.env;
  const kv = deps.kv || getKv();
  const send = deps.send || sendTelegram;
  const t = String(text || '').trim().replace(/\s+/g, ' ');
  if (!t || t.length > MSG_LIMITS.maxLen) return { status: 400, message: L('mLength') };
  if (PHONE.test(t) || EMAIL.test(t) || LINK.test(t)) return { status: 400, message: L('mNoPersonal') };
  const from = ROOMS[view]?.short || DESKS[view]?.name;
  if (!from || !ROOMS[room]) return { status: 400, message: L('mUnknownRoom') };
  const id = Number(employeeId);
  const contact = contactMap(await (deps.readSettings || readSettings)({ env })).get(id)
    || (await linksFor([id], { kv }).catch(() => new Map())).get(id);
  if (!contact) return { status: 404, message: L('mNotLinked') };
  try {
    const [a, b] = await Promise.all([
      kv.incr(`msg:ip:${ip || 'unknown'}`, 3600),
      kv.incr(`msg:to:${contact.telegramUserId}`, 600),
    ]);
    if (a > MSG_LIMITS.perIpHour || b > MSG_LIMITS.perTarget10Min) return { status: 429, message: L('mRate') };
  } catch { /* store down: still allow; the page is behind the whitelist */ }
  try {
    await send(contact.telegramUserId, `Message from the ${from} computer (host cockpit), about the ${ROOMS[room].short}:\n${t}`, { env });
    recordStatus('telegram', true);
    return { status: 200, message: L('mSent', { name: contact.name || L('theHost') }) };
  } catch (e) {
    recordStatus('telegram', false, e.message);
    if (e.code === 'not_started') return { status: 409, message: L('mNotStarted') };
    if (e.code === 'not_configured') return { status: 503, message: L('mBotNotSet') };
    return { status: 502, message: L('mFailed') };
  }
}
