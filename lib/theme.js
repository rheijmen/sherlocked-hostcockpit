// All styling in one place, so the page is cheap to restyle (for example to the Booking Portal look).
// Colours are CSS variables; each room sets --accent from lib/rooms.js.
export const CSS = `
:root{--accent:#444;--bg:#f4f2ee;--ink:#1b1b1b;--muted:#6b6b6b;--card:#fff;--line:#ddd8cf}
*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:var(--bg);color:var(--ink)}
a{color:inherit}#notices:empty{display:none}
#notices{background:#ffd60a;color:#1b1b1b;padding:.5rem 1.25rem;font-size:1.25rem;font-weight:600}
.notice.fault{color:#8a1c00}.notice.fault+.notice.fault,.notice.fault+.rotate{border-top:1px solid #e0b800;margin-top:.3rem;padding-top:.3rem}
.rotate{position:relative}.rot-hidden{display:none}.rot-count{position:absolute;right:0;top:0;font-size:.8rem;font-weight:400}.notice.high::before{content:'! ';}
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

// Feedback tab and the reserved chat slot (right edge).
export const FLOATER_CSS = `
.fb-tab{position:fixed;right:0;top:40%;transform:rotate(-90deg) translateX(50%);transform-origin:right bottom;background:var(--accent);color:#fff;border:0;border-radius:8px 8px 0 0;padding:.45rem 1rem;font-weight:700;cursor:pointer;z-index:20}
.fb-panel{position:fixed;right:1rem;top:20%;width:22rem;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.15);padding:1rem;z-index:21}
.fb-panel textarea{width:100%;min-height:7rem;font:inherit;padding:.5rem}.fb-panel input{width:100%;font:inherit;padding:.4rem}
.fb-panel .row{display:flex;gap:.5rem;justify-content:flex-end;margin-top:.6rem}.fb-panel button{font:inherit;padding:.4rem .9rem;cursor:pointer}
.fb-msg{margin-top:.5rem;font-size:.9rem}
#hudson-slot{position:fixed;right:1rem;bottom:1rem;z-index:19}`;
