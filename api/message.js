// POST from the message dialog on a room page. Behind the IP whitelist like the page itself.
import { json, clientIp } from '../lib/http.js';
import { handleHostMessage } from '../lib/messages.js';

export async function POST(request) {
  const b = await request.json().catch(() => ({}));
  const r = await handleHostMessage({ employeeId: b.employeeId, room: b.room, view: b.view, text: b.text, ip: clientIp(request), lang: b.lang });
  return json({ message: r.message }, r.status);
}
