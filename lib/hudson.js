// Mrs. Hudson (Beta), step 1 (decision 29, Rik 2026-12-16): a pill, a panel with room Updates and a keyword
// Search over a snapshot of the Trello cards, and a shift-start bubble. The panel is a drawer OVER the page
// (Rik, 2026-12-16): the page never resizes or moves when it opens.
// It lies over EVERYTHING on the page, the yellow notices bar and the incoming-call bar included: scrim 1000 and
// drawer 1001 are far above any z-index on the page (highest today: 21). Only native dialogs (top layer) are above it. No AI, no key, no chat yet.
// Off by default: on with env HUDSON_ENABLED=1, or on previews with ?demo=hudson (demo data, never production).
// Cards are DEMO ONLY (no Trello content until Rik decides, open decision 3). Room updates are real when posted
// with /update (lib/hudson-updates.js, decision 30); with ?demo=hudson only invented updates are shown. Everything for the feature lives in this file and api/hudson.js;
// lib/render.js only calls renderHudson().
import { esc } from './http.js';
import { ROOMS } from './rooms.js';
import { demoAllowed } from './demo.js';
import { textProblem } from './notice-bot.js';

const DAY = 24 * 3600 * 1000;
export const KEEP_DAYS = 56;       // proposal: room updates kept 8 weeks (Rik's decision 4, not decided)
export const BUBBLE_DAYS = 14;     // the bubble and the pill count look back two weeks
export const MAX_RESULTS = 8;
export const MAX_QUERY = 80;

// Trello boards in scope (decision 28) and the cockpit room each one belongs to; null = house knowledge for every room.
export const BOARDS = {
  'The Vault': 'vault', 'The Architect': 'architect', 'The Alchemist': 'alchemist',
  'General Information': null, 'Beurs Operations': null,
};

export function hudsonEnabled(env = process.env, demo = null) {
  return env.HUDSON_ENABLED === '1' || env.HUDSON_CHAT_ENABLED === '1' || isDemo(demo, env);
}
export const isDemo = (demo, env = process.env) => demo === 'hudson' && demoAllowed(env);

// ---- Snapshot: one entry per card. Staff phone numbers and e-mail addresses never go into it. ----
const PHONE = /(?:\+|00)?\d[\d\s\-().]{7,}\d/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/gi;
// A phone number here is nine digits or more; dates and times stay (when in doubt it is stripped: the safe side).
const isPhone = (m) => m.replace(/\D/g, '').length >= 9 && !/^(19|20)\d\d-\d\d-\d\d/.test(m);
export const stripContacts = (s) => String(s || '').replace(EMAIL, '[see Who to contact]').replace(PHONE, (m) => (isPhone(m) ? '[see Who to contact]' : m));

// Input: a Trello board export (lists, cards). Output: entries for open cards on open lists of a board in scope.
export function snapshotFromBoard(board) {
  if (!board || !(board.name in BOARDS)) return [];
  const lists = new Map((board.lists || []).filter((l) => !l.closed).map((l) => [l.id, l.name]));
  return (board.cards || [])
    .filter((c) => !c.closed && lists.has(c.idList) && /^https:\/\//.test(c.shortUrl || ''))
    .map((c) => ({
      id: String(c.id), board: board.name, room: BOARDS[board.name], list: lists.get(c.idList),
      title: stripContacts(c.name).slice(0, 140), text: stripContacts(c.desc).slice(0, 4000), url: c.shortUrl,
      updatedAt: c.dateLastActivity || null,
    }));
}

// ---- Search: plain keywords, no AI. Title counts three times; the host's own room is listed first on a tie. ----
const words = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]{3,}/g) || [];
export function search(entries, query, { room = null, limit = MAX_RESULTS } = {}) {
  const qs = [...new Set(words(String(query || '').slice(0, MAX_QUERY)))];
  if (!qs.length) return [];
  return entries
    .map((e) => {
      const title = words(e.title); const body = words(e.text);
      let hit = 0; let score = 0;
      for (const w of qs) {
        const n = 3 * title.filter((x) => x.startsWith(w)).length + body.filter((x) => x.startsWith(w)).length;
        if (n) hit++;
        score += n;
      }
      return { e, hit, score: score + (room && e.room === room ? 0.5 : 0) };
    })
    .filter((x) => x.hit > 0)
    .sort((a, b) => b.hit - a.hit || b.score - a.score)
    .slice(0, limit)
    .map(({ e }) => ({ id: e.id, title: e.title, board: e.board, list: e.list, url: e.url, excerpt: excerpt(e.text) }));
}
export function excerpt(text, max = 180) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max).replace(/\s+\S*$/, '')}...` : s;
}

// ---- Updates: this room's and "all rooms", newest first, inside the keep window, passing the fixed notice rules. ----
export function updatesFor(updates, rooms, now = Date.now(), days = KEEP_DAYS) {
  return (updates || [])
    .filter((u) => u && (u.room === 'all' || rooms.includes(u.room)))
    .filter((u) => { const age = now - Date.parse(u.postedAt); return age >= 0 && age < days * DAY; })
    .filter((u) => typeof u.text === 'string' && u.text.trim() && !textProblem(u.text))
    .sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt))
    .map((u) => ({
      id: String(u.id), room: u.room, text: u.text.slice(0, 300), postedAt: u.postedAt, by: u.by || null,
      kind: u.kind === 'fault' ? 'fault' : 'update', url: /^https:\/\//.test(u.url || '') ? u.url : null,
    }));
}

// ---- Demo data (previews only). Invented cards and updates; links go to example.com, not to Trello. ----
const card = (id, board, list, title, text, daysAgo) => ({ id, board, room: BOARDS[board], list, title, text, url: `https://www.example.com/trello/${id}`, updatedAt: null, daysAgo });
export function demoSnapshot() {
  return [
    card('demo-v1', 'The Vault', 'Faults and fixes', 'End door sticks', 'Push firmly at the top corner. If it stays shut, reset the magnet with the grey switch behind the desk and wait ten seconds.'),
    card('demo-v2', 'The Vault', 'Reset', 'Reset checklist', 'Chests closed and locked, code cards back in the drawer, lights to scene 1, walkie on the charger.'),
    card('demo-v3', 'The Vault', 'Game flow', 'Team is stuck at the second chest', 'Give hint 2 over the speaker. After five more minutes, hint 3. Never open the chest for them.'),
    card('demo-a1', 'The Architect', 'Faults and fixes', 'Projector shows no image', 'Check the power strip under the model table first. Then hold the projector button for three seconds.'),
    card('demo-a2', 'The Architect', 'Reset', 'Reset checklist', 'Drawings back in the tube, model pieces in the tray, blinds down, start screen on.'),
    card('demo-c1', 'The Alchemist', 'Faults and fixes', 'Smoke machine does not start', 'Refill the fluid to the line and switch it on five minutes before the start. Spare fluid is in the cupboard.'),
    card('demo-c2', 'The Alchemist', 'Entrance', 'Evening entrance', 'After 18:00 the side door is used. The host meets the team outside and walks them in.'),
    card('demo-g1', 'General Information', 'Contacts', 'Who do I call?', 'Technical fault: the room captain. Guest problem: customer service. Safety: the manager on call. Numbers: 020 000 0000 and help@example.com.'),
    card('demo-g2', 'General Information', 'Guests', 'A team arrives late', 'Welcome them and start as soon as you can. Tell them the end time does not move. Changes to the booking go to customer service.'),
    card('demo-o1', 'Beurs Operations', 'Closing', 'Closing the building', 'Heating to 15, lights off at the panel behind the desk, alarm on, front door locked twice.'),
    card('demo-o2', 'Beurs Operations', 'Payments', 'Card terminal does not connect', 'Switch the terminal off and on. Still nothing: use the second terminal from the desk drawer.'),
  ].map((c) => ({ ...c, title: stripContacts(c.title), text: stripContacts(c.text) }));
}
export function demoUpdates(now = Date.now()) {
  const u = (id, room, text, daysAgo, by, extra = {}) => ({ id, room, text, postedAt: new Date(now - daysAgo * DAY).toISOString(), by, ...extra });
  return [
    u('demo-u1', 'vault', 'New lock on the second chest. The code card is in the desk drawer.', 1, 'captain', { url: 'https://www.example.com/trello/demo-v3' }),
    u('demo-u2', 'vault', 'End door sticks: push firmly at the top corner.', 3, 'captain', { kind: 'fault', url: 'https://www.example.com/trello/demo-v1' }),
    u('demo-u3', 'all', 'New walkie-talkies at every desk. Old ones go in the box at the office.', 6, 'management'),
    u('demo-u4', 'architect', 'Projector replaced. The remote is in the top drawer.', 2, 'captain', { url: 'https://www.example.com/trello/demo-a1' }),
    u('demo-u5', 'alchemist', 'Smoke fluid restocked, two bottles in the cupboard.', 5, 'captain'),
    u('demo-u6', 'vault', 'Hint screen brightness lowered after guest feedback.', 20, 'captain'),
    u('demo-u7', 'brain-fog', 'Front door bell fixed.', 4, 'captain'),
  ];
}

// Demo flag: invented cards and updates only. Otherwise: the stored room updates (decision 30) and no cards yet
// (no Trello source until Rik decides). A store failure gives an empty list, never an error on the page.
export async function loadHudson({ demo = false, now = Date.now(), kv } = {}) {
  if (demo) return { snapshot: demoSnapshot(), updates: demoUpdates(now), demo: true };
  const { listUpdates } = await import('./hudson-updates.js');
  return { snapshot: [], updates: await listUpdates(kv ? { kv } : {}).catch(() => []), demo: false };
}

// ---- Screen texts (English default, Dutch alongside) ----
export const HUDSON_STRINGS = {
  en: {
    name: 'Mrs. Hudson', beta: 'Beta', close: 'Close', tabUpdates: 'Updates', tabSearch: 'Search', tabAsk: 'Ask', askSoon: 'coming later',
    bubbleOne: '1 update for {room} in the past 2 weeks. Want to see it?', bubbleMany: '{n} updates for {room} in the past 2 weeks. Want to see them?',
    show: 'Show updates', dismiss: 'Close', noUpdates: 'No updates for this room in the past weeks.', allRooms: 'All rooms', fault: 'fault',
    by_captain: 'room captain', by_member: 'Team', by_management: 'management', by_customer_service: 'customer service', older: 'Earlier',
    searchPh: 'Search the Beurs cards, for example: door, reset, late', searchHint: 'Type a few words. You get the matching Trello cards.',
    noResults: 'Nothing found. Try another word, or see Who to contact.', openCard: 'Open the Trello card', failed: 'Mrs. Hudson is not available right now.',
    demo: 'Demo data', open: 'Open Mrs. Hudson',
  },
  nl: {
    name: 'Mrs. Hudson', beta: 'Beta', close: 'Sluiten', tabUpdates: 'Updates', tabSearch: 'Zoeken', tabAsk: 'Vraag', askSoon: 'komt later',
    bubbleOne: '1 update voor {room} in de afgelopen 2 weken. Wil je die zien?', bubbleMany: '{n} updates voor {room} in de afgelopen 2 weken. Wil je ze zien?',
    show: 'Toon updates', dismiss: 'Sluiten', noUpdates: 'Geen updates voor deze kamer in de afgelopen weken.', allRooms: 'Alle kamers', fault: 'storing',
    by_captain: 'room captain', by_member: 'Team', by_management: 'management', by_customer_service: 'customer service', older: 'Eerder',
    searchPh: 'Zoek in de Beurs-kaarten, bijvoorbeeld: deur, reset, te laat', searchHint: 'Typ een paar woorden. Je krijgt de Trello-kaarten die erbij passen.',
    noResults: 'Niets gevonden. Probeer een ander woord, of kijk bij Who to contact.', openCard: 'Open de Trello-kaart', failed: 'Mrs. Hudson is nu niet beschikbaar.',
    demo: 'Demodata', open: 'Open Mrs. Hudson',
  },
};
const strings = (lang) => HUDSON_STRINGS[lang] || HUDSON_STRINGS.en;

// ---- Markup, style and browser script. Self-contained so the page files need one call only. ----
export const HUDSON_CSS = `
#hud-pill{position:fixed;right:1rem;bottom:1rem;z-index:19;display:inline-flex;align-items:center;gap:.5rem;background:var(--panel);color:var(--gold);border:1px solid var(--brass);border-radius:999px;padding:.45rem .95rem;font:inherit;font-weight:600;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.5)}
#hud-pill:hover{border-color:var(--gold)}#hud-count{background:var(--gold);color:#000;border-radius:999px;min-width:1.5rem;padding:0 .4rem;text-align:center;font-weight:700}#hud-count[hidden]{display:none}
#hud-bubble{position:fixed;right:1rem;bottom:4rem;z-index:19;width:min(20rem,calc(100vw - 2rem));background:var(--panel);border:1px solid var(--brass);border-radius:.9rem .9rem .25rem .9rem;padding:.7rem 2.2rem .75rem .9rem;box-shadow:0 10px 30px rgba(0,0,0,.6)}
#hud-bubble[hidden]{display:none}#hud-bubble b{display:block;color:var(--gold);font-size:.85rem;margin-bottom:.15rem}#hud-bubble p{margin:0 0 .5rem}
#hud-bubble .hud-x{position:absolute;right:.45rem;top:.3rem;background:none;border:0;color:var(--muted);font-size:1.3rem;line-height:1;cursor:pointer;padding:.2rem .4rem}
.hud-go{background:none;border:1px solid var(--gold);color:var(--gold);border-radius:999px;padding:.2rem .85rem;font:inherit;font-weight:600;cursor:pointer}
#hud-scrim{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.6)}#hud-scrim[hidden]{display:none}
#hud-panel{position:fixed;right:0;top:0;bottom:0;z-index:1001;animation:hud-in .18s ease-out;width:min(25rem,100vw);background:var(--panel);border-left:1px solid var(--brass);display:flex;flex-direction:column;box-shadow:-10px 0 40px rgba(0,0,0,.55)}
#hud-panel[hidden]{display:none}
.hud-head{display:flex;align-items:baseline;justify-content:space-between;gap:.5rem;padding:.8rem 1rem;border-bottom:1px solid var(--line)}
.hud-head h3{font-size:1.35rem}.hud-head small{font-family:var(--body);font-size:.7rem;font-weight:700;letter-spacing:.08em;text-transform:uppercase;border:1px solid var(--line);color:var(--muted);border-radius:.3rem;padding:.05rem .35rem;margin-left:.4rem;vertical-align:.3em}
.hud-tabs{display:flex;gap:.4rem;padding:.65rem 1rem 0}.hud-tab{background:none;border:1px solid var(--line);color:var(--muted);border-radius:999px;padding:.2rem .8rem;font:inherit;font-size:.92rem;cursor:pointer}
.hud-tab[aria-selected=true]{border-color:var(--gold);color:var(--gold)}.hud-tab[disabled]{opacity:.55;cursor:default}
.hud-body{flex:1;overflow-y:auto;padding:.5rem 1rem 1rem}.hud-body[hidden]{display:none}
.hud-item{padding:.6rem 0;border-bottom:1px solid var(--line-soft)}.hud-item:last-child{border-bottom:0}.hud-item p{margin:0}
.hud-item.new p::before{content:"";display:inline-block;width:.45rem;height:.45rem;border-radius:50%;background:var(--gold);margin-right:.4rem;vertical-align:.12em}
.hud-meta{display:block;color:var(--muted);font-size:.85rem;margin-top:.15rem}.hud-item a{color:var(--gold);font-size:.9rem;text-decoration:none}.hud-item a:hover{text-decoration:underline}
.hud-item h4{margin:0 0 .15rem;font-family:var(--body);font-size:1rem;font-weight:700;color:var(--paper)}.hud-tag{font-size:.72rem;border:1px solid var(--danger);color:var(--danger);border-radius:.3rem;padding:0 .3rem;margin-left:.35rem;text-transform:uppercase;letter-spacing:.05em}
.hud-sep{color:var(--muted);font-size:.78rem;text-transform:uppercase;letter-spacing:.08em;margin:.7rem 0 0}
.hud-empty{color:var(--muted);padding:.8rem 0}
#hud-q{width:100%;background:#000;color:var(--paper);border:1px solid var(--line);border-radius:999px;font:inherit;padding:.5rem .9rem;margin:.3rem 0 .2rem}#hud-q:focus{outline:none;border-color:var(--gold)}
.hud-demo{font-size:.75rem;color:var(--muted);padding:.35rem 1rem;border-top:1px solid var(--line-soft);text-align:center}
@keyframes hud-in{from{transform:translateX(100%)}to{transform:none}}
@media (prefers-reduced-motion:reduce){#hud-panel{animation:none}}
@media (max-width:760px){#hud-bubble{display:none!important}#hud-pill{bottom:.6rem;right:.6rem}}
@media print{#hud-pill,#hud-bubble,#hud-panel,#hud-scrim{display:none!important}}`;

export function renderHudson(model, opts = {}) {
  const lang = HUDSON_STRINGS[model.lang] ? model.lang : 'en';
  const s = strings(lang);
  const room = model.view?.rooms?.[0] || model.view?.id || '';
  const cfg = { view: model.view?.id || '', rooms: model.view?.rooms || [], roomName: ROOMS[room]?.name || model.view?.title || '', lang, demo: !!opts.hudsonDemo, days: BUBBLE_DAYS, s };
  return `<style>${HUDSON_CSS}</style>
<button id="hud-pill" type="button" aria-haspopup="dialog" aria-label="${esc(s.open)}">${esc(s.name)}<span id="hud-count" hidden></span></button>
<div id="hud-bubble" role="status" hidden><button class="hud-x" type="button" id="hud-bubble-x" aria-label="${esc(s.dismiss)}">&times;</button><b>${esc(s.name)} (${esc(s.beta)})</b><p id="hud-bubble-text"></p><button class="hud-go" type="button" id="hud-bubble-go">${esc(s.show)}</button></div>
<div id="hud-scrim" hidden></div>
<aside id="hud-panel" role="dialog" aria-label="${esc(s.name)}" hidden>
<div class="hud-head"><h3>${esc(s.name)}<small>${esc(s.beta)}</small></h3><button class="btn-quiet" type="button" id="hud-close">${esc(s.close)}</button></div>
<div class="hud-tabs" role="tablist"><button class="hud-tab" role="tab" type="button" data-tab="updates" aria-selected="true">${esc(s.tabUpdates)}</button><button class="hud-tab" role="tab" type="button" data-tab="search" aria-selected="false">${esc(s.tabSearch)}</button><button class="hud-tab" role="tab" type="button" disabled title="${esc(s.askSoon)}">${esc(s.tabAsk)} · ${esc(s.askSoon)}</button></div>
<div class="hud-body" id="hud-updates" role="tabpanel"></div>
<div class="hud-body" id="hud-search" role="tabpanel" hidden><input id="hud-q" type="search" maxlength="${MAX_QUERY}" autocomplete="off" placeholder="${esc(s.searchPh)}" aria-label="${esc(s.tabSearch)}"><div id="hud-results"><p class="hud-empty">${esc(s.searchHint)}</p></div></div>
${cfg.demo ? `<div class="hud-demo">${esc(s.demo)}</div>` : ''}</aside>
<script>(${hudsonClient.toString()})(${JSON.stringify(cfg).replace(/</g, '\\u003c')});</script>`;
}

// Runs in the browser. Builds every node with textContent, so data from the API can never become markup.
/* c8 ignore start */
function hudsonClient(cfg) {
  const $ = (id) => document.getElementById(id);
  const s = cfg.s;
  const scrim = $('hud-scrim'); const pill = $('hud-pill'); const count = $('hud-count'); const bubble = $('hud-bubble'); const panel = $('hud-panel');
  const store = { get(k) { try { return localStorage.getItem('hud:' + cfg.view + ':' + k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem('hud:' + cfg.view + ':' + k, v); } catch (e) { /* private mode */ } } };
  const api = (extra) => fetch('/api/hudson?view=' + encodeURIComponent(cfg.view) + '&lang=' + cfg.lang + (cfg.demo ? '&demo=hudson' : '') + (extra || ''), { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('http'); return r.json(); });
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const link = (url, text) => { const a = el('a', '', text); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  const day = (iso) => { try { return new Date(iso).toLocaleDateString(cfg.lang, { day: 'numeric', month: 'short' }); } catch (e) { return ''; } };
  let updates = []; let fold = null;
  const seen = () => { try { return new Set(JSON.parse(store.get('seen') || '[]')); } catch (e) { return new Set(); } };
  const recent = () => { const from = Date.now() - cfg.days * 864e5; return updates.filter((u) => Date.parse(u.postedAt) >= from); };
  const unseen = () => { const sn = seen(); return recent().filter((u) => !sn.has(u.id)); };
  const host = () => { const n = document.querySelector('#main .hostline .host-plain'); return n ? n.textContent.trim() : ''; };
  const ringing = () => { const n = $('live-call'); return !!n && !n.hidden; };

  function badge() { const n = unseen().length; count.hidden = n === 0; count.textContent = String(n); }
  function drawUpdates() {
    const box = $('hud-updates'); box.textContent = '';
    if (!updates.length) { box.appendChild(el('p', 'hud-empty', s.noUpdates)); return; }
    const sn = seen(); const from = Date.now() - cfg.days * 864e5; let sep = false;
    for (const u of updates) {
      if (!sep && Date.parse(u.postedAt) < from) { box.appendChild(el('p', 'hud-sep', s.older)); sep = true; }
      const it = el('div', 'hud-item' + (sn.has(u.id) || sep ? '' : ' new'));
      const p = el('p', '', u.text); if (u.kind === 'fault') p.appendChild(el('span', 'hud-tag', s.fault)); it.appendChild(p);
      const where = u.room === 'all' ? s.allRooms : (cfg.roomNames[u.room] || u.room);
      it.appendChild(el('span', 'hud-meta', [where, day(u.postedAt), s['by_' + u.by] || ''].filter(Boolean).join(' · ')));
      if (u.url) it.appendChild(link(u.url, s.openCard));
      box.appendChild(it);
    }
  }
  function markSeen() { store.set('seen', JSON.stringify(updates.map((u) => u.id).slice(0, 200))); badge(); }
  function tab(name) {
    for (const b of panel.querySelectorAll('.hud-tab[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
    $('hud-updates').hidden = name !== 'updates'; $('hud-search').hidden = name !== 'search';
    if (name === 'search') $('hud-q').focus();
  }
  function open(name) { hideBubble(); drawUpdates(); panel.hidden = false; scrim.hidden = false; tab(name || 'updates'); if ((name || 'updates') === 'updates') setTimeout(markSeen, 1500); }
  function close() { panel.hidden = true; scrim.hidden = true; drawUpdates(); pill.focus(); }
  function hideBubble() { clearTimeout(fold); bubble.hidden = true; }
  // Once per host per day per computer: at a fresh page load or when the host under "Host now" changes.
  function maybeBubble() {
    const n = unseen().length; const key = host() + '|' + new Date().toDateString();
    if (!n || !panel.hidden || store.get('bubble') === key) return;
    if (ringing()) { setTimeout(maybeBubble, 30000); return; }
    store.set('bubble', key);
    $('hud-bubble-text').textContent = (n === 1 ? s.bubbleOne : s.bubbleMany).replace('{n}', n).replace('{room}', cfg.roomName);
    bubble.hidden = false; clearTimeout(fold); fold = setTimeout(hideBubble, 20000);
  }
  async function load() {
    try { const j = await api(''); updates = j.updates || []; cfg.roomNames = j.roomNames || {}; badge(); if (!panel.hidden) drawUpdates(); maybeBubble(); } catch (e) { /* keep what we have */ }
  }
  let timer = null; let last = '';
  async function runSearch() {
    const q = $('hud-q').value.trim(); const box = $('hud-results');
    if (q === last) return; last = q;
    if (q.length < 3) { box.textContent = ''; box.appendChild(el('p', 'hud-empty', s.searchHint)); return; }
    try {
      const j = await api('&q=' + encodeURIComponent(q)); if (q !== last) return;
      box.textContent = '';
      if (!j.results || !j.results.length) { box.appendChild(el('p', 'hud-empty', s.noResults)); return; }
      for (const r of j.results) {
        const it = el('div', 'hud-item'); it.appendChild(el('h4', '', r.title)); if (r.excerpt) it.appendChild(el('p', '', r.excerpt));
        it.appendChild(el('span', 'hud-meta', [r.board, r.list].filter(Boolean).join(' · '))); it.appendChild(link(r.url, s.openCard)); box.appendChild(it);
      }
    } catch (e) { box.textContent = ''; box.appendChild(el('p', 'hud-empty', s.failed)); }
  }
  cfg.roomNames = {};
  pill.onclick = () => (panel.hidden ? open('updates') : close());
  $('hud-close').onclick = close; scrim.onclick = close; $('hud-bubble-x').onclick = hideBubble; $('hud-bubble-go').onclick = () => open('updates');
  for (const b of panel.querySelectorAll('.hud-tab[data-tab]')) b.onclick = () => { tab(b.dataset.tab); if (b.dataset.tab === 'updates') setTimeout(markSeen, 1500); };
  $('hud-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(runSearch, 250); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden && !document.querySelector('dialog[open]')) close(); });
  const main = $('main'); let lastHost = host();
  if (main && window.MutationObserver) new MutationObserver(() => { const h = host(); if (h !== lastHost) { lastHost = h; maybeBubble(); } }).observe(main, { childList: true, subtree: true });
  // An incoming call wins: the hotline card sits under the drawer, so the drawer closes when the desk phone rings.
  const lc = $('live-call');
  if (lc && window.MutationObserver) new MutationObserver(() => { if (ringing() && !panel.hidden) close(); }).observe(lc, { attributes: true, attributeFilter: ['hidden'] });
  load(); setInterval(load, 5 * 60 * 1000);
}
/* c8 ignore stop */
