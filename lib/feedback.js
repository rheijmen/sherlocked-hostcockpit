// Host feedback (approved by Rik 2026-12-09): free text, room filled in by the page, optional name.
// No customer data: phone numbers and e-mail addresses are refused. Max 5 per IP per hour.
import { ROOMS, DESKS } from './rooms.js';
import { getKv } from './kv.js';
import { sendMail } from './mailer.js';

const PHONE = /(?:\+|00)?\d[\d\s\-().]{7,}\d/;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;

export async function handleFeedback({ text, name, view, ip }, { kv = getKv(), send = sendMail, env = process.env } = {}) {
  const t = String(text || '').trim();
  const n = String(name || '').trim().slice(0, 40);
  const where = ROOMS[view]?.name || DESKS[view]?.name;
  if (!where) return { status: 400, message: 'Onbekende kamer.' };
  if (t.length < 3 || t.length > 1000) return { status: 400, message: 'Schrijf tussen 3 en 1000 tekens.' };
  if (PHONE.test(t) || EMAIL.test(t) || PHONE.test(n) || EMAIL.test(n)) {
    return { status: 400, message: 'Geen telefoonnummers of e-mailadressen in feedback (privacy). Haal ze weg en probeer opnieuw.' };
  }
  const count = await kv.incr(`fb:${ip || 'unknown'}`, 3600).catch(() => 0);
  if (count > 5) return { status: 429, message: 'Even wachten: maximaal 5 berichten per uur.' };
  try {
    await send({ to: env.FEEDBACK_TO, subject: `Host cockpit feedback: ${where}`, text: `Kamer: ${where}\nVan: ${n || '(geen naam)'}\n\n${t}\n` }, { env });
  } catch (e) {
    if (e.code === 'not_configured') return { status: 503, message: 'Feedback is nog niet ingesteld. Geef het even door aan Marcello.' };
    return { status: 502, message: 'Versturen mislukt. Probeer het later opnieuw.' };
  }
  return { status: 200, message: 'Bedankt, je feedback is verstuurd.' };
}
