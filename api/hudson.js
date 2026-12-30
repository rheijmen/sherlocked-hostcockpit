// Mrs. Hudson (Beta), step 1: JSON for the panel. Behind the IP whitelist like every page route (middleware.js).
//   GET /api/hudson?view=<room>            -> { updates, roomNames }
//   GET /api/hudson?view=<room>&q=<words>  -> { results }
// Read-only, stores nothing, logs nothing a host types. Off (404) unless the feature is switched on.
// With ?demo=hudson on previews: invented data. Otherwise: stored room updates, and no cards until a source is decided.
import { resolveView, ROOMS } from '../lib/rooms.js';
import { json } from '../lib/http.js';
import { hudsonEnabled, isDemo, loadHudson, updatesFor, search, MAX_QUERY } from '../lib/hudson.js';

export async function GET(request, { env = process.env, now = Date.now(), kv } = {}) {
  const q = new URL(request.url).searchParams;
  const demo = q.get('demo');
  if (!hudsonEnabled(env, demo)) return json({ error: 'not enabled' }, 404);
  const view = resolveView({ room: q.get('view') });
  if (!view) return json({ error: 'unknown view' }, 404);
  const data = await loadHudson({ demo: isDemo(demo, env), now, kv });
  const query = q.get('q');
  if (query !== null) return json({ results: search(data.snapshot, query.slice(0, MAX_QUERY), { room: view.rooms[0] }) });
  return json({ updates: updatesFor(data.updates, view.rooms, now), roomNames: Object.fromEntries(Object.entries(ROOMS).map(([id, r]) => [id, r.name])) });
}
