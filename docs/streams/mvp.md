# Stream: MVP build

Branch: `stream/mvp`. Vercel project `sherlocked-hostcockpit`. Preview deployments only until the orchestrator says production.

## Status (2026-12-09)

| Step | State | Proven | Not proven |
|---|---|---|---|
| 1. Skeleton, IP middleware, admin login | Code done | Unit tests: exempt paths, IP match (v4, v6, mapped), admin cookie, Edge Config read | On Vercel: block, whitelisted access, login |
| 2. Quinbook client (`lib/quinbook.js`, the only Quinbook module) | Done | Unit tests on fake data; one live read-only run: 17 rows today in 4 rooms, phone/language/slot link on all, notes decoded | Unpaid case live (none today) |
| 3. Room and desk page (elements 1-4, 8) | Done | Unit tests incl. Quinbook-down render; layout checked with fake data | On a room computer |
| 4. L1nda roster (5), on-call text (6) | Done | Live read-only run: 14 shifts over 2 days, first names only kept | Element 7 not possible: no shift-request endpoint in the L1nda API |
| 5. Admin API v1 + Edge Config store | Code done | 5 unit-test groups: HMAC, stale, replay, rotation, idempotency, version conflict, validation, notices, integrations | Against OS; Edge Config write (needs VERCEL_API_TOKEN) |
| Extra: feedback tab, Mrs. Hudson slot | Code done | Unit test of the route rules | Mail (needs Resend env) |

Run tests: `npm test` (fake data only).

## Design
- Game length per room (Rik, 2026-12-09): Alchemist 90, Vault 80, Architect 60, Brain Fog 75 min. A booking's end is start + game length (Quinbook slots can be shorter, e.g. Vault 60); this drives the time bar, "Now playing" and the "until" time.
- Turbo (Rik, 2026-12-09): Turbo days come from OS's venue roster (pushed as `settings.venue`, contract A.12; default Sat+Sun as in OS today, changes 1 Jan). On a Turbo day: Turbo label, "Turbo host now", and for Vault and Architect the resetter (L1nda "Reset Shifts" layer, now or next). L1nda has no Turbo shift type ("Geen diensttype"), so Turbo is known from the roster, not from L1nda.
- Language (Rik, 2026-12-09): English default UI; Dutch via `?lang=nl`, `staticTexts.language` or env `COCKPIT_LANG`. All screen texts in `lib/i18n.js`. Still Dutch on purpose: blocked page and admin mails (Rik's spec), bot replies, Telegram messages to hosts; guest opening message follows the booking language.
- Duplicate rows: within one order, lines for the same room and start time merge (a ticket line without slot id used to make a second row). Separate orders on the same room, start and phone stay visible and get a "Possible duplicate" label. The 20:00 case on 9 Dec could not be checked against live data from this session (its Quinbook login predates Rik's rights change).
- Risk accepted for now (orchestrator, 2026-12-09): someone at a room computer could scan another host's link QR and receive their messages; the bot names the person it linked, /ontkoppel undoes it, OS's list wins.
- Iteration 3 (Rik, 2026-12-09): quiet theme (hairlines, colour only as fine lines; NL label inverse gold); notices bar shows one line at a time, fading every 4.5 s, with arrows and a counter; game meta line bold, notes light. Phone numbers are a hotspot: dialog with copy button, SMS/WhatsApp switch, "Openingsbericht invullen" (draft NL/EN templates, `staticTexts.openingMessage` overrides) and a live QR code to scan with the host desk phone (sms:/wa.me link with text), plus "open on this computer". QR via qrcode-generator 2.0.4 (MIT) in `public/vendor`.
- Phone launch deck: same page under 700 px width: room tiles, now/next, "Meer spellen", "Hosts nu" with message buttons, Bellen/SMS/WhatsApp direct. `/` remembers the chosen room per device (`/?kies` resets). Phones only get in on a whitelisted network (Beurs wifi) or with an admin link.
- Host self-link: an unlinked host's name opens a QR with `https://t.me/<bot>?start=<one-time code>` (15 min, single use). The bot webhook `/api/telegram` (secret header) stores the link on "/start <code>" and replies "gekoppeld als ..."; "/ontkoppel" removes it. `settings.hostContacts` from OS overrides self-links. Webhook set once by an admin via `/api/telegram-setup`. The same webhook carries a seam for the notices pipeline (`handleNoticeUpdate`).
- Redesign (Rik, 2026-12-09): Booking Portal look (black, white text, gold Freight Display headings, warm-black panels with a 3 px brown border; tokens from `sherlocked-booking-portal/src/app/globals.css`). Every page loads all four rooms: the page's own room is the large main card, the other three are small cards on the right showing now/next and host. Clicking a card makes it the main card; "Terug naar eigen kamer" or 3 minutes without clicks returns home. Next game shows a live countdown; unpaid shows "Nog afrekenen bij binnenkomst".
- Host messages (Rik, 2026-12-09): a rostered host's name is clickable when `settings.hostContacts` links their L1nda employee id to a Telegram user; the dialog offers three quick lines or free text; the bot sends it privately with the room computer it came from (`lib/messages.js`, `/api/message`, contract A.11 draft). Hosts must start the bot once.
- Canonical URL: `https://cockpit.sherlocked.nl` (domain added to the Vercel project; DNS at one.com still to be set by Rik). `*.vercel.app` keeps working; nothing in the code depends on the host name.
- Vault/Architect desk: two computers (Rik). Default for both is the combined view `/desk/vault-architect`; single-room URLs stay.
- Notices v1.1 (draft in `docs/os-admin-api.md` A.9, cockpit side built): OS creates (POST) and edits (PATCH) notices with priority, startAt, endAt; one shared list with Telegram. Faults always shown, the rest rotate every 8 s, no cap.
- Plain Vercel functions plus Routing Middleware, no framework. One dependency (`@vercel/functions`).
- Rooms, locations and desks in `lib/rooms.js`. URLs: `/vault`, `/architect`, `/alchemist`, `/brain-fog`, `/desk/vault-architect`. Works for one or two computers at the shared desk.
- Access: middleware reads `cockpit_settings.settings.ipWhitelist` from Edge Config (30 s cache), falls back to `ALLOWED_IPS`. Else the admin cookie (12 h, signed with `COCKPIT_COOKIE_SECRET`).
- Blocked page (2026-12-09, replaces the shared password): OS look and logo, visitor IP, "Ben je admin? Vul je e-mailadres in." Always the same neutral answer. Admin (settings.adminEmails, env `ADMIN_EMAILS` fallback): one-time link, 15 min, single use, hashed in the store; the link opens a confirm button (so mail scanners cannot burn it) and sets the cookie for that browser only; the whitelist is untouched. Other @sherlocked.nl addresses: "ask an admin" mail, no link, no names. Mail only to allowed domains (default `sherlocked.nl`, exact match; Rik 2026-12-09); any other address gets no mail and the on-screen answer "Vul een @sherlocked.nl-adres in. Heb je dat niet? Vraag het je supervisor of manager." Limits: 3/address/h, 10/IP/h, 200/day; if the store is down no mail goes out. No break-glass password: when mail is down, admins at the Beurs are whitelisted anyway, and the whitelist can be changed in OS or Vercel.
- Exempt from the IP check: `/api/admin/*`, `/api/telegram`, `/api/voys/*`, `/login`, `/login/verify`, `/brand/*` (logo).
- Bookings: Quinbook orders list by play date plus one detail call per room order (note, per-item slot time, language, real paid amount). One row per room per slot. No server copy beyond a 60 s in-memory dedupe. The browser keeps the last good screen when a refresh fails and shows "Verversen mislukt" with the time and a Quinbook link. A fresh page during a Quinbook outage renders the room shell with roster, notices, an error line and links to Quinbook for today and tomorrow (tested).
- Roster: L1nda layer metrics per room plus the reset layer, 10 min cache, first name and times only.
- Refresh: whole page block every 5 min, notices bar every 60 s.
- Notices store `lib/notices.js`: normal/high max 48 h, faults max 14 days, schedulable up to 30 days ahead, kept 24 h after the end for OS history. `createNotice()`/`updateNotice()` are the seam; the Telegram webhook will call the same functions.
- Settings document in Edge Config key `cockpit_settings`: `{version, updatedAt, updatedBy, settings:{ipWhitelist, posters}, staticTexts:{onCall, captains}}`. `staticTexts` is outside contract v1; PUT /settings keeps it. OS needs a v1.1 field to edit it.
- Styling in `lib/theme.js` (CSS variables, `--accent` per room).

## Room page iteration, 2026-12-09 evening (Rik via orchestrator)
- Phone numbers inside notes are phone buttons (same dialog). Rule: 9 to 16 digits, single spaces or dashes, optional + or 00; not next to another digit and not followed by ":" so times, dates (8 digits), prices and order numbers stay text. Dutch 06... becomes +31 6.
- Every small card shows a quiet relative time ("in 54 min" under 90 minutes, otherwise "starts 20:00"); tomorrow's cards say "Tomorrow". The lead card says "in 25 min" before its start and "18 minutes left" while running.
- Room colours: Vault green, Architect yellow, Alchemist purple, Brain Fog blue. The main card's title, time bar and label use the room colour (the old fixed yellow bar is gone).
- "Now": a game is current from its start until start + game length, also after the Quinbook slot end; when two overlap the later start wins. Likely cause of Rik's missing current game: production still runs the build from before game lengths, where the slot end (60 min for the Vault) ended "now" early.
- Reset: only the nearest one. A thin brown line "Reset 40 min" after the current game; once that game is over it becomes a brown countdown bar above the next game ("Reset · 23 min to next game"). The page reloads itself 15 s after a game or reset ends, so the next game moves up without waiting for the 5-minute poll. Gaps over 120 min are not shown as a reset; an overlap shows "No reset time: 20 min overlap".
- Free slots: Quinbook 26 has `GET /v1/slots/calendar/{date}?iEvent={id}` (proven read-only in spike test 1; type `mask` = free slot). One call per room, cached 2 min, never blocks bookings. **The field names of a slot were not recorded in spike 1**, so the reader tries several names and the first call logs only the key names (`step: slots-shape`). Until checked in the Vercel logs, free slots may not appear. Shown as a dashed "Available"/"Vrij" row that opens the slot (or the day calendar) in Quinbook.
- "Open today's calendar in Quinbook" link under the games: `https://quinbook.com/seller/bookings/DD-MM-YYYY` (the day link already used).

## Reset, fourth pass 2026-12-10 (Rik via orchestrator)
- One countdown: while a reset runs, the reset bar is the only timeline; the next game card shows a static track and "starts 16:00". On a turbo reset the next card also gets "starts …".
- The reset looks like a game bar: brown top bar shrinking from the right, right-aligned "0 h 19 left (40)" where 40 = next start minus (previous start + game length). Before it starts: static track and "40 min planned". "Reset" in white, larger.
- Resetter: whenever the L1nda "Reset Shifts" layer has someone for Vault/Architect at that time, "Reset · Resetter: Ahmed". Otherwise nothing extra. No longer limited to turbo days.
- No fixed reset length anywhere. Two thresholds remain: a gap over 120 min is not shown as a reset (quiet spell), and TURBO_GAP_MIN = 10.
- Turbo (Rik, 2026-12-10): on a Turbo day (settings.venue) for the Vault or Architect only, with a resetter rostered, the normal reset row is labelled "Turbo reset" with the real gap (Vault 10 min, Architect 30 min on 1.5 h slots). The Alchemist and Brain Fog are never Turbo (hard-coded). An overlap is the warning on any day. TURBO_GAP_MIN is gone.

## Room page, third pass 2026-12-09 (Rik, direct)
- OS logo (from sherlocked-crm-portal `public/sherlocked-os-logo@288.png`) replaces the Sherlocked logo, on the room page and the chooser. Clicking it opens the room chooser (`/?kies`).
- Shared Vault & Architect desk view removed: no tile on the chooser, `/desk/vault-architect` lands on the chooser, and a device that remembered it forgets it.
- "Back to my room" moved from the main card header into the home room's side card (visible when another room is shown).
- Free slot row now uses the same border and background as the game cards. The reset line is dashed and quieter.
- Tomorrow cards: "Tomorrow" on its own line above the time. Name sits on the same baseline as the time on every card.

## Room page, second pass 2026-12-09 (Rik via orchestrator)
- Free slots mapped to the real slot fields (from a key-only log, now removed): free = `type: mask`, no `iOrder`, `bookCount` 0, not deleted; times `start`/`end` (local datetime); link `?slot=<iEventSlot or id>`. iOrder/iCustomer are only null-checked, never read or shown.
- Time text everywhere: "0 h 57 left (60)" while running (game length in brackets), "in 0 h 54" before start; small cards "in 0 h 54" under 90 min, else "starts 20:00". Side cards show it too, in the room colour.
- Game length is a setting: `settings.gameMinutes` (os-admin-api A.13), defaults Alchemist 90, Vault 80, Architect 60, Brain Fog 75. Later pushed from Ms Adler via OS.
- Titles gold everywhere (Rik); room colour only for bars, lines and time labels. Alchemist purple and Brain Fog blue brightened to pass 4.5:1.
- Contrast: no more opacity dimming on text; muted grey raised to #cfc6b8 (11:1 on the panel). Every text colour on the panel is at least 5:1 (brass reset text 5.2, Vault green 5.9, Alchemist purple 5.9, Brain Fog blue 5.7).
- Free slot row: same columns as the game cards, 2px dashed brass border. "Open today's calendar in Quinbook" has the same button style as "Back to my room".

## Notices bot: English commands and house rules (2026-12-09, Rik)
- Commands are English: `/fault <room|all> <text>`, `/all <text>`, `/solved <room|all>`, `/delete` as a reply; room commands unchanged. The Dutch `/storing`, `/alle`, `/opgelost`, `/weg` and the argument `alle` stay as silent aliases. Bot replies that name a command use the English names; the replies themselves are still Dutch (language not decided).
- Built-in `HELP_TEXT` = Rik's eight English house rules plus the English command list. It is the fallback; OS pushes the live text as `staticTexts.noticeRules` (A.14), used by `/help` and `/regels`.
- From here on `lib/notice-bot.js` is the only implementation; the spike on stream/notices is frozen. Its 26 tests are in `test/notice-bot.test.js` (24 ported earlier, plus the /solved-/delete test and one alias test).

## Notices bot (Telegram side of element 13), ported 2026-12-09
- `lib/notice-bot.js`: the spike's rules and AI step (spikes/notices), store calls made async. Order unchanged: fixed rules, then the Make AI step (8 s timeout, key header `x-make-apikey`, tolerant JSON extraction, `validateAiReply`), then the fixed rules again.
- `lib/notice-bot-store.js`: maps the bot onto the one shared notices list (`lib/notices.js`), so Telegram and OS notices are the same records. `source: telegram`, `postedBy: {telegramUserId, name}`. The Telegram message ref is stored on the record (not in the API) so an edit replaces and `/weg` removes it.
- Room ids: people type `/brainfog`; the store writes `brain-fog`. `/timecrimes`, `/parlay` and AI answers naming those rooms get "staat niet op de cockpit" (Make prompt unchanged).
- Who may post: OS `settings.posters` (cockpit room ids); env `TELEGRAM_CAPTAIN_ROOMS` / `TELEGRAM_CS_IDS` / `TELEGRAM_ADMIN_IDS` only while that list is empty.
- Routing in `/api/telegram`: private link commands (`/start <code>`, `/koppel`, `/ontkoppel`) first, everything else to the notices bot. Each reply is sent to the chat it came from.
- Off switch: the bot does nothing until `TELEGRAM_ALLOWED_CHAT_ID` is set (and the webhook itself is not registered yet). Without `NOTICES_AI_WEBHOOK_URL`, room commands post the original text and plain words get the retry message.
- Choices made here (tell me if you want them different): max notices per room is 50 as a safety value (Rik: no hard cap); `/opgelost vault` on a fault that covers several rooms only removes the Vault from it; a fault for all rooms is only cleared by `/opgelost alle` (management).
- Tests: the 24 spike tests are ported (the old `createServer` HTTP test is replaced by route and secret tests), plus 8 wiring tests.

## Done in Vercel
- Edge Config store `hostcockpit-settings` (team Sherlocked) created 2026-12-09, seeded with the current ALLOWED_IPS (values not in git). Connected: `EDGE_CONFIG` (read token, Sensitive), `EDGE_CONFIG_ID`, `VERCEL_TEAM_ID` set for Production and Preview. Production still runs the access spike, which reads only `ALLOWED_IPS`, so nothing changed there.
- Preview deployments from branch `stream/mvp` (alias `sherlocked-hostcockpit-git-stream-mvp-sherlocked.vercel.app`). Deploys go through the Vercel GitHub connection, not inlined files.

## Proven on the preview (fetched from Vercel's own network, not whitelisted)
| Check | Result |
|---|---|
| `/vault` from a non-whitelisted IP | 403 "Geen toegang" page with the visitor IP and help text |
| `/lib/rooms.js` (source path) | 403; only `public/` is served as static files |
| `/login` | 200, login form (exempt from the IP check) |
| `/api/admin/v1/settings`, `/api/admin/v1/notices/{id}` | Reach their functions (file routes work, dynamic `[id]` too); 500 "secret not configured": fails closed |
| Whitelisted visitor sees the page | Not proven: needs a whitelisted network, plus Quinbook and L1nda keys in Vercel |

## Needs from Rik
1. Env vars in the Vercel project (Sensitive, Production and Preview): `QUINBOOK_BASE_URL`, `QUINBOOK_CLIENT_ID`, `QUINBOOK_CLIENT_SECRET`, `L1NDA_API_KEY`, `COCKPIT_COOKIE_SECRET` (`openssl rand -hex 32`), `HOST_COCKPIT_ADMIN_SECRET` (`openssl rand -hex 32`, same value in OS), `ADMIN_EMAILS` (until OS syncs the list).
2. `VERCEL_API_TOKEN` (scope: team Sherlocked) for Edge Config writes from PUT /settings.
3. Upstash Redis via Vercel Marketplace, connected to the project (sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`).
4. Mail: `RESEND_API_KEY`, `MAIL_FROM` (verified sender domain), `FEEDBACK_TO`.

## Open
- Element 7 (open shift requests): not in the L1nda public API. Phase 2 or out.
- Brain Fog needs its own location IP on the whitelist (added in OS, not by this stream).
- Whitelist is one flat list for all rooms; per-location lists would need a contract change.

## Missed calls (element 14), built 2026-12-11
- Webhook `POST /api/voys/<VOYS_WEBHOOK_SECRET>` (`api/voys/[secret].js`, `lib/missed-calls.js`). Exempt from the IP whitelist; guarded by the secret path (min. 24 characters, constant-time compare, wrong secret = 404) and the Voys source range 195.35.114.0/23 (403 otherwise). POST only. Every non-2xx is logged with a reason, never a number or e-mail. Accepted events update the Voys integration status.
- Rule from spike test 4: inbound, dialled to a number in `HOST_DESK_NUMBERS`, ended, and no in-progress for that call_id = missed, whatever the reason. Other numbers, outbound calls and other events (recording_created, transfers) are dropped unstored.
- KV, 48 h TTL: `vcall:<id>` {answered, first time} while a desk call runs; `missed:<id>` {callId, at, number or null, reason}; `missed:index`. No names, targets or recordings.
- Callback: when the same number calls the desk again and is answered, its missed calls are removed.
- Page (2026-12-11, Rik): card titled "Host desk hotline · 020 261 6433" (number from the first HOST_DESK_NUMBERS entry, Dutch national format), directly under the room cards and above On call, on every room page (rooms are often unknown): last 24 h, newest first, max 8. Time, number (opens the phone dialog) or "Unknown number", and every booking of today with that number (first name, room, start), matched at render time from live Quinbook data. Calls from yesterday are marked. Card hidden while `HOST_DESK_NUMBERS` is empty; "not available" when KV fails.

## Host desk hotline step 2 (decision 17), built 2026-12-11
- All inbound desk calls are kept 48 h with status missed or answered (never who answered): `hl:call:<id>`, index `hl:index`. A missed call followed by an answered call from the same number keeps both rows; the missed one gets `calledBack` and shows "Missed · called back" in a quiet chip.
- Voicemails: `POST /api/voicemail/<VOICEMAIL_WEBHOOK_SECRET>` with JSON `{ at?, number?, transcript }` (Make will call it; intake scenario waits on a sample mail). Exempt from the IP whitelist, guarded by the secret path; transcript required, capped at 2000 characters, body max 20 kB; stored as `hl:vm:<id>` for 48 h. Logs never carry the number or text.
- Hotline list: last 24 h, max 10 rows, chips Missed (red), Answered (quiet), Voicemail (gold, first line of the transcript).
- Person card: clicking a number in the hotline list opens the contact dialog with a person section on top (`GET /api/person?number=`, behind the IP whitelist). Only numbers that called in the last 48 h are looked up (404 otherwise), so the card cannot be used to search arbitrary numbers. Shows Known / Not in Quinbook, bookings from 7 days back to 60 days ahead (first name, room, date and time, Quinbook link; past ones dimmed), and the 48 h history with voicemail transcripts. Then the usual Message | Call tabs.
- Quinbook lookup (`bookingsForPhone` in lib/quinbook.js): order list over the date range only, no detail calls, about one list call per 100 orders (roughly 10 calls for 67 days at current volume), per request, never cached. Logs counts and time only. Live cost not measured from here (no Quinbook calls from this container).

## Hotline and person card rework (Rik, 2026-12-11)
- Hotline list: withheld numbers without a voicemail are hidden. A number found in this week's or upcoming bookings shows the first name instead of the number, with the relevant booking day under it ("today" or dd-mm, then all rooms of that day on one line). Voicemail preview is one line. Four rows per page with a pill pager; the current pill fills in 8 s and the list moves on; hover pauses; clicking a pill jumps.
- Names come from `bookingsInRange` (lib/quinbook.js): the order list from 7 days back to 60 days ahead, matched by phone, 60 s in-memory dedupe per instance, never stored. Fetched only when the hotline holds at least one number.
- Person card is a wide dialog: left the person (name, number, copy, Known / Not in Quinbook, bookings with Quinbook links, upcoming first, 5 per page); right the tabs Message | Call | History (opens on History). Booking cards keep the narrow dialog without History.
- Webhook secrets are trimmed before comparing (a pasted env value may carry a space or newline).
- Status icons instead of labels (Rik, 2026-12-11): gold voicemail ("Read voicemail"), red missed ("We missed this call"; dimmed when called back), green incoming ("We answered"), green outgoing ("We called back"). Inline SVG, tooltip and aria-label.
- Outgoing desk calls: an outbound call whose caller is a desk number is stored as status "outgoing" (48 h, number only) and marks that number's earlier missed calls as called back. Not yet seen live whether Voys reports the desk number as caller on calls from the Beurs phones.
- Booker's first and last name in the hotline list and person card when known (Rik, 2026-12-11). Quinbook field assumed lastName (fallback surname); not yet seen in a live list row.

## Removed for good (Rik, 2026-12-11)
- Host-to-host messages via Telegram: clicking a host name no longer opens a message or link dialog; names are plain text. Removed api/message.js, api/link.js, lib/messages.js, lib/hostlink.js and the bot's /start <code>, /link, /unlink (/koppel, /ontkoppel) commands. Private messages to the bot now get the normal notices-bot redirect. The admin API still accepts settings.hostContacts from OS but nothing uses it. Old self-link records (KV keys hl:emp:*, hl:tg:*, no expiry) should be deleted by hand in Upstash.
- "Open on this computer" in the contact dialog: hidden on computers; on phones the button stays as "Open SMS" / "Open WhatsApp" because there the QR code is hidden and it is the only way to send.

## Hotline performance fix and person modal (2026-12-11, after Rik's production test)
- Problem: the range lookup (7 back to 60 ahead: 476 orders, 26-31 s) ran inside the page render and /api/view, so one hotline number made the whole cockpit ~30 s slow.
- Fix: the page and /api/view never run it. The hotline card renders at once with numbers and today's names; the browser then asks `/api/view?part=hotline` for the same card with names from this week and the next two weeks, and swaps it in. The person card does its own lookup.
- Window now 7 days back to 14 ahead (was 60). The order list fetches pages after the first in parallel (4 at a time) when Quinbook reports a total; the range list is cached in memory for 10 minutes per instance with one fetch at a time (never in KV). No server-side phone filter was found in our Quinbook client; Quinbook 26 docs not checked live from here.
- Number match: Voys +31..., Quinbook 0031..., national 06/020 and other countries (00 <-> +) all normalise to E.164 before comparing; tests added.
- Person modal: fixed size (up to 1180 x 800, 94vw x 90vh), panes scroll inside; Close centred at the bottom; tabs "Call history | Send message | Call now", opens on Call history; history rows show icon plus label (Missed call, Answered, Voicemail, Called back); without bookings no heading and no badge, one line "No bookings connected to this phone number."
- Hotline rows match the room-card line (Rik, 2026-12-11): time in the size of "Now:", name or number on the same baseline in the style of "16:00 Ilker", then the icon and a one-word status in the language-chip style (MISSED, ANSWERED, VOICEMAIL, CALLED BACK, OUTGOING).
- Range lookup, second try: live the 21-day list still took 37-44 s (331 orders in 100-order pages, ~10 s per page; Quinbook gave no `total`, so pages ran one by one). Now one list call per day, 7 days at a time; the log line adds `days` and `slowestDayMs`.
- Footer on every page and on the blocked page: "Refresh" (/refresh back to the current path, browser cache cleared) and the version: short commit sha plus the last 8 characters of the Vercel deployment id (VERCEL_GIT_COMMIT_SHA, VERCEL_DEPLOYMENT_ID; "dev" when unset).
- Missed-call rule refined (2026-12-11, Rik's dial plan): missed = inbound to the desk number, at least one "ringing" event and no "in-progress". Calls that never rang a phone (IVR options 3/4/5/Overig, out-of-hours announcement) are not stored or shown.
- Range lookup, third try (2026-12-11): live per-day with 7 at a time took 23 s (slowest day 8.2 s). Now all days at once; after any 429 from Quinbook, 11 at a time. Log line adds concurrency.
- Two-step lookup (Rik, 2026-12-11): first the near window (2 h ago to 24 h ahead) from today's and tomorrow's day lists, which the page already loads (60 s dedupe), so usually no extra Quinbook call; then the wide window (7 back, 14 ahead). Hotline names and the person card show the near result at once; the card says "Searching other dates..." until the wide step is done. Log lines: {integration:'hotline', step:'names-near|names-wide|person-near|person-wide', ms}.

## Live desk call (backlog B2, Rik 2026-12-11)

- Voys "ringing" on a desk number sets `live:ring:<call_id>` (number, startedAt; TTL 2 min, refreshed per ringing event); "in-progress" or "ended" clears it.
- GET /api/live (behind the whitelist, no-store): KV only, no Quinbook or L1nda calls. First name only when today's bookings are already in that instance's Quinbook cache.
- Page polls every 3 s, paused while the tab is hidden. Ringing: the notices bar never changes (Rik, 2026-12-12); hotline card glows with a pulsing orange handset row. prefers-reduced-motion stops all animation.
- Hotline list no longer rotates by itself; paging by arrows and dots only.
- Not yet seen live: whether Voys sends "ringing" before IVR options finish (an IVR choice that never rings a phone shows nothing, as intended).
- Per room (Rik, 2026-12-11): a ringing call shows only in the room whose phone rings. Voys `destination.target(s)` on ringing gives our phone's account number and name (never its number is kept). env HOST_DESK_PHONES maps them: `vault=<id>|<id>,architect=<id>`. Not set: every room shows the call. Each ringing event logs `{step:'ringing-targets', targets}` (own devices only) so the map can be filled from one test call per room.
- Preview-only demo: `?demo=ringing` on a room URL shows a fake call (VERCEL_ENV !== production); no polling, nothing stored.

## One person modal, splash order, tab icon (Rik, 2026-12-12)

- Every phone number (booking cards, notes, hotline rows) opens the same two-part modal: person left, tabs Send message | Call now | Call history, opening on Send message. Call history shows "Loading..." until the person call returns.
- Privacy guard kept: the wide lookup (7 days back, 14 ahead) runs only for numbers that called the hotline in the last 48 h. Other numbers get the near window only (2 h ago to 24 h ahead, what the page already shows); the API answers complete at once.
- Room chooser order: Architect, Vault, Alchemist, Brain Fog.
- Tab icon from the OS logo, gold on black: favicon.ico (16/32/48), favicon-16/32.png, apple-touch-icon.png (180). No SVG: the logo exists only as PNG. Icons are exempt from the IP whitelist (also on the blocked/login page). Page title already per room ("The Vault · Host cockpit").
- Voicemail look (Rik, 2026-12-12): one muted snippet line under the number (click or Enter opens the person modal); full transcript in Call history as a gold-edged quote block. Preview-only ?demo=voicemail adds one fake voicemail (number +31600000000) to the hotline list and its person card.
- Correction (Rik, 2026-12-12): during a ring the notices bar shows, centred, the shaking orange handset plus "Incoming call <name or number>", pushing the notices aside; the bar keeps its gold colour (no glow, no recolour). Normal notices return when the ring ends.

## Slot captains from the Internal Note (Rik, 2026-12-12)

- Before: notes were never parsed. Every slot of an order showed the booker's first name and phone; the note (with the captain lines and the portal "Please use" line) was shown raw under it, phone numbers in it clickable. The portal line changed nothing.
- Now (lib/slot-captains.js): a line "HH:MM <word>: <Name> <phone>" sets that slot's contact (first word of the name, phone formatted). Tolerant of a typo in the word, extra spaces, "16.30", and +31 with spaces / 0031 / 06. Matched by start time, so two rooms at the same time in one order would get the same captain. The portal "Please use" line is never a captain line and never overrides one; with no captain lines the booker stays the contact. Unparseable lines change nothing; the raw note is always shown.

## Wide desktop layout (Rik, 2026-12-14)

- From 1400 px wide: three columns, tops aligned: selected room (2fr), other rooms (1fr), hotline plus On call (1fr). Host line of the shown room moves into the header under the greeting, right-aligned; it follows a swapped main card. "Open today's calendar in Quinbook" also sits next to the room title.
- Below 1400 px the previous layout is unchanged (main card + one right column with rooms, then hotline); phones unchanged (hotline stays hidden there, as before).
- Fix in passing: markCalledBack looked back 48 h from the wall clock instead of from the call time, so two tests broke once the fixture date was over 48 h old.
- One calendar button only (Rik, 2026-12-14): next to the room title, on every screen width; the one at the bottom of the room card is gone.

## Game messages in the contact modal (Rik, 2026-12-14)

- lib/game-messages.js: per room { id, label, when, text, needsInput }. Vault: Invite (60 min before), Start (start + 3; Turbo at the start, assumption pending Rik), Codename (after the team replies), Walkie (codename field; QR blocked until typed). Alchemist: Invite, when-to-send "[to decide]" (docs/OPEN-FOR-RIK.md). Architect not in this build.
- New first tab "Game" (NL "Spel") when opened from a booking card of a room with game messages; from a hotline row only for a booking today in such a room that is not finished, and there the first tab stays Send message. It reuses the Send message pane (text area, QR, SMS/WhatsApp toggle); the "Prefill start text message" button is hidden when the Game tab applies. Due step = subtle gold ring; selected = filled gold. QR uses the slot's contact (captain from the note, else booker). Nothing is sent or stored.
- Every modal (Rik, 2026-12-14): [x] top right (Esc still works), Close docked at the bottom edge, message text area grows into the free modal height (QR stays visible).
- Phones to rooms (Rik, 2026-12-14): Voys account 202 = Vault and Architect, 203 = Alchemist. HOST_DESK_PHONES=vault=202,architect=202,alchemist=203. Brain Fog has no desk phone yet, so it shows no ringing once the map is set.

## Person modal fixes (Rik, 2026-12-15)

- [x] removed again; Close at the bottom and Esc stay.
- Tab label "Call history (n)" once the person data has loaded (n = the stored calls and voicemails it lists).
- "Known in Quinbook" badge links to the nearest booking in Quinbook (same tooltip as other Quinbook links). Booking lines were already links with "Open in Quinbook"; they now underline on hover.
- Email (decision 21): the booker's email from Quinbook (customer.emailAddress: confirmed in Quinbook's public Swagger at api3.quinbook.com/swagger, OrderV2CustomerDto has emailAddress next to firstName, lastName and phone1) shows as a mailto link on the person card only, from the nearest booking that has one. Read live, never stored, not on cards or the hotline list.
- Why Shiyi showed an email before: the cockpit never read customer email until now, so it cannot have come from the person-card code. Most likely the email was typed into a name field in Quinbook (first/last name) or came from the note text; not verifiable without the real order.
- Game messages from OS (decision 22, A.15): lib/game-messages.js now holds the built-in texts in the OS format ({start_time}, {team_codename}, timing, whenText, requires). GET/PUT /api/admin/v1/game-messages with version lock; stored under Edge Config key game_messages; page reads the stored copy (30 s cache), falls back to the built-in texts when missing or invalid.
- Notice detail (decision 23, A.16): optional detail { body, url } on notices from OS; tap the notice ("More >") for a small modal; https links only, shown as their domain, new tab with noopener noreferrer. Preview-only ?demo=notice adds one fake notice with a detail.

## Who to contact (decision 25, 2026-12-15)

- Contract A.17 in docs/os-admin-api.md. Code: lib/contacts.js (validation, contactActive, amsNow, contactsFor, demo rows).
- Room page block "Who to contact": rows for this room that apply now, urgent first, max 4; recomputed in the browser on
  every tick (15 s) and after each refresh. None now: one line plus "All contacts". Empty list: old On call card.
- "All contacts" modal (#ct-dlg), grouped by name, when and note per row, Close at the bottom.
- Phone number opens the person modal on the Call tab (no Quinbook lookup). Telegram handle and group as text, no t.me
  link (room PCs have no Telegram). url opens in a new tab.
- Narrow screen (<=700 px): only the first row plus the link.
- Preview demo: ?demo=contacts (fake rows, carried in polls).
- Decision 27: "Open in Trello" button next to the block title (also on the old On call card) from staticTexts.contactsUrl (https, trello.com only). Not repeated in the All contacts modal. Demo URL https://trello.com/c/demo.

## Part 1 of 2026-12-16: loading, date, voicemail, notice animation

- Staged loading (render.js loaderHtml/stages/armLoaders): ~0 s what is fetched, 3 s "taking a little longer", 7 s
  "almost there"; pulsing dots, static with reduced motion. Applied: first page load (streamed boot screen), Refresh
  (toast over the old page), person card left (ldPerson), Call history (ldHistory), "searching other dates" (ldDates).
  The 5-minute background refresh stays silent (old data stays, stale banner on failure).
- First load: api/page.js streams head + boot screen at once, then the page in the same response. Server render
  waits on Quinbook today (~4.4-7 s in production logs) then tomorrow, so about 9-13 s cold.
- Date left of the clock ("Wed 16 Dec" / "wo 16 dec"), Amsterdam time, updated each 15 s tick.
- Voicemail snippet opens the person modal on Call history with the full transcript shown at once.
- Notice change animation: A (default) light sweep + slide-in; B typewriter (?demo=typewriter, previews), max 1.5 s.

## Part 2 of 2026-12-16: handover note between hosts (behind HANDOVER_ENABLED, preview ?demo=handover)

- lib/handover.js (KV key handover:<room>:<written date>, TTL 48 h; demo keys handover-demo:*, 1 h), api/handover.js
  (GET ?room=; POST write/read). Text max 300, textProblem rules (no phone, e-mail, link), sender = first name of the
  host on shift on that page at the time of writing (sent by the page, nobody logs in).
- Shown the next day (or the day after, within 48 h) on that room's page: envelope overlay until opened; open ->
  short animation -> modal (reuses the notice detail modal). Read state on the server, so the second desk computer
  does not show it again. After reading: one notices-bar item "Note from <name>" for the rest of that day, tap reopens.
- Tomorrow label: "Tomorrow · Host: <name> <start>" from the L1nda roster (tomorrow's first shift), envelope on the
  home room. Last hour of today's last shift: quiet "Leave a note for tomorrow's host?" link under the label.
- Defaults not yet confirmed by Rik; easy to change in lib/handover.js (window, TTL, max) and render.js (label).

## Hotline names: fewer range lookups (2026-12-16)

- Client keeps the last named hotline card in page memory (never storage) and reuses it after a refresh while the
  rows are unchanged, max 30 min. Near first; wide only when near missed a number (server also skips it then).
- Wide failure: /api/view?part=hotline returns hotline:null, the page keeps what it shows.
- Quinbook range: 6 list calls at a time (3 after a 429); one retry after 500 ms on 500/502/503 for list calls.
- Log lines: {"integration":"hotline","step":"names-wide",...} (with skipped / failed), and the quinbook range-lookup line.
