// Settings document (IP whitelist, posters, static texts), stored in Vercel Edge Config on the cockpit's
// own project under one key. OS writes it through the admin API (PUT /settings); the cockpit never calls OS.
// Read: Edge Config connection string (EDGE_CONFIG). Write: Vercel REST API (VERCEL_API_TOKEN, EDGE_CONFIG_ID,
// VERCEL_TEAM_ID). If Edge Config is unreachable or empty, the whitelist falls back to ALLOWED_IPS.
import { readEdgeConfigItem, SETTINGS_KEY } from './edge-config.js';
import { parseIpList } from './access.js';
import { getKv } from './kv.js';

const LATEST = 'settings:latest'; // the last document this cockpit wrote, for reads right after a write

export function defaultDoc(env = process.env) {
  return {
    version: 0, updatedAt: null, updatedBy: null,
    settings: { ipWhitelist: parseIpList(env.ALLOWED_IPS).map((ip) => ({ ip, label: '' })), posters: [] },
    staticTexts: { onCall: null, captains: {} },
  };
}

let cache = { at: 0, doc: null };

// Never throws: the page must render even when Edge Config is down.
export async function readSettings({ env = process.env, fetchImpl = fetch, maxAgeMs = 30_000, nowMs = Date.now(), kv = null } = {}) {
  if (cache.doc && nowMs - cache.at < maxAgeMs) return cache.doc;
  let doc = null;
  try { doc = await readEdgeConfigItem(SETTINGS_KEY, { env, fetchImpl }); } catch { doc = null; }
  // A fresh read (admin API) right after a write can still see the previous version while Edge Config
  // propagates; take the newer of what Edge Config returns and what this cockpit last wrote (any instance).
  if (maxAgeMs === 0) {
    const latest = await (kv || getKv(env)).get(LATEST).catch(() => null);
    const local = cache.doc;
    for (const cand of [latest, local]) {
      if (cand && cand.settings && (!doc || !doc.settings || (cand.version || 0) > (doc.version || 0))) doc = cand;
    }
  }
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
export async function writeSettingsDoc(doc, opts = {}) {
  await writeEdgeItem(SETTINGS_KEY, doc, opts);
  cache = { at: Date.now(), doc };
  await (opts.kv || getKv(opts.env || process.env)).set(LATEST, doc, { ttlSec: 300 }).catch(() => {});
}

// Upsert one Edge Config item through the Vercel REST API (settings, game messages).
export async function writeEdgeItem(key, value, { env = process.env, fetchImpl = fetch, waitMs = 600 } = {}) {
  const id = env.EDGE_CONFIG_ID;
  const token = env.VERCEL_API_TOKEN;
  if (!id || !token) throw Object.assign(new Error('Edge Config write not configured'), { code: 'edge_config_write', status: 0 });
  const team = env.VERCEL_TEAM_ID ? `?teamId=${encodeURIComponent(env.VERCEL_TEAM_ID)}` : '';
  // One retry for a refused or failed write (rate limit, 5xx, network), with a short backoff.
  let status = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchImpl(`https://api.vercel.com/v1/edge-config/${encodeURIComponent(id)}/items${team}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [{ operation: 'upsert', key, value }] }),
        signal: AbortSignal.timeout(8000),
      });
      status = res.status;
      if (res.ok) return;
      if (status !== 429 && status < 500) break; // a 4xx other than 429 will not get better
      const ra = Number(res.headers?.get?.('retry-after'));
      if (attempt === 0) await new Promise((r) => setTimeout(r, Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 2000) : waitMs));
    } catch (e) {
      status = 0;
      if (attempt === 0) await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw Object.assign(new Error(`Edge Config write HTTP ${status || 'network error'}`), { code: 'edge_config_write', status });
}
