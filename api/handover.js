// Handover note between hosts (lib/handover.js). GET ?room= : the note for today and the one written today.
// POST { room, action: 'write', text, from } or { room, action: 'read' }. Behind HANDOVER_ENABLED (or the preview demo).
import { json } from '../lib/http.js';
import { demoAllowed } from '../lib/demo.js';
import { handoverEnabled, incomingNote, outgoingNote, writeNote, markRead, deleteIncoming, publicNote } from '../lib/handover.js';

const demoOf = (q) => (demoAllowed() ? q.get('demo') : null);

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const demo = demoOf(q);
  if (!handoverEnabled(process.env, demo)) return json({ error: 'off' }, 404);
  const room = q.get('room');
  const opts = { demo: demo === 'handover' };
  const [incoming, outgoing] = await Promise.all([incomingNote(room, opts), outgoingNote(room, opts)]);
  return json({ incoming: publicNote(incoming), outgoing: publicNote(outgoing) });
}

export async function POST(request) {
  const q = new URL(request.url).searchParams;
  const demo = demoOf(q);
  if (!handoverEnabled(process.env, demo)) return json({ error: 'off' }, 404);
  const raw = await request.text();
  if (raw.length > 4000) return json({ error: 'too_large' }, 413);
  let body; try { body = JSON.parse(raw); } catch { return json({ error: 'bad_json' }, 400); }
  const opts = { demo: demo === 'handover' };
  if (body.action === 'read') return json({ note: publicNote(await markRead(body.room, opts)) });
  if (body.action === 'delete') return json({ deleted: !!(await deleteIncoming(body.room, opts)) });
  if (body.action === 'write') {
    const r = await writeNote(body.room, body, opts);
    if (r.error) return json({ error: r.error, message: r.message || null }, 422);
    return json({ note: publicNote(r.note || null), deleted: !!r.deleted });
  }
  return json({ error: 'bad_action' }, 400);
}
