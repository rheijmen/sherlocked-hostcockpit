import test from 'node:test';
import assert from 'node:assert/strict';
import { isExemptPath, isIpAllowed, parseIpList, makeAdminCookieValue, verifyAdminCookieValue, readCookie } from '../lib/access.js';
import { parseConnectionString, readEdgeConfigItem } from '../lib/edge-config.js';

test('exempt paths: admin API, webhooks and login only', () => {
  for (const p of ['/api/admin/v1/settings', '/api/telegram', '/api/voys/abc', '/login', '/api/login', '/login/verify', '/api/login-verify', '/brand/sherlocked-os-logo@288.png']) assert.equal(isExemptPath(p), true, p);
  for (const p of ['/', '/vault', '/api/view', '/api/administrator', '/desk/vault-architect', '/loginx', '/brand/../api/view', '/login/verify/x', '/api/feedback']) assert.equal(isExemptPath(p), false, p);
});

test('IP whitelist matching (documentation ranges only)', () => {
  const list = parseIpList(' 203.0.113.10, 2001:DB8::10 ,');
  assert.deepEqual(list, ['203.0.113.10', '2001:db8::10']);
  assert.equal(isIpAllowed('203.0.113.10', list), true);
  assert.equal(isIpAllowed('::ffff:203.0.113.10', list), true);
  assert.equal(isIpAllowed('2001:db8::10', list), true);
  assert.equal(isIpAllowed('203.0.113.11', list), false);
  assert.equal(isIpAllowed('', list), false);
  assert.equal(isIpAllowed('203.0.113.10', []), false);
});

test('admin cookie: valid, expired, tampered, wrong secret', async () => {
  const secret = 'test-secret-not-real-0123456789abcdef';
  const v = await makeAdminCookieValue(secret, 1_000);
  assert.equal(await verifyAdminCookieValue(secret, v, 2_000), true);
  assert.equal(await verifyAdminCookieValue(secret, v, 1_000 + 13 * 3600 * 1000), false);
  assert.equal(await verifyAdminCookieValue(secret, v.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')), 2_000), false);
  assert.equal(await verifyAdminCookieValue('another-secret-0123456789abcdefghij', v, 2_000), false);
  assert.equal(await verifyAdminCookieValue('', v, 2_000), false);
  assert.equal(readCookie('a=1; cockpit_admin=x.y; b=2', 'cockpit_admin'), 'x.y');
});

test('Edge Config read: connection string, 404 as null, error throws', async () => {
  assert.equal(parseConnectionString('nope'), null);
  const env = { EDGE_CONFIG: 'https://edge-config.vercel.com/ecfg_test?token=fake' };
  let seen;
  const ok = await readEdgeConfigItem('cockpit_settings', { env, fetchImpl: async (u) => { seen = u; return new Response('{"version":1}'); } });
  assert.equal(ok.version, 1);
  assert.match(seen, /^https:\/\/edge-config\.vercel\.com\/ecfg_test\/item\/cockpit_settings\?token=fake$/);
  assert.equal(await readEdgeConfigItem('x', { env, fetchImpl: async () => new Response('', { status: 404 }) }), null);
  await assert.rejects(readEdgeConfigItem('x', { env, fetchImpl: async () => new Response('', { status: 500 }) }));
  await assert.rejects(readEdgeConfigItem('x', { env: {} }));
});

test('refresh from the blocked page: safe return path, cache-only clear, rate limit', async () => {
  const { safeReturnPath, createRefreshLimiter, refreshResponse, isExemptPath } = await import('../lib/access.js');
  const { renderBlockedPage } = await import('../lib/blocked.js');
  assert.equal(safeReturnPath('/vault?lang=nl'), '/vault?lang=nl');
  for (const bad of ['//evil.test', 'https://evil.test', '/\\evil', '', null, '/refresh?to=/']) assert.equal(safeReturnPath(bad), '/');
  const r = refreshResponse(new URL('https://c.test/refresh?to=%2Fvault'), true);
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/vault');
  assert.equal(r.headers.get('clear-site-data'), '"cache"', 'only the cache: the admin cookie survives');
  assert.equal(refreshResponse(new URL('https://c.test/refresh'), false).status, 429);
  let t = 0; const ok = createRefreshLimiter({ now: () => t });
  const res = Array.from({ length: 7 }, () => ok('1.2.3.4'));
  assert.deepEqual(res, [true, true, true, true, true, true, false]);
  assert.equal(ok('5.6.7.8'), true, 'per IP');
  t = 61_000; assert.equal(ok('1.2.3.4'), true, 'window passes');
  assert.equal(isExemptPath('/refresh'), true);
  const html = await renderBlockedPage({ ip: '203.0.113.7', path: '/vault' }).text();
  assert.match(html, /<a class="retry" href="\/refresh\?to=%2Fvault">Opnieuw proberen<\/a>/);
  assert.match(html, /Jouw IP: <code>203\.0\.113\.7<\/code>/);
});

test('version label and refresh link at the foot of the page and the blocked page', async () => {
  const { versionLabel } = await import('../lib/version.js');
  assert.equal(versionLabel({ VERCEL_GIT_COMMIT_SHA: '0038e4a9dbc838c48ee68794e27a5be1b4d46d09', VERCEL_DEPLOYMENT_ID: 'dpl_7GqNpvoUoWksHt4qCNkufp482sGi' }), '0038e4a · 4fp482sGi'.replace('4fp482sGi', 'fp482sGi'));
  assert.equal(versionLabel({}), 'dev');
  const { renderBlockedPage } = await import('../lib/blocked.js');
  const html = await renderBlockedPage({ ip: '203.0.113.7', path: '/vault' }).text();
  assert.match(html, /<footer class="foot"><a href="\/refresh\?to=%2Fvault">Vernieuwen<\/a> · versie /);
  const { buildModel } = await import('../lib/view.js');
  const { renderPage } = await import('../lib/render.js');
  const { resolveView } = await import('../lib/rooms.js');
  const page = renderPage(buildModel({ view: resolveView({ room: 'vault' }), now: '2026-12-12T14:00:00', today: '2026-12-12', tomorrowDate: '2026-12-13', hour: 14, bookings: [], tomorrow: [], shifts: [], notices: [], settings: null }), 'room=vault');
  assert.match(page, /<footer class="page-foot"><a href="\/refresh" data-refresh>Refresh<\/a> · version /);
});
