// HTML for the room page. One renderer for the first load and for each refresh.
// Layout: the page's own room as the main card, the other rooms as small cards on the right.
// Clicking a small card makes it the main card; after 3 minutes without clicks the page returns home.
import { esc } from './http.js';
import { hhmm } from './time.js';
import { dayLink } from './quinbook.js';
import { CSS, FLOATER_CSS, FONT_LINK } from './theme.js';

const LANG = { nl: 'NL', en: 'EN', de: 'DE', fr: 'FR', es: 'ES', it: 'IT' };

function lang(code) {
  if (!code) return '';
  return `<span class="lang lang-${esc(code)}">${esc(LANG[code] || code.toUpperCase())}</span>`;
}

function money(n) {
  return `€ ${Number(n).toFixed(2).replace('.', ',')}`;
}

function hostName(h, room) {
  if (!h) return '';
  if (!h.canMessage) {
    if (!h.employeeId) return `<span class="host-plain">${esc(h.firstName)}</span>`;
    return `<button type="button" class="host-btn unlinked" data-link-employee="${esc(h.employeeId)}" data-link-name="${esc(h.firstName)}" title="Nog niet gekoppeld aan Telegram">${esc(h.firstName)}</button>`;
  }
  return `<button type="button" class="host-btn" data-msg-employee="${esc(h.employeeId)}" data-msg-name="${esc(h.firstName)}" data-msg-room="${esc(room)}">${esc(h.firstName)}</button>`;
}

function phoneButton(r) {
  if (!r.phone) return 'geen nummer';
  return `<button type="button" class="phone" data-phone="${esc(r.phone)}" data-name="${esc(r.firstName || '')}" data-time="${esc(hhmm(r.start))}" data-room="${esc(r.room)}" data-lang="${esc(r.language || '')}">${esc(r.phone)}</button>`;
}

// The whole row opens the Quinbook order (decision 3); the phone number inside is its own button.
function game(r, size) {
  if (!r) return '';
  const pay = r.unpaid ? `<div class="pay">Nog afrekenen bij binnenkomst${r.toPay != null ? `: ${money(r.toPay)}` : ''}</div>` : '';
  const note = r.note ? `<div class="note">${esc(r.note).replace(/\n/g, '<br>')}</div>` : '';
  const countdown = size.includes('next') ? `<span class="count" data-countdown="${esc(r.start)}"></span>` : '';
  return `<div class="game ${size}" role="link" tabindex="0" data-href="${esc(r.orderUrl)}" title="Open in Quinbook">
  <div class="g-time">${esc(hhmm(r.start))}${r.end ? `<span class="g-end">tot ${esc(hhmm(r.end))}</span>` : ''}</div>
  <div><div class="g-name">${esc(r.firstName || '(geen naam)')} ${lang(r.language)}</div>
  <div class="g-meta">${esc(r.players)} spelers · ${phoneButton(r)}</div>${pay}${note}</div>
  <div class="g-side">${countdown}</div></div>`;
}

function roomFull(room, model, isMain) {
  const h = room.hosts;
  let hostline = '';
  if (h) {
    const now = h.now ? `Host nu: ${hostName(h.now, room.id)} <span class="dim">tot ${esc(hhmm(h.now.end))}</span>` : 'Nu niemand ingeroosterd';
    const next = h.next ? ` · Straks: ${hostName(h.next, room.id)} <span class="dim">${h.next.date !== model.today ? 'morgen ' : ''}${esc(hhmm(h.next.start))}</span>` : '';
    const cap = room.captain ? ` · Captain: <span class="h">${esc(room.captain)}</span>` : '';
    hostline = `<div class="hostline">${now}${next}${cap}</div>`;
  } else if (model.errors.l1nda) {
    hostline = '<div class="hostline warn">Rooster niet beschikbaar</div>';
  }
  let body = '';
  if (room.current) body += `<div class="label">Nu bezig</div>${game(room.current, 'big now')}`;
  if (room.next) body += `<div class="label">Volgende</div>${game(room.next, 'big next')}`;
  if (room.later.length) body += `<div class="later-block"><div class="label">Daarna</div>${room.later.map((r) => game(r, 'small')).join('')}</div>`;
  if (!room.current && !room.next) {
    body += `<p class="empty">${model.errors.quinbook ? 'Boekingen niet beschikbaar.' : room.doneToday ? 'Geen spellen meer vandaag.' : 'Vandaag geen boekingen.'}</p>`;
  }
  if (room.tomorrow.length) body += `<div class="later-block"><div class="label">Morgen eerst</div>${room.tomorrow.map((r) => game(r, 'small dim')).join('')}</div>`;
  if (room.later.length || room.tomorrow.length) body += '<button type="button" class="more-btn mobile-only" data-more>Meer spellen</button>';
  return `<section class="panel room-full${isMain ? ' is-main' : ''}${room.home ? ' is-home' : ''}" data-room="${esc(room.id)}" data-short="${esc(room.short)}" style="--accent:${esc(room.accent)}">
<div class="head"><h2>${esc(room.name)}</h2><button type="button" class="back" data-go-home>Terug naar eigen kamer</button></div>
${hostline}<div class="games">${body}</div></section>`;
}

function roomCard(room, isMain) {
  const g = room.current || room.next;
  let line = '<span class="dim">Geen spellen meer vandaag</span>';
  if (room.current) line = `Nu: <b>${esc(hhmm(room.current.start))} ${esc(room.current.firstName || '')}</b> ${lang(room.current.language)}${room.next ? ` · daarna ${esc(hhmm(room.next.start))}` : ''}`;
  else if (room.next) line = `Volgende: <b>${esc(hhmm(room.next.start))} ${esc(room.next.firstName || '')}</b> ${lang(room.next.language)} <span class="dim">${esc(room.next.players)} sp.</span>`;
  else if (!g && room.countToday === 0) line = '<span class="dim">Vandaag geen boekingen</span>';
  const host = room.hosts?.now ? `Host: <span class="host-plain">${esc(room.hosts.now.firstName)}</span>` : '<span class="dim">Geen host ingeroosterd</span>';
  return `<button type="button" class="panel room-card${isMain ? ' is-main' : ''}" data-card="${esc(room.id)}" style="--accent:${esc(room.accent)}">
<h3>${esc(room.short)} <small>bekijken</small></h3><div class="rc-line">${line}</div><div class="rc-host">${host}</div></button>`;
}

function hostsDeck(model) {
  const rows = model.rooms.map((r) => {
    const h = r.hosts?.now;
    return `<div class="hd-row"><span class="hd-room">${esc(r.short)}</span>${h ? `${hostName(h, r.id)} <span class="dim">tot ${esc(hhmm(h.end))}</span>` : '<span class="dim">geen host</span>'}</div>`;
  }).join('');
  return `<section class="panel card hosts-deck mobile-only"><h3>Hosts nu</h3>${rows}</section>`;
}

function sideCards(model) {
  const resets = model.resets.length
    ? `<div class="panel card"><h3>Turbo reset</h3>${model.resets.map((s) => `${esc(s.firstName)} <span class="dim">${esc(hhmm(s.start))}–${esc(hhmm(s.end))}</span>`).join('<br>')}</div>` : '';
  const onCall = model.onCall ? esc(model.onCall).replace(/\n/g, '<br>') : '<span class="dim">Nog niet ingevuld. Wordt beheerd in Sherlocked OS.</span>';
  return `${resets}<div class="panel card"><h3>Bereikbaarheid</h3><div class="oncall">${onCall}</div></div><div class="panel card" id="missed-calls" hidden></div>`;
}

export function renderNotices(notices) {
  if (!notices.length) return '';
  // One line at a time (faults first), fading every 4.5 s; arrows to step through when there are several.
  const items = notices.map((n, i) => `<div class="notice ${esc(n.priority)}${i === 0 ? ' on' : ''}">${n.priority === 'fault' ? '<b>Storing:</b> ' : ''}${esc(n.text)}</div>`).join('');
  if (notices.length === 1) return `<div class="ticker single">${items}</div>`;
  return `<div class="ticker"><button type="button" class="tk-prev" aria-label="Vorige melding">&#8249;</button><div class="tk-items">${items}</div><span class="tk-count">1/${notices.length}</span><button type="button" class="tk-next" aria-label="Volgende melding">&#8250;</button></div>`;
}

export function renderMain(model) {
  const qbErr = model.errors.quinbook
    ? `<div class="error">Boekingen konden niet worden opgehaald. Open Quinbook: <a href="${esc(dayLink(model.today))}" target="_blank" rel="noopener">vandaag</a> · <a href="${esc(dayLink(model.tomorrowDate))}" target="_blank" rel="noopener">morgen</a></div>` : '';
  const names = model.greeting.names.length ? `, <span class="who">${esc(model.greeting.names.join(' en '))}</span>` : '';
  const main = model.rooms.find((r) => r.home) || model.rooms[0];
  return `<header class="top"><img src="/brand/sherlocked-logo.svg" alt="Sherlocked">
<div class="greet">${esc(model.greeting.text)}${names}</div>
<div class="clock"><span id="clock">${esc(hhmm(model.now))}</span><div class="updated">bijgewerkt <span id="updated">${esc(hhmm(model.now))}</span></div></div></header>
${qbErr}
<div class="layout" data-home="${esc(main.id)}">
<div class="mains">${model.rooms.map((r) => roomFull(r, model, r === main)).join('')}${hostsDeck(model)}</div>
<aside class="side">${model.rooms.map((r) => roomCard(r, r === main)).join('')}${sideCards(model)}</aside></div>`;
}

function phoneDialog(model) {
  const t = model.templates || {};
  return `<dialog class="msg" id="tel" data-tpl-nl="${esc(t.nl || '')}" data-tpl-en="${esc(t.en || '')}"><form method="dialog">
<h3><span id="tel-name"></span> <span class="dim" id="tel-when"></span></h3>
<div class="tel-row"><span class="tel-num" id="tel-num"></span><button type="button" class="icon-btn" id="tel-copy" title="Kopieer nummer">&#10697; Kopieer</button></div>
<div class="seg" role="tablist"><button type="button" data-ch="sms" class="on">SMS</button><button type="button" data-ch="wa">WhatsApp</button></div>
<div class="tel-tools"><button type="button" class="linkish" id="tel-open-msg">Openingsbericht invullen</button><button type="button" class="linkish" id="tel-clear">Leeg, eigen bericht</button></div>
<textarea id="tel-text" maxlength="600" placeholder="Typ je bericht"></textarea>
<div class="tel-qr"><div id="tel-qrcode"></div><p class="dim">Scan met de baliegsm: <span id="tel-ch-name">SMS</span> opent met nummer en tekst ingevuld.</p></div>
<div class="msg-actions"><a class="btn mobile-only" id="tel-call">Bellen</a><a class="btn" id="tel-direct" target="_blank" rel="noopener">Op deze computer openen</a><button type="button" id="tel-close">Sluiten</button></div>
<div class="msg-status" id="tel-status"></div></form></dialog>`;
}

function linkDialog() {
  return `<dialog class="msg" id="lnk"><form method="dialog"><h3><span id="lnk-name"></span> koppelen aan Telegram</h3>
<p>Ben jij dit? Scan de code met je eigen telefoon, Telegram opent de hostdesk-bot. Tik op <b>Start</b> en je bent gekoppeld. Daarna kunnen collega's je vanuit de cockpit een bericht sturen.</p>
<div class="tel-qr"><div id="lnk-qrcode"></div><p class="dim">De code werkt 15 minuten en maar één keer. Ontkoppelen: stuur /ontkoppel naar de bot.</p></div>
<div class="msg-actions"><a class="btn mobile-only" id="lnk-open">Telegram openen</a><button type="button" id="lnk-close">Sluiten</button></div>
<div class="msg-status" id="lnk-status"></div></form></dialog>`;
}

function messageDialog() {
  return `<dialog class="msg" id="msg"><form method="dialog" id="msg-form">
<h3>Bericht aan <span id="msg-name"></span></h3>
<p class="dim" style="margin:.2rem 0">Gaat via de hostdesk-bot op Telegram, met de naam van deze kamer erbij.</p>
<div class="quick">
<button type="button" data-quick="Kun je even naar de {room} komen?">Kun je even naar de {room} komen?</button>
<button type="button" data-quick="Kun je de balie even bellen?">Kun je de balie even bellen?</button>
<button type="button" data-quick="Geen haast, kijk even als je tijd hebt.">Geen haast, kijk even als je tijd hebt.</button>
</div>
<textarea id="msg-text" maxlength="300" placeholder="Of typ zelf een kort bericht (geen klantgegevens)"></textarea>
<div class="msg-actions"><button type="button" id="msg-cancel">Annuleren</button><button type="button" class="primary" id="msg-send">Versturen</button></div>
<div class="msg-status" id="msg-status"></div></form></dialog>`;
}

// Client: refresh every 5 minutes; notices every minute; keep the last good screen when a refresh fails;
// swap the main card; countdowns; host messages.
function clientScript(viewQuery, viewId) {
  return `(()=>{const q=${JSON.stringify(viewQuery)},view=${JSON.stringify(viewId)};let lastOk=Date.now(),current=null,idle=null;
const two=n=>String(n).padStart(2,'0');const t=d=>two(d.getHours())+':'+two(d.getMinutes());
function tick(){const c=document.getElementById('clock');if(c)c.textContent=t(new Date());
document.querySelectorAll('[data-countdown]').forEach(e=>{const m=Math.round((new Date(e.dataset.countdown)-new Date())/60000);
e.textContent=m>0&&m<=720?(m<60?'over '+m+' min':'over '+Math.floor(m/60)+' u '+two(m%60)):(m<=0&&m>-5?'begint nu':'');});}
function show(id){const l=document.querySelector('.layout');if(!l)return;id=id||l.dataset.home;current=id===l.dataset.home?null:id;
l.querySelectorAll('.room-full').forEach(e=>e.classList.toggle('is-main',e.dataset.room===id));
l.querySelectorAll('.room-card').forEach(e=>e.classList.toggle('is-main',e.dataset.card===id));
clearTimeout(idle);if(current)idle=setTimeout(()=>show(null),180000);}
document.addEventListener('click',e=>{const p=e.target.closest('.phone');if(p){e.stopPropagation();openTel(p.dataset);return;}
const row=e.target.closest('.game[data-href]');if(row&&!e.target.closest('button,a')){window.open(row.dataset.href,'_blank','noopener');return;}
const c=e.target.closest('[data-card]');if(c){show(c.dataset.card);window.scrollTo(0,0);return;}
if(e.target.closest('[data-go-home]')){show(null);return;}
const mb=e.target.closest('[data-more]');if(mb){const f=mb.closest('.room-full');f.classList.toggle('show-more');mb.textContent=f.classList.contains('show-more')?'Minder':'Meer spellen';return;}
const h=e.target.closest('[data-msg-employee]');if(h){openMsg(h.dataset);return;}
const l=e.target.closest('[data-link-employee]');if(l){openLink(l.dataset);}});
const lnk=document.getElementById('lnk');document.getElementById('lnk-close').onclick=()=>lnk.close();
async function openLink(d){document.getElementById('lnk-name').textContent=d.linkName;const box=document.getElementById('lnk-qrcode'),st=document.getElementById('lnk-status');
box.innerHTML='';st.textContent='Code maken...';lnk.showModal();
try{const r=await fetch('/api/link',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({employeeId:Number(d.linkEmployee),name:d.linkName})});
const j=await r.json();if(!r.ok){st.textContent=j.message;return;}const q=qrcode(0,'M');q.addData(j.url);q.make();box.innerHTML=q.createSvgTag({cellSize:4,margin:2,scalable:true});
document.getElementById('lnk-open').href=j.url;st.textContent='';}catch(e){st.textContent='Code maken mislukt.';}}
async function refresh(){try{const r=await fetch('/api/view?'+q,{cache:'no-store'});if(!r.ok)throw 0;const j=await r.json();
setNotices(j.notices);const m=document.getElementById('main');
if(!j.quinbookOk&&m.dataset.ok==='1')throw 0;m.innerHTML=j.html;m.dataset.ok=j.quinbookOk?'1':'0';lastOk=Date.now();
if(current)show(current);document.body.classList.remove('stale');const b=document.getElementById('stale');if(b)b.hidden=true;}
catch(e){document.body.classList.add('stale');const b=document.getElementById('stale');if(b){b.hidden=false;
b.querySelector('span').textContent=t(new Date(lastOk));}}tick();}
async function notices(){try{const r=await fetch('/api/view?part=notices&'+q,{cache:'no-store'});if(r.ok){const j=await r.json();setNotices(j.notices);}}catch(e){}}
function setNotices(h){const n=document.getElementById('notices');if(n.innerHTML!==h){n.innerHTML=h;startTicker();}}
let tk=0,tkTimer=null;
function step(d){const it=[...document.querySelectorAll('#notices .notice')];if(it.length<2)return;tk=(tk+d+it.length)%it.length;
it.forEach((e,i)=>e.classList.toggle('on',i===tk));const c=document.querySelector('#notices .tk-count');if(c)c.textContent=(tk+1)+'/'+it.length;}
function startTicker(){clearInterval(tkTimer);tk=0;tkTimer=setInterval(()=>step(1),4500);}
document.addEventListener('click',e=>{if(e.target.closest('.tk-next')){step(1);startTicker2();}else if(e.target.closest('.tk-prev')){step(-1);startTicker2();}});
function startTicker2(){clearInterval(tkTimer);tkTimer=setInterval(()=>step(1),4500);}
const dlg=document.getElementById('msg');let target=null;
function openMsg(d){target=d;document.getElementById('msg-name').textContent=d.msgName;document.getElementById('msg-text').value='';
document.getElementById('msg-status').textContent='';const roomName=(document.querySelector('.room-full[data-room="'+d.msgRoom+'"]')||{dataset:{}}).dataset.short||'kamer';
dlg.querySelectorAll('[data-quick]').forEach(b=>{b.textContent=b.dataset.quick.replace('{room}',roomName);});dlg.showModal();}
dlg.addEventListener('click',e=>{const b=e.target.closest('[data-quick]');if(b)document.getElementById('msg-text').value=b.textContent;});
document.getElementById('msg-cancel').onclick=()=>dlg.close();
document.getElementById('msg-send').onclick=async()=>{const s=document.getElementById('msg-status'),text=document.getElementById('msg-text').value.trim();
if(!text){s.textContent='Kies of typ eerst een bericht.';return;}s.textContent='Versturen...';
try{const r=await fetch('/api/message',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({employeeId:Number(target.msgEmployee),room:target.msgRoom,view,text})});
const j=await r.json();s.textContent=j.message;if(r.ok)setTimeout(()=>dlg.close(),1800);}catch(e){s.textContent='Versturen mislukt.';}};
document.addEventListener('keydown',e=>{const row=e.target.closest&&e.target.closest('.game[data-href]');if(row&&e.key==='Enter')window.open(row.dataset.href,'_blank','noopener');});
const tel=document.getElementById('tel');let tch='sms',tnum='',tinfo={};
const digits=s=>s.replace(/[^0-9+]/g,'');
function telUrl(){const txt=document.getElementById('tel-text').value;const d=digits(tnum);
return tch==='wa'?'https://wa.me/'+d.replace(/^[+]/,'')+'?text='+encodeURIComponent(txt):'sms:'+d+'?&body='+encodeURIComponent(txt);}
const isPhone=matchMedia('(max-width:700px)').matches;
function telRender(){const u=telUrl();const dl=document.getElementById('tel-direct');dl.href=u;dl.textContent=isPhone?(tch==='wa'?'WhatsApp openen':'SMS openen'):'Op deze computer openen';
document.getElementById('tel-call').href='tel:'+digits(tnum);document.getElementById('tel-ch-name').textContent=tch==='wa'?'WhatsApp':'SMS';
const box=document.getElementById('tel-qrcode');try{const q=qrcode(0,'M');q.addData(u);q.make();box.innerHTML=q.createSvgTag({cellSize:4,margin:2,scalable:true});}catch(e){box.textContent='Tekst te lang voor een QR-code.';}}
function fillTpl(){const t=tel.dataset[tinfo.lang==='nl'?'tplNl':'tplEn']||'';const room=(document.querySelector('.room-full[data-room="'+tinfo.room+'"]')||{dataset:{}}).dataset.short||'';
document.getElementById('tel-text').value=t.replaceAll('{naam}',tinfo.name||'').replaceAll('{tijd}',tinfo.time||'').replaceAll('{kamer}',room);telRender();}
function openTel(d){tinfo=d;tnum=d.phone;tch='sms';document.getElementById('tel-name').textContent=d.name||'Gast';document.getElementById('tel-when').textContent=d.time||'';
document.getElementById('tel-num').textContent=d.phone;document.getElementById('tel-status').textContent='';tel.querySelectorAll('[data-ch]').forEach(b=>b.classList.toggle('on',b.dataset.ch==='sms'));
document.getElementById('tel-text').value='';telRender();tel.showModal();}
tel.addEventListener('click',e=>{const b=e.target.closest('[data-ch]');if(b){tch=b.dataset.ch;tel.querySelectorAll('[data-ch]').forEach(x=>x.classList.toggle('on',x===b));telRender();}});
document.getElementById('tel-text').addEventListener('input',telRender);
document.getElementById('tel-open-msg').onclick=fillTpl;
document.getElementById('tel-clear').onclick=()=>{document.getElementById('tel-text').value='';telRender();document.getElementById('tel-text').focus();};
document.getElementById('tel-close').onclick=()=>tel.close();
document.getElementById('tel-copy').onclick=async()=>{const s=document.getElementById('tel-status');try{await navigator.clipboard.writeText(digits(tnum));s.textContent='Nummer gekopieerd.';}
catch(e){const r=document.createRange();r.selectNodeContents(document.getElementById('tel-num'));const sel=getSelection();sel.removeAllRanges();sel.addRange(r);s.textContent='Nummer geselecteerd: druk Ctrl+C.';}};
setInterval(tick,15000);startTicker();setInterval(refresh,5*60*1000);setInterval(notices,60*1000);tick();})();`;
}

function floaters(model, opts) {
  return `<button class="fb-tab" id="fb-tab" type="button">Feedback</button>
<div class="fb-panel" id="fb-panel" hidden><form id="fb-form"><b>Feedback over de cockpit</b>
<p class="dim" style="margin:.3rem 0 .5rem;font-size:.95rem">Wat mist er, wat klopt niet? Geen klantgegevens.</p>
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
<meta name="robots" content="noindex"><title>${esc(model.view.title)} · Host cockpit</title>${FONT_LINK}<style>${CSS}${FLOATER_CSS}</style></head>
<body><div id="notices">${renderNotices(model.notices)}</div>
<div id="stale" class="stale-banner" hidden>Verversen mislukt. Je ziet de gegevens van <span></span>. Open Quinbook: <a href="${esc(dayLink(model.today))}" target="_blank" rel="noopener">vandaag</a></div>
<main id="main" data-ok="${model.errors.quinbook ? '0' : '1'}">${renderMain(model)}</main>
${messageDialog()}
${phoneDialog(model)}
${linkDialog()}
<script src="/vendor/qrcode.js"></script><script src="/vendor/qrcode_UTF8.js"></script>
<script>${clientScript(viewQuery, model.view.id)}</script>
${floaters(model, opts)}</body></html>`;
}
