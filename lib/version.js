// Which version a room PC runs (Rik, 2026-12-11): short commit sha plus the last 8 characters of the Vercel
// deployment id, from Vercel's system env (VERCEL_GIT_COMMIT_SHA, VERCEL_DEPLOYMENT_ID). "dev" when unset.
export function versionLabel(env = process.env) {
  const sha = String(env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7);
  const dpl = String(env.VERCEL_DEPLOYMENT_ID || '').replace(/^dpl_/, '').slice(-8);
  return [sha, dpl].filter(Boolean).join(' · ') || 'dev';
}
