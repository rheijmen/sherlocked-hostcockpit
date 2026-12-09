// HTML for the room page. One renderer for the first load and for each refresh,
// so the page looks the same whether it was just opened or refreshed by the browser.
import { esc } from './http.js';
import { hhmm } from './time.js';
import { dayLink } from './quinbook.js';

const LANG = { nl: 'NL', en: 'EN', de: 'DE', fr: 'FR', es: 'ES', it: 'IT' };

function lang(code) {
  if (!code) return '';
  return `<span class="lang lang-${esc(code)}">${esc(LANG[code] || code.toUpperCase())}</span>`;
}

function money(n) {
  return `€ ${Number(n).toFixed(2).replace('.', ',')}`;
}

function game(r, size) {
  if (!r) return '';
  const pay = r.unpaid ? `<div class="pay">Nog te betalen${r.toPay != null ? `: ${money(r.toPay)}` : ''}</div>` : '';
  const note = r.note ? `<div class="note">${esc(r.note).replace(/\n/g, '<br>')}</div>` : '';
  return `<a class="game ${size}" href="${esc(r.orderUrl)}" target="_blank" rel="noopener">
  <div class="g-time">${esc(hhmm(r.start))}${r.end ? `<span class="g-end">–${esc(hhmm(r.end))}</span>` : ''}</div>
  <div class="g-main"><div class="g-name">${esc(r.firstName || '(geen naam)')} ${lang(r.language)} <span class="g-players">${esc(r.players)} spelers</span></div>
  <div class="g-phone">${esc(r.phone || '')}</div>${pay}${note}</div></a>`;
}

function roomColumn(room, model) {
  const label = model.rooms.length > 1 ? `<h2 class="room-name" style="--accent:${esc(room.accent)}">${esc(room.name)}</h2>` : '';
  let body = '';
  if (room.current) body += `<div class="slot-label">Nu bezig</div>${game(room.current, 'big now')}`;
  if (room.next) body += `<div class="slot-label">Volgende</div>${game(room.next, 'big')}`;
  if (room.later.length) body += `<div class="slot-label">Daarna</div>${room.later.map((r) => game(r, 'small')).join('')}`;
  if (!room.current && !room.next) body += `<p class="empty">${room.doneToday ? 'Geen spellen meer vandaag.' : 'Vandaag geen boekingen.'}</p>`;
  if (room.tomorrow.length) body += `<div class="slot-label dim">Morgen eerst</div>${room.tomorrow.map((r) => game(r, 'small dim')).join('')}`;
  return `<section class="room" style="--accent:${esc(room.accent)}">${label}${body}</section>`;
}

function hostsBlock(model) {
  if (model.errors.l1nda && !model.rooms.some((r) => r.hosts)) {
    return `<div class="card"><h3>Wie host</h3><p class="warn">Rooster niet beschikbaar.</p></div>`;
  }
  const rows = model.rooms.map((r) => {
    const h = r.hosts || {};
    const now = h.now ? `${esc(h.now.firstName)} <span class="t">tot ${esc(hhmm(h.now.end))}</span>` : '<span class="dim">niemand ingeroosterd</span>';
    const next = h.next ? `${esc(h.next.firstName)} <span class="t">${h.next.date !== model.today ? 'morgen ' : ''}${esc(hhmm(h.next.start))}</span>` : '';
    const cap = r.captain ? `<div class="cap">Captain: ${esc(r.captain)}</div>` : '';
    return `<div class="host-row"><div class="host-room">${esc(r.short)}</div><div>Nu: ${now}${next ? `<br>Straks: ${next}` : ''}${cap}</div></div>`;
  }).join('');
  const resets = model.resets.length
    ? `<div class="host-row"><div class="host-room">Reset</div><div>${model.resets.map((s) => `${esc(s.firstName)} <span class="t">${esc(hhmm(s.start))}–${esc(hhmm(s.end))}</span>`).join('<br>')}</div></div>` : '';
  return `<div class="card"><h3>Wie host</h3>${rows}${resets}</div>`;
}

function onCallBlock(model) {
  const body = model.onCall ? esc(model.onCall).replace(/\n/g, '<br>') : '<span class="dim">Nog niet ingevuld. Wordt beheerd in Sherlocked OS.</span>';
  return `<div class="card"><h3>Bereikbaarheid</h3><div class="oncall">${body}</div></div>`;
}

export function renderNotices(notices) {
  if (!notices.length) return '';
  return notices.map((n) => `<div class="notice${n.kind === 'fault' ? ' fault' : ''}">${n.kind === 'fault' ? '<b>Storing:</b> ' : ''}${esc(n.text)}</div>`).join('');
}

export function renderMain(model) {
  const qbErr = model.errors.quinbook
    ? `<div class="error">Boekingen konden niet worden opgehaald. Open Quinbook: <a href="${esc(dayLink(model.today))}" target="_blank" rel="noopener">vandaag</a> · <a href="${esc(dayLink(model.tomorrowDate))}" target="_blank" rel="noopener">morgen</a></div>` : '';
  const names = model.greeting.names.length ? `, ${esc(model.greeting.names.join(' en '))}` : '';
  return `<header class="top"><div class="greet">${esc(model.greeting.text)}${names}</div>
<div class="title" style="--accent:${esc(model.view.accent)}">${esc(model.view.title)}</div>
<div class="clock"><span id="clock">${esc(hhmm(model.now))}</span><div class="updated">bijgewerkt <span id="updated">${esc(hhmm(model.now))}</span></div></div></header>
${qbErr}
<div class="layout"><div class="rooms cols-${model.rooms.length}">${model.rooms.map((r) => roomColumn(r, model)).join('')}</div>
<aside>${hostsBlock(model)}${onCallBlock(model)}<div class="card" id="missed-calls" hidden></div></aside></div>`;
}

const CSS = `
:root{--accent:#444;--bg:#f4f2ee;--ink:#1b1b1b;--muted:#6b6b6b;--card:#fff;--line:#ddd8cf}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--ink)}
a{color:inherit}#notices:empty{display:none}
#notices{background:#ffd60a;color:#1b1b1b;padding:.5rem 1.25rem;font-size:1.25rem;font-weight:600}
.notice+.notice{border-top:1px solid #e0b800;margin-top:.3rem;padding-top:.3rem}.notice.fault{color:#8a1c00}
.top{display:flex;align-items:center;gap:1rem;padding:.75rem 1.25rem;background:var(--card);border-bottom:4px solid var(--accent)}
.greet{flex:1;font-size:1.3rem}.title{font-size:1.6rem;font-weight:800;color:var(--accent)}
.clock{flex:1;text-align:right;font-size:1.6rem;font-weight:700;font-variant-numeric:tabular-nums}.updated{font-size:.8rem;font-weight:400;color:var(--muted)}
.stale .updated{color:#b00020;font-weight:700}
.error,.stale-banner{margin:.75rem 1.25rem;padding:.6rem 1rem;background:#ffe3e3;border:1px solid #f5a3a3;border-radius:8px}
.layout{display:grid;grid-template-columns:1fr 22rem;gap:1rem;padding:1rem 1.25rem}
.rooms{display:grid;gap:1rem}.rooms.cols-2{grid-template-columns:1fr 1fr}
.room-name{margin:0 0 .25rem;color:var(--accent);border-bottom:3px solid var(--accent)}
.slot-label{font-size:.8rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:.7rem 0 .25rem}
.game{display:flex;gap:1rem;text-decoration:none;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:.6rem .9rem;margin-bottom:.4rem}
.game:hover{border-color:var(--accent)}.game.big{padding:.9rem 1.1rem}.game.big .g-time{font-size:2rem}.game.big .g-name{font-size:1.5rem}
.game.now{border-left:8px solid var(--accent)}.game.dim{opacity:.6}
.g-time{font-weight:800;font-size:1.2rem;font-variant-numeric:tabular-nums;min-width:4.2em}.g-end{font-weight:400;font-size:.55em;color:var(--muted);display:block}
.g-main{flex:1}.g-name{font-weight:700;font-size:1.1rem}.g-players{font-weight:400;color:var(--muted);font-size:.85em;margin-left:.3rem}
.g-phone{font-variant-numeric:tabular-nums;color:var(--muted)}
.lang{display:inline-block;font-size:.7em;font-weight:800;padding:.05rem .4rem;border-radius:4px;background:#ddd;vertical-align:middle}.lang-nl{background:#ff8c1a;color:#fff}.lang-de{background:#222;color:#fff}
.note{margin-top:.35rem;font-weight:700;color:#b3261e;white-space:normal}.pay{margin-top:.3rem;font-weight:800;color:#8a4b00}
.empty{color:var(--muted)}aside .card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:.75rem 1rem;margin-bottom:1rem}
aside h3{margin:0 0 .5rem;font-size:1rem;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.host-row{display:flex;gap:.75rem;padding:.35rem 0;border-top:1px solid var(--line)}.host-row:first-of-type{border-top:0}
.host-room{font-weight:700;min-width:5.5rem}.t,.dim{color:var(--muted)}.cap{font-size:.85rem;color:var(--muted)}.warn{color:#b00020}
.oncall{white-space:normal}
@media (max-width:900px){.layout{grid-template-columns:1fr}.rooms.cols-2{grid-template-columns:1fr}}`;

// Client: refresh every 5 minutes; notices every minute; keep the last good screen when a refresh fails.
function clientScript(viewQuery) {
  return `(()=>{const q=${JSON.stringify(viewQuery)};let lastOk=Date.now();
const two=n=>String(n).padStart(2,'0');const t=d=>two(d.getHours())+':'+two(d.getMinutes());
function tick(){const c=document.getElementById('clock');if(c)c.textContent=t(new Date());}
setInterval(tick,15000);
async function refresh(){try{const r=await fetch('/api/view?'+q,{cache:'no-store'});if(!r.ok)throw 0;const j=await r.json();
document.getElementById('notices').innerHTML=j.notices;const m=document.getElementById('main');
if(!j.quinbookOk&&m.dataset.ok==='1')throw 0;m.innerHTML=j.html;m.dataset.ok=j.quinbookOk?'1':'0';lastOk=Date.now();
document.body.classList.remove('stale');const b=document.getElementById('stale');if(b)b.hidden=true;}
catch(e){document.body.classList.add('stale');const b=document.getElementById('stale');if(b){b.hidden=false;
b.querySelector('span').textContent=t(new Date(lastOk));}}tick();}
async function notices(){try{const r=await fetch('/api/view?part=notices&'+q,{cache:'no-store'});if(r.ok){const j=await r.json();document.getElementById('notices').innerHTML=j.notices;}}catch(e){}}
setInterval(refresh,5*60*1000);setInterval(notices,60*1000);})();`;
}

export function renderPage(model, viewQuery) {
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(model.view.title)} · Host cockpit</title><style>${CSS}</style></head>
<body style="--accent:${esc(model.view.accent)}"><div id="notices">${renderNotices(model.notices)}</div>
<div id="stale" class="stale-banner" hidden>Verversen mislukt. Je ziet de gegevens van <span></span>. Open Quinbook: <a href="${esc(dayLink(model.today))}" target="_blank" rel="noopener">vandaag</a></div>
<main id="main" data-ok="${model.errors.quinbook ? '0' : '1'}">${renderMain(model)}</main>
<script>${clientScript(viewQuery)}</script></body></html>`;
}
