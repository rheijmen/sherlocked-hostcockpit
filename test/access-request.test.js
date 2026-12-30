import test from 'node:test';
import assert from 'node:assert/strict';
import { handleAccessRequest, redeemToken, NEUTRAL, WRONG_DOMAIN, normaliseEmail, accessLists } from '../lib/access-request.js';
import { createMemoryKv } from '../lib/kv.js';
import { renderBlockedPage } from '../lib/blocked.js';

// Fake addresses only (example.com / example.org are reserved for documentation).
const ADMIN = 'admin@example.com';
const env = { ADMIN_EMAILS: 'Admin@Example.com', COCKPIT_BASE_URL: 'https://cockpit.example.org', ACCESS_MAIL_DOMAINS: 'example.com' };

function setup(extra = {}) {
  let now = Date.parse('2026-12-09T12:00:00Z');
  const kv = createMemoryKv({ now: () => now });
  const sent = [];
  const deps = { env: { ...env, ...extra }, kv, now, send: async (m) => { sent.push(m); }, readSettings: async () => ({ settings: {} }) };
  return { kv, sent, deps, tick: (ms) => { now += ms; deps.now = now; } };
}

test('same neutral answer for admin, unknown, rate-limited; admin gets a link, others do not', async () => {
  const { sent, deps } = setup();
  const r1 = await handleAccessRequest({ email: ' ADMIN@example.com ', ip: '203.0.113.7' }, deps);
  const r2 = await handleAccessRequest({ email: 'someone@example.com', ip: '203.0.113.7' }, deps);
  assert.equal(r1.message, NEUTRAL); assert.equal(r2.message, NEUTRAL);
  assert.equal(sent[0].to, ADMIN);
  assert.match(sent[0].text, /https:\/\/cockpit\.example\.org\/login\/verify\?t=[A-Za-z0-9_-]{40,}/);
  assert.match(sent[0].text, /BEURS > Host Cockpit, tab "IP whitelisting"/);
  assert.match(sent[0].text, /203\.0\.113\.7/);
  assert.equal(sent[1].to, 'someone@example.com');
  assert.ok(!/http|verify|admin@/i.test(sent[1].text), 'no link and no admin names in the other mail');
  assert.equal((await handleAccessRequest({ email: 'not-an-address', ip: 'x' }, deps)).status, 400);
});

test('rate limits: 3 per address per hour, 10 per IP per hour; still neutral, no mail', async () => {
  const { sent, deps, tick } = setup();
  for (let i = 0; i < 5; i++) await handleAccessRequest({ email: 'someone@example.com', ip: `203.0.113.${i}` }, deps);
  assert.equal(sent.length, 3);
  for (let i = 0; i < 12; i++) await handleAccessRequest({ email: `p${i}@example.com`, ip: '198.51.100.9' }, deps);
  assert.equal(sent.length, 3 + 10);
  const r = await handleAccessRequest({ email: 'p99@example.com', ip: '198.51.100.9' }, deps);
  assert.equal(r.message, NEUTRAL);
  tick(3601e3);
  await handleAccessRequest({ email: 'someone@example.com', ip: '203.0.113.50' }, deps);
  assert.equal(sent.length, 14, 'limits reset after an hour');
});

test('domains: default sherlocked.nl only, exact match, direct answer and no mail otherwise', async () => {
  assert.deepEqual(accessLists({ settings: {} }, {}).allowedDomains, ['sherlocked.nl']);
  const { sent, deps } = setup();
  for (const email of ['x@example.org', 'x@sub.example.com', 'x@example.com.evil.test', 'x@example.co']) {
    const r = await handleAccessRequest({ email, ip: '1' }, deps);
    assert.equal(r.status, 400, email); assert.equal(r.message, WRONG_DOMAIN);
  }
  assert.equal(sent.length, 0);
  const d = setup({ ACCESS_MAIL_DOMAINS: '', ADMIN_EMAILS: 'beheer@example.com' });
  assert.equal((await handleAccessRequest({ email: 'beheer@example.com', ip: '1' }, d.deps)).message, WRONG_DOMAIN, 'admins outside the domain get no mail either');
  assert.equal(d.sent.length, 0);
  await handleAccessRequest({ email: 'y@example.com', ip: '2' }, deps);
  await handleAccessRequest({ email: ADMIN, ip: '3' }, deps);
  assert.deepEqual(sent.map((m) => m.to), ['y@example.com', ADMIN]);
});

test('settings list wins over env; token is single use, expires after 15 min, stored hashed', async () => {
  assert.deepEqual(accessLists({ settings: { adminEmails: ['os@example.com'] } }, env).admins, ['os@example.com']);
  assert.deepEqual(accessLists({ settings: { adminEmails: [] } }, env).admins, [ADMIN], 'empty list in settings falls back to env');
  const { sent, deps, kv, tick } = setup();
  await handleAccessRequest({ email: ADMIN, ip: '203.0.113.7' }, deps);
  const token = sent[0].text.match(/t=([A-Za-z0-9_-]+)/)[1];
  assert.equal(await kv.get(`acc:tok:${token}`), null, 'raw token is not a key');
  const rec = await redeemToken(token, { kv });
  assert.equal(rec.email, ADMIN);
  assert.equal(await redeemToken(token, { kv }), null, 'second use fails');
  await handleAccessRequest({ email: ADMIN, ip: '203.0.113.7' }, deps);
  const t2 = sent[1].text.match(/t=([A-Za-z0-9_-]+)/)[1];
  tick(15 * 60e3 + 1);
  assert.equal(await redeemToken(t2, { kv }), null, 'expired');
  assert.equal(await redeemToken('short', { kv }), null);
});

test('mail failure and store failure still give the neutral answer', async () => {
  const { deps } = setup();
  const r = await handleAccessRequest({ email: ADMIN, ip: '1' }, { ...deps, send: async () => { throw new Error('down'); } });
  assert.equal(r.message, NEUTRAL);
  const broken = { incr: async () => { throw new Error('kv down'); } };
  assert.equal((await handleAccessRequest({ email: ADMIN, ip: '1' }, { ...deps, kv: broken })).sent, 'store_down');
  assert.equal(normaliseEmail('a@b'), null);
});

test('blocked page: OS look, IP shown, form posts to /api/login, message escaped', async () => {
  const res = renderBlockedPage({ ip: '203.0.113.7</>"', message: '<b>x</b>' });
  const html = await res.text();
  assert.equal(res.status, 403);
  assert.ok(html.includes('Geen toegang') && html.includes('Dit adres staat niet op de lijst.'));
  assert.ok(html.includes('<code>203.0.113.7</code>'));
  assert.ok(html.includes('action="/api/login"') && html.includes('Ben je admin? Vul je e-mailadres in.'));
  assert.ok(html.includes('/brand/sherlocked-os-logo@288.png'));
  assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
});
