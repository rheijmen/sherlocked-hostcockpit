// Mail seam. Resend (same provider as Sherlocked OS): RESEND_API_KEY, sender MAIL_FROM (FEEDBACK_FROM as
// fallback). Nothing hard-coded. Swap the provider here only.
export async function sendMail({ to, subject, text }, { env = process.env, fetchImpl = fetch } = {}) {
  const key = env.RESEND_API_KEY;
  const from = env.MAIL_FROM || env.FEEDBACK_FROM;
  const list = (Array.isArray(to) ? to : String(to || '').split(',')).map((s) => s.trim()).filter(Boolean);
  if (!key || !from || !list.length) throw Object.assign(new Error('mail not configured'), { code: 'not_configured' });
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: list, subject, text }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`mail HTTP ${res.status}`);
}
