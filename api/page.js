// Room page (/vault, /architect, /alchemist, /brain-fog), or the room chooser.
import { resolveView, ROOMS } from '../lib/rooms.js';
import { html, esc } from '../lib/http.js';
import { loadModel } from '../lib/load.js';
import { renderPage } from '../lib/render.js';
import { FONT_LINK, ICON_LINKS } from '../lib/theme.js';
import { listMissed } from '../lib/missed-calls.js';
import { demoAllowed, demoVoicemail, demoNotice } from '../lib/demo.js';
import { noticesForRooms } from '../lib/notices.js';

// Room chooser order (Rik, 2026-12-12).
export const SPLASH_ORDER = ['architect', 'vault', 'alchemist', 'brain-fog'];

function index() {
  const tiles = SPLASH_ORDER.filter((id) => ROOMS[id]).map((id) => [id, ROOMS[id]]).map(([id, r]) => `<a class="tile" href="/${id}" data-room="${id}" style="--accent:${esc(r.accent)}">${esc(r.name)}</a>`).join('');
  // A phone remembers its room: the next visit to / opens it directly. /?kies shows the list again.
  return html(`<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Host cockpit</title>${ICON_LINKS}${FONT_LINK}<style>body{margin:0;min-height:100vh;background:#000;color:#fff;font-family:"freight-sans-pro",system-ui,sans-serif;padding:1.5rem}
h1{font-family:"freight-display-pro",Georgia,serif;font-weight:500;color:#daa520;margin:.5rem 0 1rem}p{color:#b8ad9e}
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));gap:.75rem;max-width:60rem}
.tile{display:block;padding:1.1rem 1rem;border:1px solid rgba(170,125,81,.35);border-left:2px solid var(--accent,#daa520);border-radius:.5rem;background:#15110d;color:#fff;text-decoration:none;font-size:1.2rem}
.tile small{display:block;color:#b8ad9e;font-size:.85rem}img{height:64px;width:auto}</style>
<script>try{const q=new URLSearchParams(location.search);let k=localStorage.getItem('cockpitRoom');if(k&&k.startsWith('desk/')){localStorage.removeItem('cockpitRoom');k=null;}if(k&&!q.has('kies'))location.replace('/'+k);}catch(e){}</script></head>
<body><img src="/brand/sherlocked-os-logo.png" alt="Sherlocked OS"><h1>Host cockpit</h1><p>Kies je kamer. Deze computer of telefoon onthoudt de keuze.</p><div class="tiles">${tiles}</div>
<script>document.querySelectorAll('.tile').forEach(a=>a.addEventListener('click',()=>{try{localStorage.setItem('cockpitRoom',a.dataset.room);}catch(e){}}));</script></body></html>`);
}

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  const room = q.get('room');
  const desk = q.get('desk');
  const view = resolveView({ room, desk });
  if (!view) return room ? html('<!doctype html><meta charset="utf-8"><p>Onbekende kamer.</p>', 404) : index(); // old desk links land on the chooser
  const demo = demoAllowed() ? q.get('demo') : null;
  // ?demo=voicemail adds one fake voicemail on top of the real hotline list (previews only).
  const deps = demo === 'voicemail' ? { missed: async () => [demoVoicemail(), ...((await listMissed().catch(() => [])) || [])] }
    // ?demo=notice: one fake notice with a detail on top of the real ones (previews only, nothing stored).
    : demo === 'notice' ? { notices: async (rooms) => [demoNotice(), ...((await noticesForRooms(rooms).catch(() => [])) || [])] } : {};
  const model = await loadModel(view, { lang: q.get('lang'), deps });
  const viewQuery = (view.kind === 'room' ? `room=${encodeURIComponent(view.id)}` : `desk=${encodeURIComponent(view.id)}`) + (q.get('lang') ? `&lang=${encodeURIComponent(model.lang)}` : '');
  // Mrs. Hudson (Beta) chat: built by a separate stream; we only reserve the slot behind a flag.
  // ?demo=ringing shows a fake ringing call, on previews only (never in production), so the live-call look can be
  // checked without a real call. Nothing is stored; /api/live is not polled in demo mode.
  const demoRinging = q.get('demo') === 'ringing' && process.env.VERCEL_ENV !== 'production';
  return html(renderPage(model, viewQuery, { hudson: process.env.HUDSON_CHAT_ENABLED === '1', demoRinging, demoVoicemail: demo === 'voicemail' }));
}
