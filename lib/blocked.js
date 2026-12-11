// The page a visitor sees when their IP is not on the whitelist. Styled like the Sherlocked OS login
// (black, brass/gold, Freight fonts, OS logo). Admins can ask for a one-time link by e-mail.
import { esc } from './http.js';

import { safeReturnPath } from './access.js';
import { versionLabel } from './version.js';

export function renderBlockedPage({ ip = '', message = '', status = 403, path = '/' } = {}) {
  const safeIp = String(ip).replace(/[^0-9a-fA-F:.]/g, '');
  const body = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Geen toegang · Host cockpit</title>
<link rel="stylesheet" href="https://use.typekit.net/xtx0tcx.css">
<style>
:root{--ink:#0d0b09;--panel:#171310;--brass:#aa7d51;--gold:#daa520;--sand:#d3c99c;--paper:#f7f2ea;--muted:#a1a1aa}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2rem;padding:1.5rem;
background:var(--ink);color:var(--paper);font-family:"freight-sans-pro",ui-sans-serif,system-ui,sans-serif}
img{height:220px;width:auto}
.card{width:100%;max-width:24rem;border:1px solid rgba(170,125,81,.3);background:var(--panel);border-radius:.5rem;padding:1.25rem}
h1{font-family:"freight-display-pro",ui-serif,Georgia,serif;font-weight:500;font-size:1.5rem;margin:0 0 .5rem}
p{margin:.4rem 0;font-size:.9rem;color:var(--muted)}code{color:var(--sand)}
label{display:block;margin-top:1.25rem;font-size:.9rem;color:var(--muted)}
input{width:100%;margin-top:.5rem;border:1px solid rgba(170,125,81,.4);background:var(--ink);color:var(--paper);border-radius:.375rem;padding:.5rem .75rem;font:inherit;font-size:.9rem}
input:focus{border-color:var(--gold);outline:none}
button{width:100%;margin-top:1rem;border:0;border-radius:.375rem;background:var(--gold);color:var(--ink);padding:.55rem 1rem;font:inherit;font-weight:600;font-size:.9rem;cursor:pointer}
button:hover{background:var(--sand)}.foot{color:var(--muted);font-size:.8rem;text-align:center}.foot a{color:var(--muted)}.retry{display:block;margin-top:1rem;text-align:center;border:1px solid var(--gold);border-radius:.375rem;padding:.5rem 1rem;color:var(--gold);text-decoration:none;font-weight:600;font-size:.9rem}.retry:hover{background:rgba(218,165,32,.1)}.msg{margin-top:1rem;color:var(--sand)}
</style></head><body>
<img src="/brand/sherlocked-os-logo@288.png" alt="Sherlocked OS" width="179" height="220">
<main class="card">
<h1>Geen toegang</h1>
<p>Dit adres staat niet op de lijst.</p>
<p>Jouw IP: <code>${safeIp || 'onbekend'}</code></p>
<a class="retry" href="/refresh?to=${esc(encodeURIComponent(safeReturnPath(path)))}">Opnieuw proberen</a>
<form method="post" action="/api/login">
<label for="email">Ben je admin? Vul je e-mailadres in.</label>
<input id="email" name="email" type="email" required maxlength="254" autocomplete="email" placeholder="jij@sherlocked.nl">
<button type="submit">Stuur mij een link</button>
</form>
${message ? `<p class="msg">${esc(message)}</p>` : ''}
</main>
<footer class="foot"><a href="/refresh?to=${esc(encodeURIComponent(safeReturnPath(path)))}">Vernieuwen</a> · versie ${esc(versionLabel())}</footer></body></html>`;
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}
