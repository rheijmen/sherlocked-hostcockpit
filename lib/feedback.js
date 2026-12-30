// Host feedback (approved by Rik 2026-12-09): free text, room filled in by the page. Name required and an
// optional "I would like a reply" box (decision 43, Rik 2026-12-20). Nothing stored but the rate counter.
// No customer data: phone numbers and e-mail addresses are refused. Max 5 per IP per hour.
import { ROOMS, DESKS } from './rooms.js';
import { getKv } from './kv.js';
import { sendMail } from './mailer.js';
import { t as tr } from './i18n.js';

const PHONE = /(?:\+|00)?\d[\d\s\-().]{7,}\d/;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;

export async function handleFeedback({ text, name, wantsReply = false, view, ip, lang = 'en' }, { kv = getKv(), send = sendMail, env = process.env } = {}) {
  const L = (k) => tr(k, {}, lang === 'nl' ? 'nl' : 'en');
  const t = String(text || '').trim();
  const n = String(name || '').trim();
  const reply = wantsReply === true;
  const where = ROOMS[view]?.name || DESKS[view]?.name;
  if (!where) return { status: 400, message: L('fbUnknownRoom') };
  if (n.length < 2 || n.length > 40) return { status: 400, message: L('fbName') };
  if (t.length < 3 || t.length > 1000) return { status: 400, message: L('fbLength') };
  if (PHONE.test(t) || EMAIL.test(t) || PHONE.test(n) || EMAIL.test(n)) {
    return { status: 400, message: L('fbNoPersonal') };
  }
  const count = await kv.incr(`fb:${ip || 'unknown'}`, 3600).catch(() => 0);
  if (count > 5) return { status: 429, message: L('fbRate') };
  try {
    await send({ to: env.FEEDBACK_TO, subject: `Host cockpit feedback: ${where}${reply ? ' (reactie gevraagd)' : ''}`, text: `Kamer: ${where}\nVan: ${n}\nWil een reactie: ${reply ? 'ja' : 'nee'}\n\n${t}\n` }, { env });
  } catch (e) {
    if (e.code === 'not_configured') return { status: 503, message: L('fbNotSet') };
    return { status: 502, message: L('fbFailed') };
  }
  return { status: 200, message: L('fbThanks') };
}
