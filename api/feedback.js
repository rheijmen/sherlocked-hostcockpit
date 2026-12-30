// POST from the feedback tab on a room page. Behind the IP whitelist like the page itself.
import { json, clientIp } from '../lib/http.js';
import { handleFeedback } from '../lib/feedback.js';

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const r = await handleFeedback({ text: body.text, name: body.name, wantsReply: body.wantsReply === true, view: body.view, ip: clientIp(request), lang: body.lang });
  return json({ message: r.message }, r.status);
}
