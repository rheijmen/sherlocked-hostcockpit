// Room page (/vault, /architect, /alchemist, /brain-fog) or desk page (/desk/vault-architect).
import { resolveView, ROOMS, DESKS } from '../lib/rooms.js';
import { html, esc } from '../lib/http.js';
import { loadModel } from '../lib/load.js';
import { renderPage } from '../lib/render.js';

function index() {
  const links = [...Object.entries(ROOMS).map(([id, r]) => `<li><a href="/${id}">${esc(r.name)}</a></li>`),
    ...Object.entries(DESKS).filter(([, d]) => d.rooms.length > 1).map(([id, d]) => `<li><a href="/desk/${id}">${esc(d.name)} (gedeelde balie)</a></li>`)].join('');
  return html(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Host cockpit</title>
<body style="font-family:system-ui;padding:2rem"><h1>Host cockpit</h1><p>Kies de kamer van deze computer en zet die pagina als startpagina.</p><ul>${links}</ul></body>`);
}

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const room = q.get('room');
  const desk = q.get('desk');
  const view = resolveView({ room, desk });
  if (!view) return (room || desk) ? html('<!doctype html><meta charset="utf-8"><p>Onbekende kamer.</p>', 404) : index();
  const model = await loadModel(view);
  const viewQuery = view.kind === 'room' ? `room=${encodeURIComponent(view.id)}` : `desk=${encodeURIComponent(view.id)}`;
  // Mrs. Hudson (Beta) chat: built by a separate stream; we only reserve the slot behind a flag.
  return html(renderPage(model, viewQuery, { hudson: process.env.HUDSON_CHAT_ENABLED === '1' }));
}
