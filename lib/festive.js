// Holiday periods: a line in the header, in the middle next to the greeting (Rik, 2027-01-01), and a calm animation, by date (Europe/Amsterdam, end exclusive), so each
// one starts and ends by itself, also on a page that stays open. Nothing external, no library: CSS transform/opacity.
// - Christmas (Rik, 2026-12-24): snow and Rik's exact line.
// - New Year's Eve and New Year 2027 (Rik, 2026-12-26: "Wil je voor oudjaarsdag ook nog iets leuks verzinnen? En een
//   nieuwjaarswens voor 2027."): calm gold fireworks; on the Eve a countdown to the Amsterdam midnight.
// Texts: plain and warm, no jokes (Rik, 2026-12-24). English in both languages.
// ?demo=snow, ?demo=nye, ?demo=newyear on previews show a period on any date.
import { amsterdamParts } from './time.js';

export const XMAS_MESSAGE = 'Merry Christmas and happy holidays, everyone.'; // Rik's exact text (2026-12-24): plain and warm, no joke
export const PERIODS = [
  { id: 'xmas', from: '2026-12-24', until: '2026-12-27', line: XMAS_MESSAGE, anim: 'snow', toggle: 'Snow on/off' },
  { id: 'nye', from: '2026-12-31', until: '2027-01-01', line: "Happy New Year's Eve, everyone.", anim: 'fireworks', toggle: 'Animation on/off', countdown: true },
  { id: 'newyear', from: '2027-01-01', until: '2027-01-04', line: 'Happy New Year, everyone. We wish you a healthy and happy 2027.', anim: 'fireworks', toggle: 'Animation on/off' },
];
export const LAST_UNTIL = PERIODS.reduce((a, p) => (p.until > a ? p.until : a), '');
export const DEMO_PERIODS = { snow: 'xmas', nye: 'nye', newyear: 'newyear' };

export function periodOn(isoDate) {
  return PERIODS.find((p) => isoDate >= p.from && isoDate < p.until) || null;
}

export function isFestive(date = new Date()) {
  return Boolean(periodOn(amsterdamParts(date).date));
}

// "2027 starts in 5 h 12 min": whole minutes left to the Amsterdam midnight, given the Amsterdam hour and minute.
// Shipped to the browser as text (toString), so keep it self-contained.
export function countdownText(h, m) {
  const left = 1440 - (h * 60 + m);
  const hh = Math.floor(left / 60), mm = left % 60;
  return '2027 starts in ' + (hh && mm ? hh + ' h ' + mm + ' min' : hh ? hh + ' h' : mm + ' min');
}

// What the page gets: the period shown now (or the demo one), and whether to ship the small script and the layers.
// The script ships until the last period ends, so a page left open can start, switch and end a period by itself.
// After LAST_UNTIL nothing at all is rendered.
export function festiveFor(date = new Date(), demo = null) {
  const id = demo ? DEMO_PERIODS[demo] : null;
  if (id) return { period: PERIODS.find((p) => p.id === id), demo: id, ship: true };
  const d = amsterdamParts(date).date;
  return { period: periodOn(d), demo: null, ship: d < LAST_UNTIL };
}

// Deterministic flakes: left %, size px, duration s, delay s (negative: already falling), drift vw, opacity.
export function flakes(n = 36) {
  const out = [];
  let seed = 7;
  const r = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (let i = 0; i < n; i++) {
    const d = 14 + r() * 14;
    out.push({ x: +(r() * 100).toFixed(1), s: +(3 + r() * 4).toFixed(1), d: +d.toFixed(1), dl: -+(r() * d).toFixed(1), dx: +(r() * 8 - 4).toFixed(1), o: +(0.35 + r() * 0.35).toFixed(2) });
  }
  return out;
}

// Fireworks: six bursts at the top and the sides, one every 5 s in a 30 s cycle; each is visible about 4 s, so never
// two at once. Twelve soft gold sparks per burst open slowly and fade. No flash: small sparks, opacity at most .7,
// fade-in over 0.9 s.
export const FW_CYCLE_S = 30;
export const BURSTS = [
  { x: 14, y: 16, r: 64 }, { x: 84, y: 12, r: 72 }, { x: 7, y: 52, r: 56 },
  { x: 92, y: 46, r: 60 }, { x: 34, y: 9, r: 58 }, { x: 66, y: 20, r: 66 },
];

const FLAKE_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2"/></svg>';
const SPARK_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/></svg>';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The line in the header (each refresh renders it from the date; the script keeps it current between).
// nowLocal: the model's Amsterdam time, "2026-12-31T19:48:00".
export function festMessage(f, nowLocal) {
  const p = f?.period;
  if (!p) return '';
  const a = { hour: Number(String(nowLocal).slice(11, 13)) || 0 };
  const mins = Number(String(nowLocal).slice(14, 16)) || 0;
  return `<div class="fest-msg"><div class="fest-line">${esc(p.line)}</div><div class="fest-count"${p.countdown ? '' : ' hidden'}>${p.countdown ? esc(countdownText(a.hour, mins)) : ''}</div></div>`;
}

export function festToggle(f) {
  if (!f?.ship) return '';
  const p = f.period;
  return `<span class="fest-tg"${p ? '' : ' hidden'}> · <button type="button" class="snow-toggle" id="snow-toggle" aria-pressed="true" title="${esc(p ? p.toggle : '')}">${p?.anim === 'snow' ? FLAKE_SVG : SPARK_SVG}<span class="tg-label">${esc(p ? p.toggle : '')}</span></button></span>`;
}

// Layers and the script. Outside #main, so a refresh does not restart them.
export function festLayers(f) {
  if (!f?.ship) return '';
  const snow = flakes().map((k) => `<i style="--x:${k.x}%;--s:${k.s}px;--d:${k.d}s;--dl:${k.dl}s;--dx:${k.dx}vw;--o:${k.o}"></i>`).join('');
  const fw = BURSTS.map((b, i) => `<div class="fw-burst" style="left:${b.x}%;top:${b.y}%;--r:${b.r}px;--dl:${i * (FW_CYCLE_S / BURSTS.length)}s">${Array.from({ length: 12 }, (_, k) => `<i style="--a:${k * 30 + (k % 2 ? 15 : 0)}deg;--k:${k % 2 ? 0.62 : 1}"></i>`).join('')}</div>`).join('');
  return `<div class="snow fx" id="snow" aria-hidden="true">${snow}</div><div class="fireworks fx" id="fireworks" aria-hidden="true">${fw}</div>
<script>(()=>{const P=${JSON.stringify(PERIODS)},DEMO=${JSON.stringify(f.demo || '')},LAST=${JSON.stringify(LAST_UNTIL)},K="cockpit-snow",root=document.documentElement;
${countdownText.toString()}
let off=false;try{off=localStorage.getItem(K)==='off';}catch(_){}
const btn=document.getElementById('snow-toggle'),wrap=document.querySelector('.fest-tg');
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Amsterdam',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const ams=()=>{const o={};fmt.formatToParts(new Date()).forEach((x)=>{o[x.type]=x.value;});return {d:o.year+'-'+o.month+'-'+o.day,h:+o.hour,m:+o.minute};};
const esc=(s)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;');
let tm=null;
function apply(){const a=ams();const p=DEMO?P.find((x)=>x.id===DEMO):P.find((x)=>a.d>=x.from&&a.d<x.until);
root.classList.toggle('fx-snow',!!p&&p.anim==='snow');root.classList.toggle('fx-fireworks',!!p&&p.anim==='fireworks');root.classList.toggle('snow-off',off);
if(wrap)wrap.hidden=!p;if(btn){btn.setAttribute('aria-pressed',off?'false':'true');if(p){btn.title=p.toggle;const l=btn.querySelector('.tg-label');if(l)l.textContent=p.toggle;}}
let msg=document.querySelector('.fest-msg');
if(!p){if(msg)msg.remove();}else{if(!msg){const top=document.querySelector('header.top .greet');if(top){top.insertAdjacentHTML('afterend','<div class="fest-msg"><div class="fest-line"></div><div class="fest-count" hidden></div></div>');msg=document.querySelector('.fest-msg');}}
if(msg){const ln=msg.querySelector('.fest-line'),ct=msg.querySelector('.fest-count');if(ln&&ln.textContent!==p.line)ln.textContent=p.line;if(ct){ct.hidden=!p.countdown;ct.textContent=p.countdown?countdownText(a.h,a.m):'';}}}
if(!DEMO&&a.d>=LAST){['snow','fireworks'].forEach((id)=>{const e=document.getElementById(id);if(e)e.remove();});if(wrap)wrap.remove();if(msg)msg.remove();clearInterval(tm);}}
if(btn)btn.onclick=()=>{off=!off;try{localStorage.setItem(K,off?'off':'on');}catch(_){}apply();};
apply();tm=setInterval(apply,15000);})();</script>`;
}

export const FEST_CSS = `
.fest-msg{grid-column:3;display:flex;flex-wrap:wrap;justify-content:center;align-items:baseline;gap:0 .8rem;text-align:center}
.fest-line{font-family:var(--display);color:var(--gold);font-size:1.25rem;line-height:1.3}
.fest-count{color:var(--muted);font-size:.9rem;font-variant-numeric:tabular-nums}
/* No room next to the greeting: the message gets its own line, still in the header. */
@media (max-width:1250px){.fest-msg{grid-column:1/-1;grid-row:2}}
@media (max-width:700px){.fest-line{font-size:1.05rem}}
.fx{display:none;position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:15}
.fx-snow .snow,.fx-fireworks .fireworks{display:block}
.snow i{position:absolute;top:0;left:var(--x);width:var(--s);height:var(--s);margin-top:-12px;border-radius:50%;background:#fff;opacity:var(--o);animation:snowfall var(--d) linear var(--dl) infinite;will-change:transform}
@keyframes snowfall{from{transform:translate3d(0,0,0)}to{transform:translate3d(var(--dx),calc(100vh + 24px),0)}}
.fw-burst{position:absolute;width:0;height:0;opacity:0;animation:fwfade ${FW_CYCLE_S}s linear var(--dl) infinite}
.fw-burst i{position:absolute;left:0;top:-1px;width:12px;height:3px;border-radius:2px;background:linear-gradient(90deg,rgba(233,196,106,0),#e9c46a);box-shadow:0 0 6px rgba(233,196,106,.5);transform-origin:0 50%;transform:rotate(var(--a)) translateX(0);animation:fwspark ${FW_CYCLE_S}s cubic-bezier(.2,.7,.3,1) var(--dl) infinite;will-change:transform}
@keyframes fwfade{0%{opacity:0}3%{opacity:.7}9%{opacity:.45}13%{opacity:0}100%{opacity:0}}
@keyframes fwspark{0%{transform:rotate(var(--a)) translateX(0)}12%{transform:rotate(var(--a)) translateX(calc(var(--r) * var(--k)))}100%{transform:rotate(var(--a)) translateX(calc(var(--r) * var(--k)))}}
.snow-off .fx,body.ringing .fx{display:none!important}
@media (prefers-reduced-motion: reduce){.fx{display:none!important}}
.snow-toggle{display:inline-flex;align-items:center;gap:.3rem;background:none;border:0;color:var(--muted);font:inherit;padding:.15rem .3rem;cursor:pointer;vertical-align:middle;border-radius:.3rem}
.snow-toggle:hover{color:var(--gold)}.snow-toggle:focus-visible{outline:2px solid var(--gold)}
.snow-off .snow-toggle{opacity:.6}
`;
