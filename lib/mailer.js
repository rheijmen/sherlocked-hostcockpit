// Mail seam. Resend (same provider as Sherlocked OS): RESEND_API_KEY, sender FEEDBACK_FROM,
// recipient FEEDBACK_TO. All from env; nothing hard-coded. Swap the provider here only.
export async function sendMail({ subject, text }, { env = process.env, fetchImpl = fetch } = {}) {
  const key = env.RESEND_API_KEY;
  const from = env.FEEDBACK_FROM;
  const to = env.FEEDBACK_TO;
  if (!key || !from || !to) throw Object.assign(new Error('mail not configured'), { code: 'not_configured' });
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: to.split(',').map((s) => s.trim()).filter(Boolean), subject, text }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`mail HTTP ${res.status}`);
}
