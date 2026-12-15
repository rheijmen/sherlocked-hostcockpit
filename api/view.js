// JSON for the browser's refresh: rendered main block plus the notices bar.
// ?part=notices returns only the notices (polled every minute).
import { resolveView } from '../lib/rooms.js';
import { json } from '../lib/http.js';
import { loadModel, loadHotline } from '../lib/load.js';
import { renderMain, renderNotices, renderHotline } from '../lib/render.js';
import { noticesForRooms } from '../lib/notices.js';
import { readSettings } from '../lib/settings.js';
import { pickLang } from '../lib/i18n.js';
import { demoAllowed, demoDeps } from '../lib/demo.js';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const view = resolveView({ room: q.get('room'), desk: q.get('desk') });
  if (!view) return json({ error: 'unknown view' }, 404);
  const deps = await demoDeps(demoAllowed() ? q.get('demo') : null); // previews only; production ignores ?demo=
  if (q.get('part') === 'notices') {
    const notices = await (deps.notices || noticesForRooms)(view.rooms).catch(() => []);
    const settings = await readSettings();
    return json({ notices: renderNotices(notices, pickLang(q.get('lang'), settings?.staticTexts?.language, process.env.COCKPIT_LANG)) });
  }
  if (q.get('part') === 'hotline') {
    const m = await loadHotline(view, { lang: q.get('lang'), scope: q.get('scope') === 'near' ? 'near' : 'wide' }).catch(() => null);
    return json({ hotline: m ? renderHotline(m) : null });
  }
  const model = await loadModel(view, { lang: q.get('lang'), deps });
  return json({ html: renderMain(model), notices: renderNotices(model.notices, model.lang), quinbookOk: !model.errors.quinbook });
}
