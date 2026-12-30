// Integration status for the admin API (contract A.7). Computed from the cockpit's own calls.
import { getKv } from './kv.js';

export const INTEGRATIONS = [
  { id: 'quinbook', label: 'Quinbook' },
  { id: 'l1nda', label: 'L1nda' },
  { id: 'voys', label: 'Voys' },
  { id: 'telegram', label: 'Telegram' },
  { id: 'make', label: 'Make' },
];

// Strip anything that could be a secret, a URL with a query, a phone number or an e-mail address.
export function sanitizeError(msg) {
  return String(msg || 'error')
    .replace(/https?:\/\/\S+/g, '<url>')
    .replace(/[^\s@]+@[^\s@]+/g, '<email>')
    .replace(/(bearer|apikey|token|secret|key)[=:\s]+\S+/gi, '$1 <redacted>')
    .replace(/\+?\d[\d\s-]{7,}\d/g, '<number>')
    .slice(0, 300);
}

export async function recordStatus(id, ok, error, { kv = getKv(), now = new Date() } = {}) {
  try {
    const key = `status:${id}`;
    const cur = (await kv.get(key)) || { lastSuccessAt: null, lastErrorAt: null, lastError: null, lastOk: null };
    const at = now.toISOString();
    const next = ok ? { ...cur, lastSuccessAt: at, lastOk: true } : { ...cur, lastErrorAt: at, lastError: sanitizeError(error), lastOk: false };
    await kv.set(key, next);
  } catch { /* status is best effort; never break the page for it */ }
}

export async function readStatuses({ kv = getKv() } = {}) {
  const rows = await kv.mget(INTEGRATIONS.map((i) => `status:${i.id}`)).catch(() => INTEGRATIONS.map(() => null));
  return INTEGRATIONS.map((i, n) => {
    const s = rows[n];
    return {
      id: i.id, label: i.label,
      state: !s || s.lastOk == null ? 'unknown' : s.lastOk ? 'ok' : 'failing',
      lastSuccessAt: s?.lastSuccessAt ?? null,
      lastErrorAt: s?.lastErrorAt ?? null,
      lastError: s?.lastError ?? null,
    };
  });
}
