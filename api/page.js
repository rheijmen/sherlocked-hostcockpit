// Room or desk page. Step 1 placeholder: proves routing; filled in step 3.
import { resolveView, ROOMS, DESKS } from '../lib/rooms.js';
import { html, esc } from '../lib/http.js';

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const view = resolveView({ room: q.get('room'), desk: q.get('desk') });
  if (!view) {
    const links = [...Object.entries(ROOMS).map(([id, r]) => `<li><a href="/${id}">${esc(r.name)}</a></li>`),
      ...Object.entries(DESKS).filter(([, d]) => d.rooms.length > 1).map(([id, d]) => `<li><a href="/desk/${id}">${esc(d.name)} (balie)</a></li>`)].join('');
    return html(`<!doctype html><meta charset="utf-8"><title>Host cockpit</title><body style="font-family:system-ui;padding:2rem"><h1>Host cockpit</h1><ul>${links}</ul></body>`);
  }
  return html(`<!doctype html><meta charset="utf-8"><title>${esc(view.title)}</title><body style="font-family:system-ui;padding:2rem"><h1>${esc(view.title)}</h1><p>rooms: ${esc(view.rooms.join(', '))}</p></body>`);
}
