// All styling in one place. Based on the Sherlocked Booking Portal (brandbook tokens, Freight fonts via
// Typekit kit xtx0tcx): black page, white text, gold display serif, warm-black panels with a sturdy
// brown border. Each room adds its own accent as a thin stripe (--accent, from lib/rooms.js).
export const FONT_LINK = '<link rel="stylesheet" href="https://use.typekit.net/xtx0tcx.css">';

export const CSS = `
:root{--ink:#000;--panel:#15110d;--panel-dim:#100c08;--border:#5e452c;--mahogany:#7b3c1d;--brass:#aa7d51;--gold:#daa520;
--sand:#d3c99c;--cream:#ffe8d4;--paper:#fff;--muted:#b8ad9e;--danger:#ff8a7a;--accent:var(--gold);
--body:"freight-sans-pro",ui-sans-serif,system-ui,sans-serif;--display:"freight-display-pro",ui-serif,Georgia,serif}
*{box-sizing:border-box}html,body{margin:0}
body{background:var(--ink);color:var(--paper);font-family:var(--body);font-size:19px;line-height:1.45;-webkit-font-smoothing:antialiased}
a{color:inherit}button{font:inherit;color:inherit}
h1,h2,h3{font-family:var(--display);font-weight:500;color:var(--gold);line-height:1.1;margin:0;letter-spacing:-.01em}
.panel{background:var(--panel);border:3px solid var(--border);border-radius:.5rem}

/* Notices */
#notices:empty{display:none}
#notices{background:var(--gold);color:var(--ink);padding:.55rem 1.5rem;font-size:1.3rem;font-weight:600}
.notice.fault{color:#5a1200}.notice.fault+.notice.fault,.notice.fault+.rotate{border-top:1px solid rgba(0,0,0,.2);margin-top:.3rem;padding-top:.3rem}
.rotate{position:relative}.rot-hidden{display:none}.rot-count{position:absolute;right:0;top:0;font-size:.85rem;font-weight:400}.notice.high::before{content:'! '}

/* Header */
.top{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:1.5rem;padding:.9rem 1.5rem;border-bottom:1px solid var(--border)}
.top img{height:46px;width:auto}
.greet{font-family:var(--display);font-size:2rem;color:var(--gold)}
.greet .who{color:var(--paper)}
.clock{text-align:right;font-size:2rem;font-weight:600;font-variant-numeric:tabular-nums;line-height:1}
.updated{font-size:.85rem;font-weight:400;color:var(--muted);margin-top:.25rem}
.stale .updated{color:var(--danger);font-weight:700}
.error,.stale-banner{margin:1rem 1.5rem 0;padding:.7rem 1rem;background:rgba(123,60,29,.35);border:2px solid var(--mahogany);border-radius:.5rem}
.error a,.stale-banner a{color:var(--gold)}

/* Layout: main card + side cards */
.layout{display:grid;grid-template-columns:minmax(0,1fr) 25rem;gap:1.25rem;padding:1.25rem 3rem 2rem 1.5rem}
.room-full{display:none;border-top:6px solid var(--accent)}
.room-full.is-main{display:block}
.room-full .head{display:flex;align-items:baseline;justify-content:space-between;gap:1rem;padding:1.1rem 1.4rem .4rem}
.room-full h2{font-size:2.6rem}
.back{display:none;background:none;border:1px solid var(--border);border-radius:.4rem;padding:.25rem .7rem;color:var(--muted);cursor:pointer;font-size:.9rem}
.room-full:not(.is-home) .back{display:inline-block}
.hostline{padding:0 1.4rem .6rem;color:var(--muted);font-size:1.05rem}
.hostline .h{color:var(--paper);font-weight:600}
.games{padding:.4rem 1.4rem 1.4rem}
.label{font-size:.8rem;text-transform:uppercase;letter-spacing:.12em;color:var(--brass);margin:1rem 0 .4rem}

.game{display:grid;grid-template-columns:6.5rem 1fr auto;gap:1rem;align-items:start;text-decoration:none;background:var(--panel-dim);
border:2px solid var(--border);border-radius:.5rem;padding:.75rem 1rem;margin-bottom:.5rem}
.game:hover{border-color:var(--gold)}
.game.big{padding:1.1rem 1.25rem}
.game.now{background:rgba(123,60,29,.22);border-color:var(--accent);box-shadow:inset 6px 0 0 var(--accent)}
.game.dim{opacity:.55}
.g-time{font-family:var(--display);font-size:1.6rem;color:var(--gold);font-variant-numeric:tabular-nums;line-height:1}
.game.big .g-time{font-size:2.6rem}
.g-end{display:block;font-family:var(--body);font-size:.85rem;color:var(--muted);margin-top:.35rem}
.g-name{font-size:1.25rem;font-weight:600}.game.big .g-name{font-size:1.7rem}
.g-meta{color:var(--muted);font-size:1rem;margin-top:.1rem;font-variant-numeric:tabular-nums}
.g-side{text-align:right;color:var(--muted);font-size:.95rem;white-space:nowrap}
.g-side .count{display:block;color:var(--sand);font-weight:600}
.lang{display:inline-block;font-size:.72em;font-weight:700;letter-spacing:.05em;padding:.08rem .45rem;border-radius:.3rem;vertical-align:.15em;
border:1px solid var(--brass);color:var(--sand)}
.lang-nl{background:#ff8c1a;border-color:#ff8c1a;color:#000}.lang-de{background:#fff;border-color:#fff;color:#000}
.note{margin-top:.5rem;padding:.45rem .65rem;border-left:4px solid var(--danger);background:rgba(255,138,122,.08);color:#ffd6cf;font-weight:600;font-size:1rem}
.pay{margin-top:.45rem;display:inline-block;padding:.25rem .6rem;border-radius:.3rem;background:var(--gold);color:#000;font-weight:700;font-size:.95rem}
.empty{color:var(--muted);padding:.5rem 0}

/* Side cards */
.side{display:flex;flex-direction:column;gap:1rem}
.room-card{display:block;width:100%;text-align:left;cursor:pointer;padding:.9rem 1rem 1rem;border-left:6px solid var(--accent)}
.room-card:hover{border-color:var(--gold);border-left-color:var(--accent)}
.room-card.is-main{display:none}
.room-card h3{font-size:1.5rem;display:flex;justify-content:space-between;align-items:baseline}
.room-card h3 small{font-family:var(--body);font-size:.8rem;color:var(--muted);font-weight:400}
.rc-line{margin-top:.35rem;font-size:1rem;color:var(--muted)}.rc-line b{color:var(--paper);font-weight:600}
.rc-host{margin-top:.4rem;font-size:.95rem;color:var(--muted)}

.card{padding:.9rem 1rem}
.card h3{font-size:1.25rem;margin-bottom:.4rem}
.oncall{white-space:normal}.dim{color:var(--muted)}.warn{color:var(--danger)}

/* Host name as action */
.host-btn{background:none;border:0;padding:0;font-weight:600;color:var(--paper);cursor:pointer;border-bottom:1px dashed var(--gold)}
.host-btn:hover{color:var(--gold)}
.host-btn::after{content:' \\2709';color:var(--gold);font-size:.85em}
.host-plain{font-weight:600;color:var(--paper)}

/* Message dialog */
dialog.msg{background:var(--panel);color:var(--paper);border:3px solid var(--border);border-radius:.6rem;padding:1.25rem;width:min(30rem,92vw)}
dialog.msg::backdrop{background:rgba(0,0,0,.7)}
dialog.msg h3{font-size:1.6rem;margin-bottom:.6rem}
.quick{display:flex;flex-direction:column;gap:.4rem;margin:.6rem 0}
.quick button,.msg-actions button{border:2px solid var(--border);background:var(--panel-dim);border-radius:.4rem;padding:.5rem .8rem;text-align:left;cursor:pointer}
.quick button:hover{border-color:var(--gold)}
dialog.msg textarea{width:100%;min-height:5rem;background:#000;color:var(--paper);border:2px solid var(--border);border-radius:.4rem;padding:.5rem;font:inherit}
.msg-actions{display:flex;gap:.5rem;justify-content:flex-end;margin-top:.7rem}
.msg-actions .primary{background:var(--gold);border-color:var(--gold);color:#000;font-weight:700}
.msg-status{margin-top:.6rem;color:var(--sand);min-height:1.2em}

@media (max-width:1100px){.layout{grid-template-columns:1fr}}`;

// Feedback tab and the reserved chat slot (right edge).
export const FLOATER_CSS = `
.fb-tab{position:fixed;right:0;top:45%;transform:rotate(-90deg) translateX(50%);transform-origin:right bottom;background:var(--gold);color:#000;border:0;border-radius:.5rem .5rem 0 0;padding:.45rem 1.1rem;font-weight:700;cursor:pointer;z-index:20}
.fb-panel{position:fixed;right:1rem;top:18%;width:23rem;background:var(--panel);border:3px solid var(--border);border-radius:.6rem;box-shadow:0 10px 40px rgba(0,0,0,.6);padding:1rem;z-index:21}
.fb-panel textarea{width:100%;min-height:7rem;background:#000;color:var(--paper);border:2px solid var(--border);border-radius:.4rem;font:inherit;padding:.5rem}
.fb-panel input{width:100%;background:#000;color:var(--paper);border:2px solid var(--border);border-radius:.4rem;font:inherit;padding:.4rem}
.fb-panel .row{display:flex;gap:.5rem;justify-content:flex-end;margin-top:.6rem}
.fb-panel button{border:2px solid var(--border);background:var(--panel-dim);border-radius:.4rem;padding:.4rem .9rem;cursor:pointer}
.fb-panel button[type=submit]{background:var(--gold);border-color:var(--gold);color:#000;font-weight:700}
.fb-msg{margin-top:.5rem;font-size:.95rem;color:var(--sand)}
#hudson-slot{position:fixed;right:1rem;bottom:1rem;z-index:19}`;
