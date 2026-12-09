// POST from a room page: make a one-time Telegram link code for a host. Behind the IP whitelist.
import { json, clientIp } from '../lib/http.js';
import { createLinkCode } from '../lib/hostlink.js';

export async function POST(request) {
  const b = await request.json().catch(() => ({}));
  const r = await createLinkCode({ employeeId: Number(b.employeeId), name: b.name, ip: clientIp(request), lang: b.lang });
  return json(r.status === 200 ? { url: r.url } : { message: r.message }, r.status);
}
