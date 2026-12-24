// Small key-value store with per-key expiry.
// Production: Upstash Redis over its REST API (env KV_REST_API_URL + KV_REST_API_TOKEN, which the
// Vercel Marketplace integration sets; UPSTASH_REDIS_REST_* names also accepted).
// Without those env vars: in-memory per server instance. Fine for tests and local runs, NOT for
// production (instances come and go, so notices would flicker).
// Only short-lived data goes here: notices (max 14 days for faults, 48 h otherwise), idempotency
// records (24 h), replay guard (10 min), rate counters, integration status. No bookings.

function restConfig(env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ''), token } : null;
}

export function createRestKv({ url, token, fetchImpl = fetch }) {
  async function cmd(...args) {
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(3000),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) throw new Error(`KV ${args[0]} failed (HTTP ${res.status})`);
    return j.result;
  }
  return {
    kind: 'redis',
    async get(key) { const v = await cmd('GET', key); return v == null ? null : JSON.parse(v); },
    async set(key, value, { ttlSec, nx } = {}) {
      const args = ['SET', key, JSON.stringify(value)];
      if (ttlSec) args.push('EX', String(Math.max(1, Math.ceil(ttlSec))));
      if (nx) args.push('NX');
      return (await cmd(...args)) === 'OK';
    },
    async del(key) { await cmd('DEL', key); },
    async incr(key, ttlSec) {
      const n = await cmd('INCR', key);
      if (n === 1 && ttlSec) await cmd('EXPIRE', key, String(ttlSec));
      return n;
    },
    async zadd(key, score, member) { await cmd('ZADD', key, String(score), member); },
    async zrange(key) { return (await cmd('ZRANGE', key, '0', '-1')) || []; },
    async zrem(key, member) { await cmd('ZREM', key, member); },
    async mget(keys) {
      if (!keys.length) return [];
      return ((await cmd('MGET', ...keys)) || []).map((v) => (v == null ? null : JSON.parse(v)));
    },
  };
}

export function createMemoryKv({ now = () => Date.now() } = {}) {
  const m = new Map(); // key -> { v, exp }
  const z = new Map(); // key -> Map(member -> score)
  const live = (k) => { const e = m.get(k); if (!e) return null; if (e.exp && e.exp <= now()) { m.delete(k); return null; } return e; };
  return {
    kind: 'memory',
    async get(k) { const e = live(k); return e ? structuredClone(e.v) : null; },
    async set(k, v, { ttlSec, nx } = {}) {
      if (nx && live(k)) return false;
      m.set(k, { v: structuredClone(v), exp: ttlSec ? now() + ttlSec * 1000 : 0 });
      return true;
    },
    async del(k) { m.delete(k); },
    async incr(k, ttlSec) {
      const e = live(k);
      const n = (e ? e.v : 0) + 1;
      m.set(k, { v: n, exp: e ? e.exp : (ttlSec ? now() + ttlSec * 1000 : 0) });
      return n;
    },
    async zadd(k, score, member) { if (!z.has(k)) z.set(k, new Map()); z.get(k).set(member, score); },
    async zrange(k) { return [...(z.get(k) || new Map()).entries()].sort((a, b) => a[1] - b[1]).map((e) => e[0]); },
    async zrem(k, member) { z.get(k)?.delete(member); },
    async mget(keys) { return keys.map((k) => { const e = live(k); return e ? structuredClone(e.v) : null; }); },
  };
}

let shared = null;
export function getKv(env = process.env) {
  if (!shared) {
    const rc = restConfig(env);
    shared = rc ? createRestKv(rc) : createMemoryKv();
  }
  return shared;
}

// For tests.
export function setKv(kv) { shared = kv; }
