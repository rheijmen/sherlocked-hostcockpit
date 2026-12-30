// A small confetti burst behind the dialog when the new-review line in the notices bar is opened (Rik, 2026-12-29:
// "als je de link opent met 'latest review' dat je dan een klein confetti explosie achter de modal kunt laten zien").
// Only the notice marked data-confetti (the review notice). Same rules as the snow: CSS transform/opacity only, nothing
// external, pointer-events none, aria-hidden; skipped for reduced motion, when this computer switched the animation off
// (cockpit-snow=off) and while a call rings.
//
// Layering: the dialog sits in the top layer above its dark ::backdrop. A popover="manual" layer opened just before
// showModal() also sits in the top layer, under the dialog and its backdrop. For this one opening the layer carries the
// dark background itself and the dialog's backdrop is transparent, so the pieces show above the dark and below the
// dialog box. After the burst (or at close) the dialog's own backdrop comes back and the layer goes, in the same frame.
// Browsers without popover: no confetti, the dialog opens as always.

export const CONFETTI_COLOURS = ['#d4a52a', '#e8c21a', '#3fa35f', '#ab78e6', '#4a90e2']; // cockpit gold + the four rooms
export const CONFETTI_PIECES = 36;
export const CONFETTI_MS = 1200; // pieces last 0.8-1.1 s (Rik, 2026-12-30: burst and fade, no falling)

export const CONFETTI_CSS = `
.cf-layer{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:rgba(0,0,0,.7);overflow:hidden;pointer-events:none}
.cf-layer i{position:absolute;left:50%;top:45%;width:7px;height:11px;margin:-5px 0 0 -3px;border-radius:1.5px;background:var(--c);opacity:0;animation:cfburst var(--t) cubic-bezier(.25,.6,.6,1) forwards;will-change:transform,opacity}
@keyframes cfburst{0%{opacity:0;transform:translate(0,0) rotate(0)}8%{opacity:.9}40%{opacity:.9}75%{opacity:0}100%{opacity:0;transform:translate(var(--dx),var(--dy)) rotate(var(--r))}}
dialog.msg.cf-open::backdrop{background:transparent}
body.ringing .cf-layer i{display:none}
@media (prefers-reduced-motion: reduce){.cf-layer i{display:none}}
`;

// Client part: cfStart(el, dlg) before showModal(); cfEnd() on close. Shipped as text inside the page script.
export function confettiClient() {
  return `
const CF_COL=${JSON.stringify(CONFETTI_COLOURS)};let cfLayer=null,cfTimer=null,cfDlg=null;
function cfEnd(){clearTimeout(cfTimer);cfTimer=null;if(cfDlg)cfDlg.classList.remove('cf-open');if(cfLayer){try{cfLayer.hidePopover();}catch(_){}cfLayer.remove();cfLayer=null;}cfDlg=null;}
function cfStart(el,dlg){cfEnd();if(!el||!el.dataset||el.dataset.confetti!=='1'||!dlg)return false;
if(!HTMLElement.prototype.hasOwnProperty('popover'))return false;
if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return false;
try{if(localStorage.getItem('cockpit-snow')==='off')return false;}catch(_){}
if(document.body.classList.contains('ringing'))return false;
const L=document.createElement('div');L.className='cf-layer';L.setAttribute('popover','manual');L.setAttribute('aria-hidden','true');
let h='';for(let i=0;i<${CONFETTI_PIECES};i++){const a=Math.random()*Math.PI*2,d=28+Math.random()*30;
h+='<i style="--c:'+CF_COL[i%CF_COL.length]+';--dx:'+(Math.cos(a)*d*1.25).toFixed(1)+'vmin;--dy:'+(Math.sin(a)*d-8).toFixed(1)+'vmin;--r:'+Math.round(Math.random()*540-270)+'deg;--t:'+(0.8+Math.random()*0.3).toFixed(2)+'s"></i>';}
L.innerHTML=h;document.body.appendChild(L);try{L.showPopover();}catch(_){L.remove();return false;}
cfLayer=L;cfDlg=dlg;dlg.classList.add('cf-open');cfTimer=setTimeout(cfEnd,${CONFETTI_MS});return true;}
`;
}
