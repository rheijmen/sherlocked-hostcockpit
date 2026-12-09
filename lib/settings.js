// Settings document (IP whitelist, posters, static texts), stored in Vercel Edge Config on the cockpit's
// own project under one key. OS writes it through the admin API (PUT /settings); the cockpit never calls OS.
// Read: Edge Config connection string (EDGE_CONFIG). Write: Vercel REST API (VERCEL_API_TOKEN, EDGE_CONFIG_ID,
// VERCEL_TEAM_ID). If Edge Config is unreachable or empty, the whitelist falls back to ALLOWED_IPS.
import { readEdgeConfigItem, SETTINGS_KEY } from './edge-config.js';
import { parseIpList } from './access.js';

export function defaultDoc(env = process.env) {
  return {
    version: 0, updatedAt: null, updatedBy: null,
    settings: { ipWhitelist: parseIpList(env.ALLOWED_IPS).map((ip) => ({ ip, label: '' })), posters: [] },
    staticTexts: { onCall: null, captains: {} },
  };
}

let cache = { at: 0, doc: null };

// Never throws: the page must render even when Edge Config is down.
export async function readSettings({ env = process.env, fetchImpl = fetch, maxAgeMs = 30_000, nowMs = Date.now() } = {}) {
  if (cache.doc && nowMs - cache.at < maxAgeMs) return cache.doc;
  let doc = null;
  try { doc = await readEdgeConfigItem(SETTINGS_KEY, { env, fetchImpl }); } catch { doc = null; }
  if (!doc || typeof doc !== 'object' || !doc.settings) {
    doc = cache.doc || defaultDoc(env);
  } else {
    doc.staticTexts ||= { onCall: null, captains: {} };
  }
  cache = { at: nowMs, doc };
  return doc;
}

export function clearSettingsCache() { cache = { at: 0, doc: null }; }

// Write the whole document to Edge Config (upsert of one item).
export async function writeSettingsDoc(doc, { env = process.env, fetchImpl = fetch } = {}) {
  const id = env.EDGE_CONFIG_ID;
  const token = env.VERCEL_API_TOKEN;
  if (!id || !token) throw new Error('Edge Config write not configured');
  const team = env.VERCEL_TEAM_ID ? `?teamId=${encodeURIComponent(env.VERCEL_TEAM_ID)}` : '';
  const res = await fetchImpl(`https://api.vercel.com/v1/edge-config/${encodeURIComponent(id)}/items${team}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: [{ operation: 'upsert', key: SETTINGS_KEY, value: doc }] }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Edge Config write HTTP ${res.status}`);
  cache = { at: Date.now(), doc };
}
