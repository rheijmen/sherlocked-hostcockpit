// Spike test 5: allow only whitelisted IPs. Throwaway.
// ALLOWED_IPS is a comma-separated list in the Vercel env vars (never in git).
import { ipAddress, next } from '@vercel/functions';

export const config = { matcher: '/:path*' };

export default function middleware(request) {
  const ip = ipAddress(request) || '';
  const allowed = (process.env.ALLOWED_IPS || '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  if (allowed.includes(ip)) return next();
  return new Response(
    `<!doctype html><meta charset="utf-8"><title>Geen toegang</title>
<body style="font-family:system-ui;padding:2rem">
<h1>Geen toegang</h1><p>Dit adres staat niet op de lijst.</p>
<p>Jouw IP: <code>${ip.replace(/[^0-9a-fA-F:.]/g, '')}</code></p></body>`,
    { status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  );
}
