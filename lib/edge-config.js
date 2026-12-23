// Read side of Vercel Edge Config, by plain fetch (edge-safe, no SDK).
// EDGE_CONFIG is the connection string Vercel sets when the store is connected to the project:
// https://edge-config.vercel.com/<ecfg_id>?token=<read token>
export const SETTINGS_KEY = 'cockpit_settings';

export function parseConnectionString(cs) {
  try {
    const u = new URL(cs);
    const id = u.pathname.replace(/^\//, '');
    const token = u.searchParams.get('token');
    if (!id || !token) return null;
    return { id, token, base: `${u.origin}/${id}` };
  } catch { return null; }
}

// Returns the item value, null when missing, throws on network or auth failure.
export async function readEdgeConfigItem(key, { env = process.env, fetchImpl = fetch, timeoutMs = 1500 } = {}) {
  const c = parseConnectionString(env.EDGE_CONFIG || '');
  if (!c) throw new Error('EDGE_CONFIG not set');
  const res = await fetchImpl(`${c.base}/item/${encodeURIComponent(key)}?token=${encodeURIComponent(c.token)}`,
    { signal: AbortSignal.timeout(timeoutMs) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Edge Config HTTP ${res.status}`);
  return res.json();
}
