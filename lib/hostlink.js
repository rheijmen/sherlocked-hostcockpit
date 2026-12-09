// Hosts link their own Telegram account (Rik, 2026-12-09): click your (unlinked) name on a room page,
// scan the QR with your phone, tap Start in the bot. The QR holds https://t.me/<bot>?start=<one-time code>;
// the bot webhook (/api/telegram) receives "/start <code>" with the sender's Telegram id and stores the link.
// Links live in the TTL store without expiry (staff data, not customer data). OS's settings.hostContacts wins.
import { createHash, randomBytes } from 'node:crypto';
import { getKv } from './kv.js';
import { t as tr } from './i18n.js';

export const LINK_TTL_SEC = 15 * 60;
const sha = (s) => createHash('sha256').update(s).digest('hex');

export function botUsername(env = process.env) {
  return String(env.TELEGRAM_BOT_USERNAME || 'hostdeskbot').replace(/^@/, '');
}

export async function createLinkCode({ employeeId, name, ip, lang = 'en' }, { kv = getKv(), env = process.env } = {}) {
  const L = (k) => tr(k, {}, lang === 'nl' ? 'nl' : 'en');
  if (!Number.isSafeInteger(employeeId) || employeeId <= 0) return { status: 400, message: L('lUnknown') };
  const n = await kv.incr(`hl:ip:${ip || 'unknown'}`, 3600).catch(() => 0);
  if (n > 20) return { status: 429, message: L('lRate') };
  const code = randomBytes(18).toString('base64url'); // 24 chars, fits Telegram's 64-char start parameter
  await kv.set(`hl:code:${sha(code)}`, { employeeId, name: String(name || '').slice(0, 40) }, { ttlSec: LINK_TTL_SEC });
  return { status: 200, url: `https://t.me/${botUsername(env)}?start=${code}` };
}

// Called by the webhook for "/start <code>". Returns the reply text for the bot.
export async function redeemLinkCode(code, from, { kv = getKv(), now = Date.now() } = {}) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(code || '')) || !Number.isSafeInteger(from?.id)) return null;
  const key = `hl:code:${sha(code)}`;
  const rec = await kv.get(key);
  if (!rec) return { ok: false, reply: 'This link code has expired or was already used. Tap your name in the cockpit again for a new code.' };
  await kv.del(key);
  const prev = await kv.get(`hl:tg:${from.id}`);
  if (prev && prev !== rec.employeeId) await kv.del(`hl:emp:${prev}`);
  await kv.set(`hl:emp:${rec.employeeId}`, { telegramUserId: from.id, name: rec.name, linkedAt: new Date(now).toISOString() });
  await kv.set(`hl:tg:${from.id}`, rec.employeeId);
  return { ok: true, reply: `Done: you are linked as ${rec.name || 'host'}. Messages from the host cockpit will arrive here. Send /unlink to stop.` };
}

export async function unlink(from, { kv = getKv() } = {}) {
  const emp = await kv.get(`hl:tg:${from.id}`);
  if (!emp) return 'You were not linked.';
  await kv.del(`hl:emp:${emp}`);
  await kv.del(`hl:tg:${from.id}`);
  return 'You are unlinked. You will no longer get messages from the host cockpit.';
}

// Links for these L1nda employee ids, as Map(employeeId -> { telegramUserId, name }).
export async function linksFor(employeeIds, { kv = getKv() } = {}) {
  const ids = [...new Set(employeeIds.filter((x) => Number.isSafeInteger(x)))];
  const out = new Map();
  if (!ids.length) return out;
  const recs = await kv.mget(ids.map((id) => `hl:emp:${id}`)).catch(() => []);
  ids.forEach((id, i) => { if (recs[i]?.telegramUserId) out.set(id, { l1ndaEmployeeId: id, ...recs[i] }); });
  return out;
}
