// GET /login: the same page a blocked visitor sees. POST /api/login: "Ben je admin?" e-mail request.
// Replaces the shared admin password (removed 2026-12-09); see lib/access-request.js.
import { renderBlockedPage } from '../lib/blocked.js';
import { clientIp } from '../lib/http.js';
import { handleAccessRequest } from '../lib/access-request.js';

export async function GET(request) {
  return renderBlockedPage({ ip: clientIp(request), status: 200 });
}

export async function POST(request) {
  const ip = clientIp(request);
  const form = await request.formData().catch(() => null);
  const r = await handleAccessRequest({ email: form?.get('email'), ip });
  return renderBlockedPage({ ip, message: r.message, status: r.status === 400 ? 400 : 200 });
}
