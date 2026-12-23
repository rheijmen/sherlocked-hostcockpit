// Google reviews of our own Business Profile: the ONLY file that talks to Google. Read only: it sends GET to the
// reviews list and nothing else (the Google permission would also allow replying; we never do).
// API: Google My Business v4.9. Google's newer Reviews API is alpha ("don't use in production", checked 2026-12-23);
// when it becomes stable, only this file changes.
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const BASE = 'https://mybusiness.googleapis.com/v4';
const LOCATION = /^accounts\/\d+\/locations\/\d+$/;
const STARS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export function googleConfig(env = process.env) {
  const c = {
    clientId: env.GOOGLE_REVIEWS_CLIENT_ID, clientSecret: env.GOOGLE_REVIEWS_CLIENT_SECRET,
    refreshToken: env.GOOGLE_REVIEWS_REFRESH_TOKEN, location: String(env.GOOGLE_REVIEWS_LOCATION || '').trim(),
  };
  return c.clientId && c.clientSecret && c.refreshToken && LOCATION.test(c.location) ? c : null;
}

let token = null; // { value, until, key }: short-lived access token, per server instance only

async function accessToken(c, fetchImpl, now) {
  if (token && token.key === c.refreshToken && token.until > now) return token.value;
  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' }).toString(),
    signal: AbortSignal.timeout(8000),
  });
  const j = await res.json().catch(() => ({}));
  // Only Google's short error code (such as invalid_grant: the login expired or was withdrawn), never the body.
  if (!res.ok || !j.access_token) throw new Error(`Google login failed (HTTP ${res.status}${/^[a-z_]+$/.test(j.error || '') ? ` ${j.error}` : ''})`);
  token = { value: j.access_token, key: c.refreshToken, until: now + (Number(j.expires_in) || 3600) * 1000 - 120e3 };
  return token.value;
}

// The 50 most recently updated reviews in one call, plus Google's own average and total.
export async function fetchGoogleReviews({ config = googleConfig(), fetchImpl = fetch, now = Date.now() } = {}) {
  if (!config) throw new Error('Google reviews not configured');
  const get = async () => fetchImpl(`${BASE}/${config.location}/reviews?pageSize=50&orderBy=updateTime%20desc`, {
    headers: { Authorization: `Bearer ${await accessToken(config, fetchImpl, now)}` }, signal: AbortSignal.timeout(8000),
  });
  let res = await get();
  if (res.status === 401) { token = null; res = await get(); }
  if (!res.ok) throw new Error(`Google reviews failed (HTTP ${res.status})`);
  const j = await res.json();
  return {
    average: Number.isFinite(j.averageRating) ? j.averageRating : null,
    total: Number.isFinite(j.totalReviewCount) ? j.totalReviewCount : null,
    reviews: (j.reviews || []).map((r) => ({
      stars: STARS[r.starRating] || 0, text: r.comment || '', createdAt: r.createTime,
      name: r.reviewer && !r.reviewer.isAnonymous ? r.reviewer.displayName || '' : '',
    })),
  };
}
