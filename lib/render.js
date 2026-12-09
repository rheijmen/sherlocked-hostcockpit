// HTML for the room page. One renderer for the first load and for each refresh,
// so the page looks the same whether it was just opened or refreshed by the browser.
import { esc } from './http.js';
import { hhmm } from './time.js';
import { dayLink } from './quinbook.js';
import { CSS, FLOATER_CSS } from './theme.js';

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
  // Faults always visible; the rest rotate one at a time when there are several (no cap).
  const faults = notices.filter((n) => n.priority === 'fault');
  const rest = notices.filter((n) => n.priority !== 'fault');
  const line = (n, i) => `<div class="notice ${esc(n.priority)}${i > 0 ? ' rot-hidden' : ''}">${n.priority === 'fault' ? '<b>Storing:</b> ' : ''}${esc(n.text)}</div>`;
  return faults.map((n) => line(n, 0)).join('')
    + (rest.length ? `<div class="rotate" data-count="${rest.length}">${rest.map(line).join('')}${rest.length > 1 ? `<span class="rot-count">1/${rest.length}</span>` : ''}</div>` : '');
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
function rotate(){document.querySelectorAll('#notices .rotate').forEach(r=>{const it=[...r.querySelectorAll('.notice')];if(it.length<2)return;
const i=it.findIndex(x=>!x.classList.contains('rot-hidden'));const n=(i+1)%it.length;it[i].classList.add('rot-hidden');it[n].classList.remove('rot-hidden');
const c=r.querySelector('.rot-count');if(c)c.textContent=(n+1)+'/'+it.length;});}
setInterval(rotate,8000);setInterval(refresh,5*60*1000);setInterval(notices,60*1000);})();`;
}

function floaters(model, opts) {
  return `<button class="fb-tab" id="fb-tab" type="button">Feedback</button>
<div class="fb-panel" id="fb-panel" hidden><form id="fb-form"><b>Feedback voor ${esc(model.view.title)}</b>
<p style="margin:.3rem 0 .5rem;font-size:.9rem">Wat mist er, wat klopt niet? Geen klantgegevens.</p>
<textarea name="text" maxlength="1000" required></textarea>
<input name="name" maxlength="40" placeholder="Je naam (mag leeg)" style="margin-top:.4rem">
<div class="row"><button type="button" id="fb-close">Sluiten</button><button type="submit">Versturen</button></div>
<div class="fb-msg" id="fb-msg"></div></form></div>
${opts.hudson ? '<div id="hudson-slot" data-feature="mrs-hudson-beta"></div>' : ''}
<script>(()=>{const tab=document.getElementById('fb-tab'),p=document.getElementById('fb-panel'),f=document.getElementById('fb-form'),m=document.getElementById('fb-msg');
tab.onclick=()=>{p.hidden=!p.hidden;};document.getElementById('fb-close').onclick=()=>{p.hidden=true;};
f.onsubmit=async(e)=>{e.preventDefault();m.textContent='Versturen...';try{const r=await fetch('/api/feedback',{method:'POST',headers:{'content-type':'application/json'},
body:JSON.stringify({text:f.text.value,name:f.name.value,view:${JSON.stringify(model.view.id)}})});const j=await r.json();m.textContent=j.message;if(r.ok){f.reset();setTimeout(()=>{p.hidden=true;m.textContent='';},2500);}}
catch(_){m.textContent='Versturen mislukt.';}};})();</script>`;
}

export function renderPage(model, viewQuery, opts = {}) {
  return `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(model.view.title)} · Host cockpit</title><style>${CSS}${FLOATER_CSS}</style></head>
<body style="--accent:${esc(model.view.accent)}"><div id="notices">${renderNotices(model.notices)}</div>
<div id="stale" class="stale-banner" hidden>Verversen mislukt. Je ziet de gegevens van <span></span>. Open Quinbook: <a href="${esc(dayLink(model.today))}" target="_blank" rel="noopener">vandaag</a></div>
<main id="main" data-ok="${model.errors.quinbook ? '0' : '1'}">${renderMain(model)}</main>
<script>${clientScript(viewQuery)}</script>
${floaters(model, opts)}</body></html>`;
}
