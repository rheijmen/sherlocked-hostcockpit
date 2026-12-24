// JSON for the browser's refresh: rendered main block plus the notices bar.
// ?part=notices returns only the notices (polled every minute).
import { resolveView } from '../lib/rooms.js';
import { json } from '../lib/http.js';
import { loadModel, loadHotline } from '../lib/load.js';
import { renderMain, renderNotices, renderHotline, renderReviews } from '../lib/render.js';
import { noticesForRooms } from '../lib/notices.js';
import { readSettings } from '../lib/settings.js';
import { pickLang } from '../lib/i18n.js';
import { demoAllowed, demoDeps } from '../lib/demo.js';
import { withHandoverNotice } from '../lib/handover.js';
import { reviewsEnabled, loadReviews, withReviewNotice, forRooms } from '../lib/reviews.js';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const view = resolveView({ room: q.get('room'), desk: q.get('desk') });
  if (!view) return json({ error: 'unknown view' }, 404);
  const deps = await demoDeps(demoAllowed() ? q.get('demo') : null); // previews only; production ignores ?demo=
  const rvDemo = deps.reviewsDemo ? 'reviews' : null;
  if (q.get('part') === 'notices') {
    const settings = await readSettings();
    const lang = pickLang(q.get('lang'), settings?.staticTexts?.language, process.env.COCKPIT_LANG);
    let notices = await (deps.notices || noticesForRooms)(view.rooms).catch(() => []);
    notices = await withHandoverNotice(notices, view, { demo: deps.handoverDemo ? 'handover' : null, lang }).catch(() => notices);
    notices = await withReviewNotice(notices, { demo: rvDemo, lang, ...(deps.reviews ? { source: deps.reviews } : {}) }).catch(() => notices);
    return json({ notices: renderNotices(notices, lang) });
  }
  if (q.get('part') === 'reviews') {
    // Review highlights, after the page is on screen. null: nothing to show, the card stays hidden.
    if (!reviewsEnabled(process.env, rvDemo)) return json({ html: null });
    const [data, settings] = await Promise.all([(deps.reviews || loadReviews)().catch(() => null), readSettings().catch(() => null)]);
    const lang = pickLang(q.get('lang'), settings?.staticTexts?.language, process.env.COCKPIT_LANG);
    return json({ html: renderReviews(data, forRooms(data, view.rooms), lang) });
  }
  if (q.get('part') === 'tomorrow') {
    // Tomorrow panel, on first open: that room's bookings plus free slots (one Quinbook slots call, cached 2 min).
    const { tomorrowPanel } = await import('../lib/load.js');
    const html = await tomorrowPanel(view, q.get('tmroom'), { lang: q.get('lang'), deps }).catch(() => null);
    return json({ html });
  }
  if (q.get('part') === 'hotline') {
    const m = await loadHotline(view, { lang: q.get('lang'), scope: q.get('scope') === 'near' ? 'near' : 'wide' }).catch(() => null);
    return json({ hotline: m ? renderHotline(m) : null, complete: !!m?.hotlineComplete });
  }
  const model = await loadModel(view, { lang: q.get('lang'), deps });
  return json({ html: renderMain(model), notices: renderNotices(model.notices, model.lang), quinbookOk: !model.errors.quinbook });
}
