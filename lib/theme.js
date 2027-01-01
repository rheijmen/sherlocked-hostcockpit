// All styling in one place. Based on the Sherlocked Booking Portal (brandbook tokens; fonts
// formerly an Adobe Fonts kit, now Playfair Display + Lato): black page, white text, gold display serif, warm-black panels with a sturdy
// brown border. Kept quiet on purpose (Rik, 2026-12-09): as few colour accents as possible; where colour
// helps it is a fine line (room accent, current game, NL language, unpaid, notes).
// Browser-tab icon from the Sherlocked OS logo, gold on black (Rik, 2026-12-12). Raster only: the logo exists as PNG.
export const ICON_LINKS = '<link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png"><link rel="icon" type="image/png" sizes="16x16" href="/favicon-16.png"><link rel="apple-touch-icon" href="/apple-touch-icon.png"><meta name="theme-color" content="#000000">';
// Cockpit fonts (Rik, 2026-12-16: "ik kies dan voor Playfair vanaf nu"): Playfair Display for titles, Lato for text,
// SIL OFL 1.1, self-hosted from public/brand/fonts (no third-party requests). The Adobe Fonts kit is gone.
// Lato has no 600: its 700 file serves 600 too. /brand/fonts/ is reachable outside the IP gate (public font files)
// so the No access and login pages use the same fonts.
const FF = '/brand/fonts/';
export const FONT_FACES = [
  ['Playfair Display', 400, 'playfair-display-latin-400-normal.woff2'], ['Playfair Display', 500, 'playfair-display-latin-500-normal.woff2'],
  ['Lato', 400, 'lato-latin-400-normal.woff2'], ['Lato', 600, 'lato-latin-700-normal.woff2'], ['Lato', 700, 'lato-latin-700-normal.woff2'],
].map(([f, w, file]) => `@font-face{font-family:"${f}";font-style:normal;font-weight:${w};font-display:swap;src:url(${FF}${file}) format("woff2")}`).join('');
export const FONT_STACK_BODY = '"Lato",ui-sans-serif,system-ui,sans-serif';
export const FONT_STACK_DISPLAY = '"Playfair Display",ui-serif,Georgia,serif';
// First paint needs the body text and the titles: preload Lato 400 and Playfair 500.
export const FONT_LINK = `<link rel="preload" href="${FF}lato-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="${FF}playfair-display-latin-500-normal.woff2" as="font" type="font/woff2" crossorigin><style>${FONT_FACES}</style>`;

export const CSS = `
:root{--ink:#000;--panel:#15110d;--panel-dim:#100c08;--border:#5e452c;--mahogany:#7b3c1d;--brass:#aa7d51;--gold:#daa520;
--sand:#d3c99c;--cream:#ffe8d4;--paper:#fff;--muted:#cfc6b8;--danger:#ff8a7a;--accent:var(--gold);
--line:rgba(170,125,81,.35);--line-soft:rgba(255,255,255,.08);--body:"Lato",ui-sans-serif,system-ui,sans-serif;--display:"Playfair Display",ui-serif,Georgia,serif}
*{box-sizing:border-box}html,body{margin:0}
/* The hidden attribute always wins over a class's display (2026-12-23: .btn-quiet{display:inline-block} drew hidden
   buttons in the notice dialog, an empty translate button and a live "Close and delete note"). */
[hidden]{display:none!important}
body{background:var(--ink);color:var(--paper);font-family:var(--body);font-size:19px;line-height:1.45;-webkit-font-smoothing:antialiased}
a{color:inherit}button{font:inherit;color:inherit}
h1,h2,h3{font-family:var(--display);font-weight:500;color:var(--gold);line-height:1.1;margin:0;letter-spacing:-.01em}
.panel{background:var(--panel);border:1px solid var(--line);border-radius:.5rem}

/* Notices */
#notices:empty{display:none}
/* Live desk call (backlog B2): only the hotline card shows it (glow + shaking handset); the notices bar stays as is. */
.live-call{display:flex;justify-content:center;align-items:center;gap:.6rem;padding:.55rem 1.5rem;min-height:3rem;background:var(--gold);color:var(--ink);font-size:1.12rem;font-weight:600}
.live-call[hidden]{display:none}.live-call b{font-weight:800}.live-call .lc-who{font-variant-numeric:tabular-nums}.lc-ic{display:inline-flex;color:#b4500a}
body.ringing #notices{display:none}
.lc-ic svg,.st-ringing svg{animation:ring-wiggle 1.2s ease-in-out infinite;transform-origin:50% 60%}
@keyframes ring-wiggle{0%,60%,100%{transform:rotate(0)}10%,30%,50%{transform:rotate(-12deg)}20%,40%{transform:rotate(12deg)}}
@keyframes card-glow{0%,100%{background-color:var(--panel)}50%{background-color:#3a2410}}
.missed.ringing{animation:card-glow 2.4s ease-in-out infinite;border-color:#e07a1f}
.mc-live[hidden]{display:none}.mc-ring{display:flex;align-items:center;gap:.75rem;padding:.45rem 0 .55rem;font-weight:600;color:var(--paper)}
.st-ringing{color:#f0892a;animation:ring-pulse 1.2s ease-in-out infinite}.mc-ring-who{flex:0 1 auto;font-size:1rem;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mc-ring .st-word{margin:0;white-space:nowrap;border-color:#f0892a;color:#f0892a}
@keyframes ring-pulse{0%,100%{opacity:1}50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){.missed.ringing,.st-ringing,.st-ringing svg,.lc-ic svg{animation:none}}
#notices{background:var(--gold);color:var(--ink);font-size:1.12rem;font-weight:600}
.ticker{display:flex;align-items:center;gap:.75rem;padding:.55rem 1.5rem;min-height:3rem}
.tk-items,.ticker.single{position:relative;flex:1;display:grid}
.notice{grid-area:1/1;opacity:0;visibility:hidden;transition:opacity .3s ease,visibility 0s linear .3s;pointer-events:none;
line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.notice.on{opacity:1;visibility:visible;transition:opacity .3s ease .3s,visibility 0s linear .3s;pointer-events:auto}
.notice.fault{color:#5a1200}
.ntc-tag{display:inline-block;background:#a8231a;color:#fff;border-radius:.3rem;padding:.05rem .5rem;margin-right:.35rem;font-size:.85em;font-weight:700;white-space:nowrap}
.tk-prev,.tk-next{display:flex;align-items:center;justify-content:center;align-self:center;padding:0 0 .12em;background:#5e3a1c;border:0;border-radius:50%;width:1.9rem;height:1.9rem;line-height:1;font-size:1.35rem;color:#f0c419;cursor:pointer;flex:none}
.tk-prev:hover,.tk-next:hover{background:#7b3c1d}.tk-count{font-size:.85rem;font-weight:400;flex:none}
@media (prefers-reduced-motion:reduce){.notice,.notice.on{transition:none}}
/* Notice with a detail (decision 23): tappable, a quiet "More >" at the end. */
.notice.has-detail{cursor:pointer}.notice-more{font-weight:700;text-decoration:underline;text-underline-offset:2px;margin-left:.4rem;white-space:nowrap}
.ntc-dlg{width:min(34rem,92vw)}.ntc-dlg h3{font-size:1.35rem;margin:0 0 .6rem;color:var(--gold)}
.ntc-body{white-space:pre-wrap;margin:0 0 .8rem;line-height:1.45}.ntc-link{margin:0 0 .4rem}.ntc-link a{color:var(--paper);text-decoration:underline;text-decoration-color:var(--gold)}
#ntc-dlg .ntc-actions,#ct-dlg .ntc-actions{justify-content:center;border-top:1px solid var(--line);margin-top:.8rem;padding-top:.8rem}

/* Header */
.top{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:1.5rem;padding:.9rem 1.5rem;border-bottom:1px solid var(--line)}
.top img{height:46px;width:auto}
.greet{font-family:var(--display);font-size:2rem;color:var(--gold)}
.greet .who{color:var(--paper)}
.clock{text-align:right;font-size:2rem;font-weight:600;font-variant-numeric:tabular-nums;line-height:1}
.updated{font-size:.85rem;font-weight:400;color:var(--muted);margin-top:.25rem}
.stale .updated{color:var(--danger);font-weight:700}
.error,.stale-banner{margin:1rem 1.5rem 0;padding:.7rem 1rem;border:1px solid var(--danger);border-radius:.5rem}
.error a,.stale-banner a{color:var(--paper)}

/* Layout: main card + side cards */
.layout{display:grid;grid-template-columns:minmax(0,1fr) 25rem;gap:1.25rem;padding:1.25rem 3rem 2rem 1.5rem}
.room-full{display:none}
.room-full.is-main{display:block}
.room-full .head{display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;padding:1rem 1.4rem .5rem}
.head-right{text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:.4rem;padding-top:.35rem}
.room-full h2{font-size:2.6rem}
.turbo{font-family:var(--body);font-size:.8rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;vertical-align:.6em;border:1px solid var(--gold);color:var(--gold);border-radius:.3rem;padding:.1rem .45rem}
.back{display:none;background:none;border:1px solid var(--line);border-radius:.4rem;padding:.25rem .7rem;color:var(--muted);cursor:pointer;font-size:.9rem}
.room-full:not(.is-home) .back{display:inline-block}
.hostline{color:var(--muted);font-size:.82rem}
.hostline .dim{white-space:nowrap}.host-sep{color:var(--muted);opacity:.7;margin:0 .1rem}
.nohost{font-size:.85rem;line-height:1.35;margin:0 0 .7rem;color:var(--muted)}.nohost .nh-main{color:var(--gold)}
.nh-link{color:var(--paper);text-decoration:underline;text-decoration-color:var(--gold);text-underline-offset:2px}
.tm-nohost{flex-basis:100%;margin:0}.nh-side{color:var(--gold);font-size:.8rem;margin-left:.3rem;white-space:nowrap}
.fb-label{display:block;font-size:.85rem;color:var(--muted);margin:.5rem 0 .2rem}.fb-check{display:flex;align-items:center;gap:.45rem;margin:.55rem 0 .2rem;font-size:.95rem;cursor:pointer}.fb-panel .fb-check input{width:auto;margin:0;accent-color:var(--gold)}
.hostline .h{color:var(--paper);font-weight:600}
.games{padding:.4rem 1.4rem 1.4rem}
.label{font-size:.8rem;text-transform:uppercase;letter-spacing:.12em;color:var(--muted);margin:1rem 0 .4rem}

.game{position:relative;display:grid;grid-template-columns:7rem 1fr;gap:0 1rem;align-items:baseline;text-decoration:none;background:var(--panel-dim);
border:1px solid var(--line-soft);border-radius:.5rem;padding:.75rem 1rem;margin-bottom:.5rem}
.game:hover{border-color:var(--line)}
.game.big{padding:1.2rem 1.25rem 1rem}

.game.dim{background:transparent}.game.dim .g-time,.game.dim .g-name,.game.dim .g-meta{color:var(--muted)}
.g-time{font-family:var(--display);font-size:1.6rem;color:var(--paper);font-variant-numeric:tabular-nums;line-height:1}
.game.big .g-time{font-size:2.6rem}
.g-end{font-family:var(--body);font-size:.85rem;color:var(--muted);margin-top:.35rem}
.g-left .lang{margin-top:.7rem}
.g-name{font-size:1.25rem;font-weight:600}.game.big .g-name{font-size:1.7rem}
.g-meta{color:var(--paper);font-weight:600;font-size:1rem;margin-top:.15rem;font-variant-numeric:tabular-nums}
.g-side{text-align:right;color:var(--muted);font-size:.95rem;white-space:nowrap}
.g-side .count{display:block;color:var(--paper);font-weight:600}
.lang{display:inline-block;font-size:.72em;font-weight:700;letter-spacing:.05em;padding:.08rem .45rem;border-radius:.3rem;vertical-align:.15em;
border:1px solid var(--line);color:var(--muted)}
.lang-nl{background:var(--gold);border-color:var(--gold);color:#000}
.note{margin-top:.45rem;color:var(--muted);font-weight:400;font-size:1rem}
.note-all{margin-top:.3rem}.note-all summary{cursor:pointer;font-size:.85em;text-decoration:underline}
.pay{margin-top:.45rem;display:inline-block;padding:.15rem .55rem;border-radius:.3rem;border:1px solid var(--gold);color:var(--paper);font-weight:600;font-size:.95rem}
.empty{color:var(--muted);padding:.5rem 0}

/* Time bar on top of a card (design 2026-12-09): fills from the right, shrinking as time runs out. */
.tbar{position:absolute;left:0;right:0;top:0;height:3px;border-radius:.5rem .5rem 0 0;overflow:hidden}
.tbar.track{background:var(--border)}
.tbar i{position:absolute;right:0;top:0;bottom:0;width:0;background:var(--accent);transition:width .6s linear}
.tbar.side{height:3px}.tbar.side i{background:var(--accent)}
.tleft{position:absolute;right:.75rem;top:.45rem;font-size:.8rem;color:var(--accent);font-weight:600}
.g-rel{margin-top:.3rem;font-size:.8rem;color:var(--muted);font-variant-numeric:tabular-nums}
.game.free{padding-top:.55rem;padding-bottom:.55rem}
.game.free .g-time{font-size:1.3rem;color:var(--muted)}.free-label{font-size:1rem;color:var(--muted)}
.g-day{grid-column:1/-1;font-size:.8rem;color:var(--muted);margin-bottom:.25rem}
.logo{display:block;line-height:0}.top .logo img{height:52px;width:auto}
.back-card{display:inline-block;position:absolute;right:.9rem;bottom:.8rem}
.game.reset-row{padding-top:.75rem;padding-bottom:.6rem;cursor:default}
.reset-row .g-time{font-size:1.3rem;color:var(--muted)}
.reset-row .g-name{font-size:1.15rem}.reset-who{color:var(--muted);font-size:.9rem;font-weight:400}
.reset-row .tbar i{background:var(--brass)}.reset-row .tleft{color:var(--brass)}
.reset-row.overlap .g-name{color:var(--danger);font-size:1rem}
.btn-quiet{display:inline-block;background:none;border:1px solid var(--line);border-radius:.4rem;padding:.25rem .7rem;color:var(--muted);cursor:pointer;font-size:.9rem;text-decoration:none}
.btn-quiet:hover{color:var(--paper);border-color:var(--brass)}.cal-link{margin-top:.8rem}
/* One calendar button, next to the room title (Rik, 2026-12-14). */
.room-full .head{flex-wrap:wrap}.head-cal{margin:0;align-self:center}.room-full .head h2+.head-cal{margin-right:auto}
.rc-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:0 .75rem}
.tleft.side{position:static;white-space:nowrap}
.host-btn:hover{text-decoration:underline;text-decoration-color:var(--gold)}

/* Side cards */
.side{display:flex;flex-direction:column;gap:1rem}
.room-card{position:relative;display:block;width:100%;text-align:left;cursor:pointer;padding:.9rem 1.1rem 1rem}
.room-card:hover{border-color:var(--line);background:#1a1510}
.room-card.is-main{display:none}
.room-card h3{font-size:1.5rem;display:flex;justify-content:space-between;align-items:baseline}
.room-card h3 small{font-family:var(--body);font-size:.8rem;color:var(--muted);font-weight:400}
.rc-line{margin-top:.35rem;font-size:1rem;color:var(--muted)}.rc-line b{color:var(--paper);font-weight:600}
.rc-host{margin-top:.4rem;font-size:.95rem;color:var(--muted)}

.card{padding:.9rem 1rem}
.card h3{font-size:1.25rem;margin-bottom:.4rem}
.oncall{white-space:normal}
.today-box{border:1px solid var(--line);border-radius:.5rem;padding:.6rem .6rem .2rem;background:rgba(255,255,255,.015)}
.tm-row{position:sticky;bottom:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap;margin:1.4rem -.2rem 0;padding:.55rem .6rem;background:var(--panel);border-top:1px solid var(--line);border-radius:.4rem;box-shadow:0 -10px 18px rgba(0,0,0,.55)}
.tm-row .label{margin:0}
.tm-date{text-transform:none;letter-spacing:0;color:var(--paper);font-size:.95rem}
.tm-toggle{white-space:nowrap}
.tm-box{margin-top:.5rem;border:1px dashed var(--line);border-radius:.5rem;padding:.6rem .6rem .2rem}
.tm-box[hidden]{display:none}.tm-loading{margin:.2rem 0 .5rem}
body,h1,h2,h3,h4,.greet,.g-time,#clock,.mc-time,.tleft,.pc-when,.phone{font-variant-numeric:lining-nums tabular-nums}
.missed .mc-row[data-row-open]{cursor:pointer;border-radius:.3rem;margin:0 -.4rem;padding-left:.4rem;padding-right:.4rem}
.missed .mc-row[data-row-open]:hover{background:rgba(218,165,32,.07)}
.missed .mc-row[data-row-open]:focus-visible{outline:2px solid var(--gold);outline-offset:-2px}
.mc-vm.pc-vm{font-size:1.35rem;line-height:1.5;display:block;-webkit-line-clamp:none;line-clamp:none;overflow:visible}
.game:not([data-href]){cursor:default}.g-open{cursor:pointer;border-radius:.25rem}.g-open:hover,.g-open:focus-visible{text-decoration:underline;text-decoration-color:var(--gold);text-underline-offset:3px}
.g-actions{margin-top:.45rem}.g-qb{font-size:.82rem;padding:.15rem .55rem}
.ho-who{text-transform:none;letter-spacing:0;font-size:.95rem;color:var(--muted)}.ho-who b{color:var(--paper);font-weight:600}
.ho-btn{background:none;border:1px solid var(--line);color:var(--gold);border-radius:.35rem;padding:.15rem .35rem;margin-left:.5rem;cursor:pointer;vertical-align:middle;line-height:0}
.ho-btn:hover{border-color:var(--gold)}
.ho-prompt{display:inline-flex;align-items:center;gap:.4rem;background:none;border:0;color:var(--gold);font:inherit;font-size:.95rem;cursor:pointer;padding:0;margin:0 0 .5rem}
.ho-prompt[hidden]{display:none}
.ho-dlg{width:min(34rem,92vw)}.ho-dlg h3{color:var(--gold);margin:0 0 .6rem}.ho-dlg textarea{width:100%;box-sizing:border-box;font:inherit;font-size:1.05rem;padding:.6rem;border-radius:.4rem;border:1px solid var(--line);background:var(--ink);color:var(--paper);resize:vertical}
.ho-del.confirm{border-color:var(--danger);color:var(--danger)}
.ho-meta{text-align:right;font-size:.85rem}.ho-rule{font-size:.95rem;margin:.4rem 0;color:var(--paper);border-left:2px solid var(--gold);padding-left:.6rem}
#ho-dlg .ntc-actions{justify-content:center;border-top:1px solid var(--line);margin-top:.8rem;padding-top:.8rem}
.ho-env{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.72);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.1rem}
.ho-env[hidden]{display:none}
.ho-card{position:relative;width:300px;height:190px;border:0;padding:0;border-radius:6px;cursor:pointer;box-shadow:0 18px 50px rgba(0,0,0,.6);animation:ho-in .6s ease-out;
background:linear-gradient(to top right,#d9c7a2 50%,transparent 50%) left bottom/50% 62% no-repeat,linear-gradient(to top left,#d9c7a2 50%,transparent 50%) right bottom/50% 62% no-repeat,#eadcc0}
.ho-paper{position:absolute;left:8%;right:8%;top:10%;bottom:10%;background:#fffaf0;border-radius:3px;z-index:0;transition:transform .55s ease .25s}
.ho-flap{position:absolute;left:0;top:0;width:100%;height:62%;background:#cdb68a;clip-path:polygon(0 0,100% 0,50% 100%);transform-origin:top;transition:transform .45s ease;z-index:2}
.ho-seal{position:absolute;left:50%;top:56%;width:36px;height:36px;margin:-18px 0 0 -18px;border-radius:50%;background:var(--gold);z-index:3;box-shadow:inset 0 0 0 3px rgba(0,0,0,.18);transition:opacity .2s}
.ho-card.open .ho-flap{transform:rotateX(180deg);z-index:0}.ho-card.open .ho-seal{opacity:0}.ho-card.open .ho-paper{transform:translateY(-48%);z-index:1}
.ho-cap{color:#fff;font-size:1.25rem;text-align:center}.ho-cap span{display:block;font-size:.95rem;color:var(--muted);margin-top:.2rem}
@keyframes ho-in{from{transform:translateY(24px) scale(.94);opacity:0}to{transform:none;opacity:1}}
@media (prefers-reduced-motion:reduce){.ho-card{animation:none}.ho-flap,.ho-paper,.ho-seal{transition:none}}
.ld-wrap{display:inline-flex;align-items:center;gap:.5rem;color:var(--muted)}
.ld-dots{display:inline-flex;gap:.22rem}.ld-dots i{width:.38rem;height:.38rem;border-radius:50%;background:var(--gold);opacity:.3;animation:ld-pulse 1.2s ease-in-out infinite}
.ld-dots i:nth-child(2){animation-delay:.2s}.ld-dots i:nth-child(3){animation-delay:.4s}
@keyframes ld-pulse{0%,80%,100%{opacity:.25;transform:scale(.85)}40%{opacity:1;transform:scale(1)}}
.ld-toast{position:fixed;left:50%;bottom:1.2rem;transform:translateX(-50%);z-index:50;background:var(--panel);border:1px solid var(--line);border-radius:.5rem;padding:.6rem 1rem;box-shadow:0 6px 24px rgba(0,0,0,.5)}
.boot{min-height:70vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1rem;font-size:1.15rem}.boot img{height:min(288px,50vh);max-width:80vw;width:auto;object-fit:contain;opacity:.95}
.today-date{font-size:.55em;font-weight:400;color:var(--muted);margin-right:.6rem;letter-spacing:.01em}
.pc-vm-now .pc-when{color:var(--gold);font-size:.9rem}
#notices{position:relative;overflow:hidden;isolation:isolate}
/* Slow wave (Rik, 2027-01-01): soft light keeps rolling through the bar for every notice, one wave per 9 s. Never a blink.
   The strip is two bar widths with two equal crests and moves one width, so the loop has no seam. */
#notices::before{content:"";position:absolute;z-index:-1;top:0;bottom:0;left:0;width:200%;background:linear-gradient(90deg,#c98f12 0%,#ffdf6b 25%,#c98f12 50%,#ffdf6b 75%,#c98f12 100%);animation:ntc-wave 9s linear infinite}
@keyframes ntc-wave{from{transform:translateX(-50%)}to{transform:none}}
#notices.anim .notice{transition:none}
#notices.flash::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(100deg,transparent 0%,rgba(255,255,255,.5) 50%,transparent 100%);transform:translateX(-100%);animation:tk-sweep .8s ease-out forwards}
@keyframes tk-sweep{to{transform:translateX(100%)}}
.notice.on.slide{animation:tk-slide .45s ease-out}
@keyframes tk-slide{from{transform:translateX(1.2rem);opacity:0}to{transform:none;opacity:1}}
.notice.on.tw{animation:tk-tw var(--tw,1s) steps(var(--tws,30)) both}
@keyframes tk-tw{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@media (prefers-reduced-motion:reduce){#notices::before{display:none}#notices.flash::after,.notice.on.slide,.notice.on.tw,.ld-dots i{animation:none}.ld-dots i{opacity:.7}}
.contacts .ct-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:.15rem .5rem;padding:.4rem 0;border-bottom:1px solid var(--line)}
.contacts .ct-row[hidden],.ct-none[hidden]{display:none}
.contacts .ct-row:last-child{border-bottom:0}
.ct-topic{font-weight:600}.ct-name{color:var(--muted)}
.contacts .ct-row.urgent .ct-topic::before{content:"";display:inline-block;width:.45rem;height:.45rem;border-radius:50%;background:var(--gold);margin-right:.4rem;vertical-align:.12em}
.ct-ch{color:var(--muted)}.ct-link{text-decoration:none;color:var(--gold)}
.ct-note{margin-top:.5rem;font-size:.9rem}
.ct-all{margin-top:.6rem}
.ct-head{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap}.ct-head h3{margin:0}.ct-trello{white-space:nowrap;margin:0}
.contacts .ct-head,.ct-head{margin-bottom:.5rem}
.ct-dlg{width:min(40rem,92vw)}.ct-group{padding:.5rem 0;border-bottom:1px solid var(--line)}.ct-group:last-child{border-bottom:0}
.ct-group h4{margin:0 0 .3rem;font-size:1.05rem;color:var(--gold)}.ct-item{padding:.25rem 0}
.ct-tag{font-size:.75rem;border:1px solid var(--gold);color:var(--gold);border-radius:.3rem;padding:0 .35rem;vertical-align:.1em}
.missed .mc-row{display:flex;align-items:baseline;gap:.75rem;padding:.45rem 0;border-top:1px solid var(--line-soft);font-size:1rem}.missed .mc-row:first-of-type,.missed .mc-row.pg-first{border-top:0}
.mc-ic{flex:0 0 1.75rem;display:flex;justify-content:center;align-self:flex-start;padding-top:.05rem}.mc-time{min-width:3.2rem;font-size:1rem;font-variant-numeric:tabular-nums;color:var(--muted)}.mc-body{flex:1;min-width:0}.mc-unknown{font-weight:600}
.st-ic{display:inline-flex;align-items:center;vertical-align:middle;cursor:help}.st-ic svg{display:block}.st-missed{color:#d86a5c}.st-missed.called-back{opacity:.55}.st-answered,.st-outgoing{color:#6fa98a}.st-voicemail{color:var(--gold)}
.page-foot{text-align:center;color:var(--muted);font-size:.8rem;padding:1.5rem 1rem 1.2rem;font-variant-numeric:tabular-nums}.page-foot a{color:var(--muted);text-decoration:underline}.page-foot a:hover{color:var(--gold)}
.mc-line{display:flex;align-items:baseline;gap:.45rem;flex-wrap:wrap}.mc-line .phone,.mc-line .mc-unknown{font-weight:600;color:var(--paper);font-size:1rem;line-height:inherit}.mc-line .st-ic{align-self:center}.mc-line .st-word{margin:0}.chip{display:inline-block;font-size:.75rem;font-weight:700;letter-spacing:.02em;padding:.12rem .45rem;border-radius:.3rem;border:1px solid var(--line);color:var(--muted)}
.chip.st-missed{background:rgba(214,84,64,.18);border-color:var(--danger);color:#ffb3a6}.chip.st-missed.called-back{background:none;color:var(--muted);border-color:var(--line)}.chip.st-answered{border-color:var(--line-soft)}.chip.st-voicemail{border-color:var(--gold);color:var(--gold)}
.mc-vm{font-size:.9rem;color:var(--muted);font-style:italic;margin-top:.15rem;white-space:normal;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;max-width:100%}.mc-body{min-width:0}.mc-date{color:var(--gold);font-variant-numeric:tabular-nums}.mc-match.past{opacity:.7}
.pg-item[hidden]{display:none!important}.pager{display:flex;justify-content:center;align-items:center;gap:.4rem;margin-top:.7rem}.pg-dots{display:flex;align-items:center;gap:.7rem}.pg-dot{width:.7rem;height:.7rem;padding:0;border:0;border-radius:1rem;background:rgba(255,255,255,.22);cursor:pointer;overflow:hidden;transition:width .3s;box-shadow:0 0 0 .45rem transparent}.pg-dot.on{width:2.2rem}.pg-arrow{display:inline-flex;align-items:center;justify-content:center;width:2rem;height:2rem;padding:0;border:0;border-radius:50%;background:none;color:var(--muted);cursor:pointer}.pg-arrow:hover{color:var(--gold);background:rgba(255,255,255,.06)}.pg-arrow:focus-visible{outline:2px solid var(--gold)}.pg-dot i{display:block;height:100%;width:0;background:var(--gold);border-radius:1rem}.pg-dot:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
#tel.person{width:min(1180px,94vw);max-width:94vw;height:min(800px,90vh);max-height:90vh;overflow:hidden}#tel.person form{display:grid;height:100%;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);grid-template-rows:minmax(0,1fr) auto auto;grid-template-areas:'left right' 'status status' 'actions actions';column-gap:1.8rem}#tel.person .tel-left,#tel.person .tel-right{min-height:0;overflow:auto}#tel.person .tel-actions{justify-content:center;margin-top:.8rem}.pc-searching{font-size:.9rem;font-style:italic;margin-top:.6rem}.pc-st{font-weight:600;margin-left:.15rem}.pc-none{font-size:1.05rem;margin-top:1rem}#tel.person .tel-left{grid-area:left;border-right:1px solid var(--line-soft);padding-right:1.4rem}#tel.person .tel-right{grid-area:right}#tel.person .tel-actions{grid-area:actions}#tel.person .msg-status{grid-area:status}#tel.person .pc{max-height:none;overflow:visible}#tel.person .tabs{margin-top:0}
.pc-vm{white-space:normal}.mc-row.answered 
.pc{margin:.6rem 0 .2rem}.pc h4{font-size:.8rem;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:.8rem 0 .3rem;font-weight:700}
.pc-list{list-style:none;margin:0;padding:0}.pc-list li{padding:.3rem 0;border-top:1px solid var(--line-soft)}.pc-list li:first-child{border-top:0}.pc-list a{color:var(--paper);text-decoration:none}.pc-list a:hover{text-decoration:underline}.pc-list li.past{opacity:.55}
.pc-when{font-variant-numeric:tabular-nums;color:var(--muted);margin-right:.4rem}.pc-vm{font-style:normal;margin:.35rem 0 .2rem;padding:.5rem .75rem;border-left:2px solid var(--gold);background:rgba(218,165,32,.06);border-radius:0 .3rem .3rem 0;color:var(--paper);line-height:1.45}.chip.known{border-color:var(--gold);color:var(--gold)}a.chip.known{text-decoration:none;cursor:pointer}a.chip.known:hover{background:rgba(218,165,32,.12)}
.pc-mail{margin:.5rem 0 .2rem;font-size:1rem}.pc-mail a{color:var(--paper);text-decoration:underline;text-decoration-color:var(--line)}.pc-mail a:hover{text-decoration-color:var(--gold)}
.pc-list a{color:inherit;text-decoration:none}.pc-list a:hover{text-decoration:underline;text-decoration-color:var(--gold)}
/* Review highlights: one at a time, five lines, tap for the whole text */
.reviews[hidden]{display:none}.rv-open{cursor:pointer;border-radius:.3rem;margin:0 -.4rem;padding:.1rem .4rem}.rv-open:hover{background:rgba(218,165,32,.07)}.rv-open:focus-visible{outline:2px solid var(--gold);outline-offset:-2px}
.rv-top{display:flex;justify-content:space-between;align-items:baseline;gap:.75rem;flex-wrap:wrap}.rv-stars{color:var(--gold);letter-spacing:.12em;font-size:1rem}.rv-room{font-size:.9rem;font-weight:700;color:var(--paper);border-bottom:2px solid var(--accent)}
.rv-text{min-height:7.25em;margin:.4rem 0 .35rem;font-size:1rem;line-height:1.45;overflow:hidden;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;line-clamp:5}.rv-host{color:var(--gold);font-weight:700}.rv-foot{display:flex;justify-content:space-between;align-items:center;gap:.5rem;min-height:2.2rem;flex-wrap:wrap}.rv-tr{white-space:nowrap}.rv-who{font-size:.95rem;font-weight:600}.rv-who .dim{font-weight:400}.rv-sum{margin-top:.6rem;font-size:.85rem;text-align:center}
.hotline-num{font-variant-numeric:tabular-nums;white-space:nowrap}.mc-day{display:block;font-size:.75rem;line-height:1}.mc-match{font-size:.9rem;color:var(--muted)}.mc-more{margin-top:.3rem;font-size:.85rem}.dim{color:var(--muted)}.warn{color:var(--danger)}

/* Host name as action */
.host-btn{background:none;border:0;padding:0;font:inherit;font-weight:700;color:var(--paper);cursor:pointer}
.host-btn:hover{color:var(--gold)}

.host-plain,.host-co{font-weight:600;color:var(--paper)}.host-leaving{font-weight:400;color:var(--muted)}

#lnk-qrcode{width:150px;height:150px;background:#fff;border-radius:.3rem;flex:none}#lnk-qrcode svg{width:150px;height:150px;display:block}

/* Phone number as a hotspot, and its dialog */
.phone{background:none;border:0;padding:.05rem .35rem;margin:0 -.35rem;border-radius:.3rem;font:inherit;font-weight:inherit;color:inherit;cursor:pointer;font-variant-numeric:tabular-nums}
.phone:hover,.phone:focus-visible{background:rgba(255,255,255,.1);outline:1px solid var(--line)}
.game{cursor:pointer}
.tel-row{display:flex;align-items:center;gap:.75rem;margin:.4rem 0 .8rem;flex-wrap:wrap}.tel-num{font-size:1.6rem;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.icon-btn{border:1px solid var(--line);background:none;border-radius:.4rem;padding:.3rem .6rem;cursor:pointer;color:var(--muted)}.icon-btn:hover{color:var(--paper)}
.tabs{display:flex;gap:.25rem;border-bottom:1px solid var(--line);margin:.9rem 0 .9rem}.tabs button{background:none;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;padding:.5rem 1.1rem;font:inherit;font-weight:600;color:var(--muted);cursor:pointer}
.tabs button.on{color:var(--gold);border-bottom-color:var(--gold)}.tabs button:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.tel-callpane #tel-call-qr{width:200px;height:200px;background:#fff;border-radius:.3rem;flex:none}#tel-call-qr svg{width:200px;height:200px;display:block}.tel-callnum{white-space:nowrap;font-size:1.6rem;font-weight:700;font-variant-numeric:tabular-nums;margin-top:.5rem}
.seg{display:inline-flex;border:1px solid var(--line);border-radius:.4rem;overflow:hidden}.seg button{background:none;border:0;padding:.35rem .9rem;cursor:pointer;color:var(--muted)}
.seg button.on{background:rgba(255,255,255,.1);color:var(--paper)}
.tel-btn{border:1px solid var(--line);background:var(--panel-dim);color:var(--paper);border-radius:.4rem;padding:.45rem .8rem;cursor:pointer;font:inherit;font-size:.95rem}.tel-btn:hover{border-color:var(--brass)}
.tel-card{border:1px solid var(--line);border-radius:.5rem;padding:.75rem;margin:.2rem 0 1rem;background:var(--panel)}
.tel-card textarea{width:100%;min-height:6rem;background:#000;color:var(--paper);border:1px solid var(--line);border-radius:.4rem;padding:.5rem;font:inherit;margin-top:.6rem}
.tel-tools{display:flex;gap:.75rem;flex-wrap:wrap}.tel-tools[hidden]{display:none}
/* Game messages (Rik, 2026-12-14): big numbered steps; due = subtle gold ring, selected = filled gold. */
.gm-head[hidden],.gm-name[hidden]{display:none}.gm-steps{display:flex;gap:1.1rem;margin:.2rem 0 .4rem}
.gm-step{display:flex;flex-direction:column;align-items:center;gap:.3rem;background:none;border:0;padding:0;color:var(--muted);cursor:pointer;font:inherit}
.gm-step b{display:flex;align-items:center;justify-content:center;width:3.2rem;height:3.2rem;border-radius:50%;border:1px solid var(--line);background:var(--panel);color:var(--paper);font-size:1.35rem;font-weight:700}
.gm-step small{font-size:.78rem;letter-spacing:.02em}.gm-step:hover b{border-color:var(--brass)}
.gm-step.due b{box-shadow:0 0 0 2px var(--panel),0 0 0 4px rgba(218,165,32,.55)}
.gm-step.on b{background:var(--gold);border-color:var(--gold);color:var(--ink)}.gm-step.on small{color:var(--gold)}
.gm-when{margin:.2rem 0 .5rem;color:var(--muted);font-size:.95rem}
.gm-name{display:flex;align-items:center;gap:.6rem;margin:0 0 .3rem}.gm-name span{color:var(--gold);font-size:.9rem}
.gm-name input{flex:1;max-width:16rem;background:#000;color:var(--paper);border:1px solid var(--gold);border-radius:.4rem;padding:.35rem .5rem;font:inherit}
/* Person modal: room for long game texts, and a bigger QR (the Alchemist invite is ~1000 characters). */
#tel.person .tel-card textarea{min-height:9rem}#tel.person .tel-send #tel-qrcode,#tel.person .tel-send #tel-qrcode svg{width:210px;height:210px}
.gm-need{display:flex;align-items:center;justify-content:center;height:100%;margin:0;padding:.6rem;text-align:center;color:var(--gold);font-size:.85rem;border:1px dashed var(--gold);border-radius:.4rem}
.tel-send{display:flex;gap:1.2rem;align-items:center}.tel-send #tel-qrcode{width:150px;height:150px;background:#fff;border-radius:.3rem;flex:none}.tel-send svg{width:150px;height:150px;display:block}
.tel-side p{margin:0 0 .8rem;color:var(--muted)}
#tel .tel-actions{justify-content:center;border-top:1px solid var(--line);margin-top:1rem;padding-top:1rem}.tel-actions .primary{border-color:var(--gold);font-weight:700}.linkish{background:none;border:0;padding:0;color:var(--muted);text-decoration:underline;cursor:pointer}
.tel-qr{display:flex;gap:1rem;align-items:center;margin-top:.7rem}.tel-qr #tel-qrcode{width:150px;height:150px;background:#fff;border-radius:.3rem;flex:none}
.tel-qr svg{width:150px;height:150px;display:block}
a.btn{border:1px solid var(--gold);border-radius:.4rem;padding:.5rem .8rem;text-decoration:none;font-weight:700}

/* Message dialog */
dialog.msg{background:var(--panel);color:var(--paper);border:1px solid var(--line);border-radius:.6rem;padding:1.25rem;width:min(30rem,92vw)}
dialog.msg::backdrop{background:rgba(0,0,0,.7)}
/* Every modal (Rik, 2026-12-14): Close docked to the bottom edge (the [x] was removed again, Rik 2026-12-15). */
dialog.msg{position:fixed}dialog.msg form{position:relative}
#tel.person{padding-bottom:0}
#tel.person .tel-actions{margin:0;padding:.75rem 0;border-top:1px solid var(--line)}
#tel.person .msg-status:empty{display:none}
/* Text area grows into the free height of the modal; the QR below stays visible; scroll inside only beyond that. */
#tel.person .tel-right{display:flex;flex-direction:column}
#tel.person #tel-pane-msg:not([hidden]){flex:1;display:flex;flex-direction:column;min-height:0}
#tel.person #tel-pane-hist:not([hidden]){flex:1;min-height:0;overflow-y:auto;padding-right:.4rem;scrollbar-gutter:stable;scrollbar-width:thin;scrollbar-color:var(--gold) transparent}
#tel.person .tel-card{flex:1;display:flex;flex-direction:column;min-height:12rem}
#tel.person .tel-card textarea{flex:1;min-height:9rem;resize:none;line-height:1.45}
#tel.person .tel-send{flex:none;padding-bottom:.6rem}
dialog.msg h3{font-size:1.6rem;margin-bottom:.6rem}
.quick{display:flex;flex-direction:column;gap:.4rem;margin:.6rem 0}
.quick button,.msg-actions button{border:1px solid var(--line);background:var(--panel-dim);border-radius:.4rem;padding:.5rem .8rem;text-align:left;cursor:pointer}
.quick button:hover{border-color:var(--paper)}
dialog.msg textarea{width:100%;min-height:5rem;background:#000;color:var(--paper);border:1px solid var(--line);border-radius:.4rem;padding:.5rem;font:inherit}
.msg-actions{display:flex;gap:.5rem;justify-content:flex-end;margin-top:.7rem}
.msg-actions .primary{border-color:var(--gold);font-weight:700}
.msg-status{margin-top:.6rem;color:var(--sand);min-height:1.2em}

@media (max-width:1100px){.layout{grid-template-columns:1fr}}
/* Rails: below the wide breakpoint the room cards and the hotline stack in one right-hand column. */
.rail{display:flex;flex-direction:column;gap:1rem;min-width:0}.side2{display:flex;flex-direction:column;gap:1rem}
.wide-only{display:none}
/* Wide desktop (Rik, 2026-12-14): three columns, tops aligned: selected room (half), other rooms (quarter),
   hotline (quarter). Host line moves to the header under the greeting; calendar button next to the room title. */
@media (min-width:1400px){
  .layout{grid-template-columns:minmax(0,2fr) minmax(0,1fr) minmax(0,1fr);align-items:start}
  .rail{display:contents}
  .wide-only{display:block}a.wide-only{display:inline-block}
  .top{grid-template-columns:auto 1fr auto;grid-template-rows:auto auto;row-gap:.2rem}
  .top .logo{grid-row:1/3}.top .clock{grid-row:1/3;grid-column:3}
  .top-host{grid-column:2;grid-row:2;justify-self:end;text-align:right}
  .top-host .hostline{font-size:.85rem}
  .room-full .head-right{display:none}
  .room-full .head{align-items:center;justify-content:flex-start}
}
.mobile-only{display:none}

/* Phone: a compact launch deck (same page, recognised by screen width). */
@media (max-width:700px){.contacts .ct-row:not(.ct-first){display:none}
  body{font-size:16px}
  .mobile-only{display:block}a.btn.mobile-only{display:inline-block}
  .top{grid-template-columns:auto 1fr auto auto;gap:.6rem;padding:.45rem .75rem}.top .logo img{height:30px}
  .greet{font-size:1.1rem;line-height:1.15}.clock{font-size:1.15rem}.updated{display:none}
  .menu-btn{display:flex;flex-direction:column;justify-content:center;gap:4px;width:2.4rem;height:2.4rem;padding:0 .55rem;background:none;border:1px solid var(--line);border-radius:.4rem;cursor:pointer}
  .menu-btn i{display:block;height:2px;background:var(--paper);border-radius:1px}
  body.menu-open .menu-btn{border-color:var(--gold)}
  #notices{font-size:.88rem}.ticker{padding:.35rem .6rem;gap:.4rem;min-height:0}.tk-prev,.tk-next{width:1.6rem;height:1.6rem;font-size:1.1rem}.tk-count{display:none}
  .layout{display:flex;flex-direction:column;padding:.5rem .6rem 1.5rem;gap:.5rem}
  /* Phone: only the own room; other rooms, "back to my room" and hosts behind the menu */
  .side{display:none}
  body.menu-open .side{display:grid;order:-1;grid-template-columns:1fr 1fr;gap:.5rem}
  body.menu-open .side .hosts-deck{grid-column:1/-1}
  .side .card:not(.hosts-deck),.side2{display:none}
  .room-card{padding:.5rem .6rem}
  .room-card h3{font-size:1.05rem}.room-card .rc-host{display:none}.rc-line{font-size:.82rem;margin-top:.15rem}
  .tleft.side{font-size:.72rem}.back-card{position:static;margin-top:.35rem;font-size:.8rem;padding:.2rem .5rem}
  .room-full .head{flex-direction:column;align-items:flex-start;gap:.15rem;padding:.6rem .75rem .25rem}.room-full h2{font-size:1.5rem}
  .head-right{text-align:left;align-items:flex-start;padding-top:0}.hostline{font-size:.85rem}
  .games{padding:.15rem .6rem .8rem}
  .g-end,.g-rel{white-space:nowrap}.game{grid-template-columns:4.6rem 1fr;gap:0 .55rem;padding:.5rem .6rem;margin-bottom:.4rem}.game.big{padding:.65rem .65rem .6rem}
  .g-time{font-size:1.25rem}.game.big .g-time{font-size:1.7rem}.g-name{font-size:1.05rem}.game.big .g-name{font-size:1.25rem}
  .g-meta,.note{font-size:.9rem}.g-left .lang{margin-top:.35rem}.tleft{font-size:.72rem;top:.35rem;right:.55rem}
  .reset-row .g-name{font-size:1rem}.reset-who{font-size:.85rem}.reset-row .g-time{font-size:1.1rem}
  .later-block{display:none}.room-full.show-more .later-block{display:block}
  .more-btn{width:100%;margin-top:.3rem;background:none;border:1px solid var(--line);border-radius:.4rem;padding:.45rem;color:var(--muted)}
  .cal-link{margin-top:.5rem}
  .hosts-deck{padding:.6rem .7rem}.hosts-deck h3{font-size:1.05rem}
  .hosts-deck .hd-row{display:flex;gap:.6rem;padding:.35rem 0;border-top:1px solid var(--line-soft)}.hosts-deck .hd-row:first-of-type{border-top:0}
  .hd-room{min-width:5.5rem;color:var(--muted)}
  #tel #tel-qrcode,#tel .tel-side p,#tel #tel-call-qr{display:none}
  .fb-tab{display:none}
  dialog.msg{width:94vw;padding:1rem}
}`;

// Feedback tab and the reserved chat slot (right edge).
export const FLOATER_CSS = `
.fb-tab{position:fixed;right:0;top:45%;transform:rotate(-90deg) translateX(50%);transform-origin:right bottom;background:var(--panel);color:var(--muted);border:1px solid var(--line);border-bottom:0;border-radius:.5rem .5rem 0 0;padding:.45rem 1.1rem;font-weight:700;cursor:pointer;z-index:20}
.fb-panel{position:fixed;right:1rem;top:18%;width:23rem;background:var(--panel);border:1px solid var(--line);border-radius:.6rem;box-shadow:0 10px 40px rgba(0,0,0,.6);padding:1rem;z-index:21}
.fb-panel textarea{width:100%;min-height:7rem;background:#000;color:var(--paper);border:1px solid var(--line);border-radius:.4rem;font:inherit;padding:.5rem}
.fb-panel input{width:100%;background:#000;color:var(--paper);border:1px solid var(--line);border-radius:.4rem;font:inherit;padding:.4rem}
.fb-panel .row{display:flex;gap:.5rem;justify-content:flex-end;margin-top:.6rem}
.fb-panel button{border:1px solid var(--line);background:var(--panel-dim);border-radius:.4rem;padding:.4rem .9rem;cursor:pointer}
.fb-panel button[type=submit]{border-color:var(--gold);font-weight:700}
.fb-msg{margin-top:.5rem;font-size:.95rem;color:var(--sand)}
#hudson-slot{position:fixed;right:1rem;bottom:1rem;z-index:19}`;
