// JSON for the browser's refresh: rendered main block plus the notices bar.
// ?part=notices returns only the notices (polled every minute).
import { resolveView } from '../lib/rooms.js';
import { json } from '../lib/http.js';
import { loadModel } from '../lib/load.js';
import { renderMain, renderNotices } from '../lib/render.js';
import { noticesForRooms } from '../lib/notices.js';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const view = resolveView({ room: q.get('room'), desk: q.get('desk') });
  if (!view) return json({ error: 'unknown view' }, 404);
  if (q.get('part') === 'notices') {
    const notices = await noticesForRooms(view.rooms).catch(() => []);
    return json({ notices: renderNotices(notices) });
  }
  const model = await loadModel(view);
  return json({ html: renderMain(model), notices: renderNotices(model.notices), quinbookOk: !model.errors.quinbook });
}
