// Christmas snow and message (Rik, 2026-12-24: "een leuke sneeuwanimatie ... met fijne kerstdagen, maar dan het Engels
// voor iedereen"). Only from 24 Dec 00:00 up to 27 Dec 00:00, Europe/Amsterdam, decided from the date, so it goes away
// by itself. ?demo=snow on previews shows it on any date. Pure CSS animation, no library, nothing external.
import { amsterdamParts } from './time.js';

export const XMAS_FROM = '2026-12-24';
export const XMAS_UNTIL = '2026-12-27'; // exclusive
export const XMAS_MESSAGE = 'Merry Christmas and happy holidays, everyone.'; // Rik's exact text (2026-12-24): plain and warm, no joke

export function isFestive(date = new Date()) {
  const d = amsterdamParts(date).date;
  return d >= XMAS_FROM && d < XMAS_UNTIL;
}

// Deterministic flakes (same page every time): left %, size px, duration s, delay s (negative: already falling), drift
// vw, opacity.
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

const FLAKE_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2"/></svg>';

// The snow layer and its script. Lives outside #main, so a refresh does not restart it.
export function snowHtml(until) {
  const f = flakes().map((k) => `<i style="--x:${k.x}%;--s:${k.s}px;--d:${k.d}s;--dl:${k.dl}s;--dx:${k.dx}vw;--o:${k.o}"></i>`).join('');
  return `<div class="snow" id="snow" aria-hidden="true">${f}</div>
<script>(()=>{const K="cockpit-snow",root=document.documentElement,until=${JSON.stringify(until || '')};
let off=false;try{off=localStorage.getItem(K)==='off';}catch(_){}
const btn=document.getElementById('snow-toggle');
const show=()=>{root.classList.toggle('snow-off',off);if(btn){btn.setAttribute('aria-pressed',off?'false':'true');}};show();
if(btn)btn.onclick=()=>{off=!off;try{localStorage.setItem(K,off?'off':'on');}catch(_){}show();};
const day=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Amsterdam'});
const end=()=>{if(until&&day()>=until){['snow','snow-toggle'].forEach((id)=>{const e=document.getElementById(id);if(e)e.remove();});document.querySelectorAll('.xmas-msg').forEach((e)=>e.remove());clearInterval(tm);}};
const tm=setInterval(end,30000);end();})();</script>`;
}

export function snowToggle() {
  return ` · <button type="button" class="snow-toggle" id="snow-toggle" aria-pressed="true" title="Snow on/off">${FLAKE_SVG}<span>Snow on/off</span></button>`;
}

export function xmasMessage() {
  return `<div class="xmas-msg">${XMAS_MESSAGE}</div>`;
}

export const SNOW_CSS = `
.xmas-msg{font-family:var(--display);color:var(--gold);font-size:1.25rem;line-height:1.3;text-align:center;margin:.2rem 1rem .9rem}
@media (max-width:700px){.xmas-msg{font-size:1.05rem;margin:.1rem .8rem .7rem}}
.snow{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:15}
.snow i{position:absolute;top:0;left:var(--x);width:var(--s);height:var(--s);margin-top:-12px;border-radius:50%;background:#fff;opacity:var(--o);animation:snowfall var(--d) linear var(--dl) infinite;will-change:transform}
@keyframes snowfall{from{transform:translate3d(0,0,0)}to{transform:translate3d(var(--dx),calc(100vh + 24px),0)}}
.snow-off .snow,body.ringing .snow{display:none}
@media (prefers-reduced-motion: reduce){.snow{display:none}}
.snow-toggle{display:inline-flex;align-items:center;gap:.3rem;background:none;border:0;color:var(--muted);font:inherit;padding:.15rem .3rem;cursor:pointer;vertical-align:middle;border-radius:.3rem}
.snow-toggle:hover{color:var(--gold)}.snow-toggle:focus-visible{outline:2px solid var(--gold)}
.snow-off .snow-toggle{opacity:.6}
`;
