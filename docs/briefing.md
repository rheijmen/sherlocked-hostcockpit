# Host cockpit: briefing (working snapshot)

Snapshot of the Claude Doc "Host cockpit: briefing for the Beurs start page" (rev 112, 4 Dec 2026). The doc is the source of truth and carries the comments; this file is what Claude Code reads. If they disagree, the doc wins.

Doc: https://claude.ai/artifact/MZBKyoM2aaf4AFW1idQEvH

## Goal

A read-only page that opens first on each Beurs room computer and shows that room's bookings, notes, phone numbers and shift information in one place. Victor approved a December rollout if it already works somewhat. Based on recorded conversations with Victor and Marcello and earlier Sherlocked OS decisions.

## What it shows

MVP = elements 1-8. Pulled forward by Rik on 2026-12-08: 13 (notices bar) and 14 (missed calls). Review highlights (10) were pulled forward and then parked the same day. Everything else waits until the MVP runs on the room computers.

| # | Element | What it shows | Source | Phase |
|---|---------|---------------|--------|-------|
| 1 | Today's bookings per room | Up to 4 games (6 on turbo days): time, name, phone, players, language. Whole row links to the Quinbook order. Phone is plain text (room computers cannot place calls). | Quinbook orders and slots, read-only | MVP |
| 2 | Notes, visible | The internal note in a bold colour on each booking, no click needed. Payment only when it deviates (unpaid, or a small amount to pay on site). | Quinbook internal note | MVP |
| 3 | Current and next game | Game in progress and the next one shown larger, the rest compact. | Quinbook | MVP |
| 4 | Next games | Following games with language and number of players so the host can reset the room (for example the Architect in Dutch). Blocks move up when a game starts; the next day's first games follow below today's last. | Quinbook | MVP |
| 5 | Who is hosting | Host per room now and who is next; on Saturdays who does the turbo reset. Room captain per room as static text edited in OS. | L1nda API (calendar feed only as fallback) | MVP |
| 6 | On-call | Who to call to escalate and when, as a small block. Static at first, from Gunnar's poster. | Static text, edited in OS | MVP |
| 7 | Open shift requests | Date, requester and shift. | L1nda API (active; endpoints unconfirmed) | MVP if the API allows, else phase 2 |
| 8 | Greeting | Good morning / afternoon / evening / night with the host's name. | Roster | MVP |
| 9 | Events agenda | Upcoming fun events only; add-event button. | OS | Phase 2 |
| 10 | Latest reviews | First step: highlights only, the positive Google reviews, newest first, names highlighted. Tripadvisor and the full list later. | Google Business Profile API (research done in `docs/streams/reviews.md`; access request not submitted) | Parked by Rik 2026-12-08 |
| 11 | Fun budget | One shared jar for all rooms and hosts: EUR 2 per review, shown as a charging battery, this year against last year. No leaderboard. Rik: the jar needs more thought first. | Same as reviews | Phase 2, on hold |
| 12 | Room changes | No separate feed. Changes reach hosts through the team captains' Telegram message; a long-running fault stays visible in the notices bar until fixed. | Telegram via notices bar | Merged into 13 |
| 13 | Notices bar | Yellow bar at the top for what matters now: a fault that stays until fixed, a captain's message, a push from management. Per room or all rooms. Includes an AI step (13a, below). | Telegram bot straight to the cockpit (no Make, decided by Rik 2026-12-08; not OS: the cockpit stays separate) | Pulled forward |
| 14 | Missed calls | A call to the host desk nobody answered, with caller name and voicemail transcript when one was left. Matched by phone number to a booking where possible; shown in every room because the room is often unknown. One number can match several rooms, so show name and booking times, not one room. | Voys call notifications (see spike test 4) | Pulled forward, if spike test 4 proves it |

### 13a. AI step in the notices pipeline (decided by Rik 2026-12-08, part of element 13)

Hosts write in plain words in the Telegram group; the bot turns that into a short ticker line.

1. A message arrives in the group "Hostdesk meldingen" from a listed sender (captain, customer service, management).
2. Fixed rules run first, in the cockpit code: sender role, own rooms only for captains, length, no phone numbers, e-mail addresses or links. The AI cannot override these.
3. The AI step decides: is this a notice or not; which room(s) or all rooms; is it a fault (stays until cleared) or a message (48 hours). It rewrites the text into one short line in plain Dutch, for example "Vault: einddeur klemt, stevig duwen."
4. The bot replies in the group with what will appear on screen, and how to undo it (/weg).
5. Not a notice (chat, personal, off-topic): nothing is posted; the sender gets the redirect at most once per hour.
6. If the AI step fails or times out: post the original text if it passes the fixed rules and carries a room command, otherwise ask the sender to try again. The notices bar never depends on the AI.

Where the AI runs: Telegram -> cockpit (rules, roles, store) -> Make scenario (Custom webhook -> Anthropic Claude "Create a Prompt" -> Webhook response) -> cockpit. Make holds the prompt so Rik can tune it without code. Telegram stays connected to the cockpit, not to Make.

Privacy: team messages go to the AI provider via Make; no customer data. Say so in the house rules.

## Decisions

| # | Decision | Recommendation | Who |
|---|----------|----------------|-----|
| 1 | Access to the page | IP whitelist of the two fixed Beurs IPs, with an admin login from elsewhere. Editing stays with a very small group (Marcello, Rik, possibly one more person). Check first that the IPs are Sherlocked's alone. | Rik, Victor |
| 2 | Roster source | L1nda API, now active (EUR 25 per month). Calendar feed is unverified; nobody has confirmed L1nda offers one. Settled after the spike. | Rik |
| 3 | What a booking row contains | Name, phone, number of players, language, Notes, Quinbook order link (make the whole row clickable). | Marcello |
| 4 | Always open first | Browser start page that opens on login. Needs someone who manages the room computers. | Rik, Marcello |
| 5 | Fun layer in December | Wait until the MVP runs. Shared jar yes, host leaderboard no. Phase 2 blocks can show as "coming here" placeholders. | Victor, Marcello |
| 6 | Review jar budget | EUR 2 per review; separate base budget for events Sherlocked already pays. Gunnar wants the base budget kept apart. | Victor, Gunnar |
| 7 | Event rules | Fun events only. Birthdays only with consent. Who approves added events is open. | Victor |
| 8 | Rollout | Shadow week on the real computers next to today's way, then Victor's go. | Victor |
| 11 | Notices bot setup (2026-12-08) | Setup B: privacy mode off in BotFather, no admin rights for the bot. House rules approved; Rik pins them. Captains post only for their own rooms; customer service may also use /alle; management can do everything. | Rik |
| 12 | Manage from Sherlocked OS (2026-12-08, decided) | Rik wants the cockpit settings in OS (sherlocked-crm-portal, page "Host Cockpit" already reserved): live notices with delete, who may post (captains and rooms, customer service, management), IP whitelist, status of the integrations. Proposed design: a "Host Cockpit" module in the OS access matrix (view/change); OS talks to the cockpit through a secured admin API; the cockpit caches settings and keeps running when OS is down; keys stay in Vercel, OS shows status only. Env-var lists are a stopgap for the live test. | Rik |
| 13 | IP whitelist in OS (2026-12-08) | Own OS page "IP whitelisting", editable by admins only (Marcello, Victor, Ella, Rik). OS writes through the admin API; the cockpit keeps its copy in Vercel Edge Config on its own project and falls back to the `ALLOWED_IPS` env var if Edge Config fails. The cockpit never calls OS at runtime. | Rik |
| 14 | Pages and locations (2026-12-09) | The cockpit is a standalone page, not inside OS, pinned as the browser start page on each room computer; each room has its own URL and may look slightly different. Beurs: Vault and Architect share one host desk room, Alchemist has its own host desk. Brain Fog is at another address with its own location and rules, and is in scope. Room ids: vault, architect, alchemist, brain-fog. Open: one or two computers at the Vault/Architect desk. | Rik |
| 15 | Notices source (2026-12-09) | Both, OS first and Telegram second, into one shared list in the cockpit. OS can create, edit and delete notices with start and end time; Telegram notices keep the automatic expiry. No hard cap of 5: faults first, the rest rotate. Needs a v1.1 addition to the admin API (create and edit notice). | Rik |
| 16 | Domain and additions (2026-12-09) | Canonical address `cockpit.sherlocked.nl` (added to the Vercel project; DNS record pending). Design: Booking Portal as inspiration, with the OS logo. Added to scope by Rik: a feedback floater for hosts (mail to Marcello) and a chat "Mrs. Hudson (Beta)" over the Beurs SSoT, built in a separate stream. Upstash Redis approved as the expiring store. Vault/Architect desk has two computers. | Rik |
| 17 | Host desk hotline and person card (2026-12-11) | The missed-calls card becomes "Host desk hotline · 020 261 6433", placed above On call. All inbound hotline calls are kept 48 hours with status missed or answered (not who answered). Voicemail transcripts are kept 48 hours as entries. Clicking a caller's number opens a person card: known in Quinbook yes/no, bookings from 7 days back to upcoming (first name, room, date/time, Quinbook link), the 48-hour history of calls and voicemails for that number, and Message/Call. Bookings are looked up live, never stored. | Rik |
| 18 | No host-to-host messaging (2026-12-11, final) | Host-to-host Telegram messaging is removed for good: host names are plain text, no message or link dialog, no /start <code>, /link or /unlink in the bot. settings.hostContacts from OS is accepted but unused; the OS screen for it goes. Leftover self-link records in KV (hl:emp:*, hl:tg:*) are deleted by Rik in Upstash. "Open on this computer" is hidden on computers; on phones "Open SMS / Open WhatsApp" stays. Rik: "we komen er niet op terug". |
| 19 | Live incoming call (2026-12-11) | Backlog B2 approved. While the desk number rings, the hotline row glows and shows a pulsing handset, and the notices bar shows "Incoming call <number>" centred, pushing other notices aside. Delivery by quick-check polling of a small whitelisted endpoint every 2-3 s (ringing state in KV, ~2 min TTL); no WebSockets or paid push service. The hotline card no longer auto-rotates. PWA parked. |
| 20 | Game messages in the contact modal (2026-12-14) | A "Game" tab in the contact modal, first tab when opened from a booking card of a room with templates (otherwise only when the number has a booking today in such a room). Numbered buttons 1..n with a caption each, a one-line "when to send", the prefilled editable text with the booked start time filled in, and the QR (SMS or WhatsApp) for the host desk phone. The cockpit sends nothing and stores nothing; the QR uses the slot contact (captain), not always the booker. Vault first (4 messages), Alchemist second (1 message, timing still to decide). Architect later: it needs images, see docs/spike-findings.md (WhatsApp click-to-chat prefills text only, no image attachment; images need a public link). Templates are static text in the repo for now; moving them to Sherlocked OS is a later option. |
| 21 | Person modal: email and small changes (2026-12-15) | The person card may show the booker's email under the number as a mailto link when Quinbook has it. It is read live with the booking data, never stored, and shown nowhere else (not on cards, not in the hotline list). The modal has no [x] button (Close at the bottom and Esc stay). The tab reads "Call history (n)" with the number of stored lines. The "Known in Quinbook" badge and the booking line link to Quinbook, with the usual hover tooltip. |
| 22 | Game messages editable in OS (2026-12-15) | The texts of the Game tab move to Sherlocked OS (Host Cockpit > Text messages). Per room (Vault, Architect, Alchemist, Brain Fog) a grid of at most 6 messages: short label (one word), text with placeholders, a when-to-send note and a timing rule. OS pushes them to the cockpit like the other settings (own Edge Config key, versioned); the cockpit never calls OS at render time and falls back to the built-in texts. No images yet (Architect images later). |
| 23 | Notices with a detail (2026-12-15) | A notice (from OS, later Telegram) can carry a detail: a short text and an optional https link, opened by tapping the notice in the bar. First version: text and link only, no image (confirmed by Rik, 2026-12-15). Same retention as notices today: 48 hours, faults up to 14 days. No customer data. |
| 24 | On call and room captains edited in OS (2026-12-15) | OS gets one screen under Host Cockpit to enter the on-call text (element 6, max 500 characters) and the room captain per room (element 5, name only). It pushes them through the existing settings route (`staticTexts.onCall`, `staticTexts.captains`); the cockpit already shows both and needs no change. |
| 25 | Who to contact list (2026-12-15) | The on-call block becomes a dynamic contact list, edited in OS on the On call tab: at most about 12 rows, each with what it is for, who, how (call, Telegram or a group post, with number, handle or group name), when (weekdays plus a time window, or always), an optional note, an urgent flag, an optional https link and optional rooms. The cockpit shows only the rows that apply now (urgent first, 2 to 4 lines) and a link to the full list grouped by person; a phone number opens the existing contact modal with the QR code. Version with time windows chosen by Rik. The free on-call text stays as an optional note; room captains are unchanged. Staff phone numbers are typed into OS, never committed to git, fixtures or docs. SumUp PIN codes never go into the cockpit or OS. |
| 26 | Mrs. Hudson stream, discovery first (2026-12-15) | A separate stream (`stream/hudson`, file `docs/streams/hudson.md`) for the host chat "Mrs. Hudson (Beta)" from decision 16: answers from the Beurs brain, refers to the Trello cards for more, shows the latest room updates and now and then offers a prompt bubble (for example the updates of the past weeks). First step is research only: where the knowledge lives today, how room updates flow (among others a Telegram group), who may post what, and how to capture that for OS and the cockpit. No build, no bot in a staff group and no reading of real team chats until Rik has seen the findings and said go. |
| 27 | Open in Trello button on Who to contact (2026-12-15) | Next to the title of the "Who to contact" block comes a button "Open in Trello", in the same style as "Open today's calendar in Quinbook". It opens the general Trello card ("Who do I call?"). The link is entered in OS on the On call tab and pushed to the cockpit, so it can change without a release. No link set means no button. |
| 28 | Mrs. Hudson: Trello boards in scope (2026-12-16) | The brain is a Trello workspace of nine boards. In scope for Mrs. Hudson: The Vault, The Architect, The Alchemist, General Information, Beurs Operations. Out of scope: MT private, Stock, Alchemist Upgrades 25'. Maintenance is still open: it may already be the room-updates flow. Details in `docs/streams/hudson.md` on `stream/hudson`. Still discovery only. |
| 29 | Mrs. Hudson step 1 without AI (2026-12-16) | Rik chose to start with a Mrs. Hudson panel that has room updates and a search over the Trello cards, with no AI. The chat ("Ask") is step two on the same data. Step 1 is built on a preview with demo data first and stays hidden in production until Rik has decided on the open points (how long updates are kept, review before or after showing, guest names, how captains post, use of the Trello content). |
| 30 | Room updates: rules (2026-12-16) | A room update is staff information about a room, a third kind next to notice (48 hours) and fault (14 days). Kept 8 weeks, then it drops automatically. Shown at once; Marcello or Rik can delete afterwards. No guest names, not even first names, and the existing fixed rules apply (no phone number, e-mail or link, listed posters, captains for their own rooms). Captains post with `/update <room> <text>` in the existing "Host Cockpit Update" group; an OS list comes later. This last point may change if the Trello Maintenance board turns out to be the updates flow already. |
| 31 | Mrs. Hudson step 1 approved (2026-12-16) | Rik approved the step 1 preview ("Preview is goed"). stream/hudson (117a180) is merged into stream/mvp and is in production. The panel stays hidden (`HUDSON_ENABLED` not set); only `/update` capture is on (`HUDSON_CAPTURE=1`, Production only) for a real try-out in the "Host Cockpit Update" group. Switching the panel on for hosts is a separate decision. |
| 32 | Cockpit polish (2026-12-16) | Asked by Rik: staged, friendly loading texts ("Looking up your ...", "taking a little longer", "almost there"); day and date left of the clock; a click on a voicemail snippet in the hotline card shows the full transcript at once in the person modal; the notices bar animates the change to the next notice (calm sweep or typewriter, Rik picks on a preview). The Mrs. Hudson drawer lies over everything, including the notices bar, and does not shrink the page. |
| 33 | Handover note between hosts (2026-12-16) | Asked by Rik: the Tomorrow label shows tomorrow's host with an envelope to leave a note; the next host finds an envelope over the screen, opens it and reads the note in a modal; after that it is a notice for that room only. Built behind `HANDOVER_ENABLED` (default off). Rules confirmed by Rik (2026-12-16, "Akkoord standaardregels overdrachtsnotitie"): staff information only (no guest names, phone, e-mail or link), max 300 characters, one note per room and writing again replaces it, sender is the first name of the host on shift per roster, shown the next day (envelope, then a notice for that room only), read state kept on the server, deleted 48 hours after writing. Writing is desktop only. Switched on in production with `HANDOVER_ENABLED=1`. |
| 34 | Mrs. Hudson parked (2026-12-16) | Rik, in the Hudson stream session: "We do not want to deploy this because the content is not yet there. This is a project in its own right". No further Mrs. Hudson deploys: the drawer build (stream/hudson c04ec40) is not promoted and PR #10 is not merged (retitled "Parked, do not merge or deploy"). This supersedes the next steps after decisions 29, 30 and 31. Already in production and not yet ruled on by Rik: the step 1 code (117a180) with the panel hidden, and `HUDSON_CAPTURE=1` (the `/update` capture in the Telegram group, kept 8 weeks); On capture Rik first answered "Opslaan aan laten" (orchestrator session) and a few minutes later "Switch capture off" (Hudson session, 19:04Z); the later word holds: `HUDSON_CAPTURE` is set to `0` in production, so `/update` posts are no longer stored. Rik confirmed this to the orchestrator afterwards ("Uit laten"). Updates stored before that (if any) expire by themselves after 8 weeks. The hidden step 1 code stays as it is. Mrs. Hudson restarts as its own project when the content exists. |
| 35 | Intro video (2026-12-16) | Asked by Rik: an introduction video of the host cockpit for the hosts, as its own stream, made like the sales shop instruction video (outline approved by Rik first, screen recording with made-up data, first cut without voice, voice-over only after his OK because it spends credits). Message: the cockpit is one communication hub that brings the sources together; benefits per room, above all the Vault start message (time saver and quality raiser); the handover note and the yellow notices bar are there now; more is coming; hosts are invited to use the feedback button for what they run into (repetitive work, error-prone steps, fun in the work). Stream session session_01TywKbTsvQVetn1Q1pb3CQb, branch stream/video, files in docs/video/. No real customer or staff contact data in any frame; Mrs. Hudson is not shown. Done 2026-12-18: Rik approved cut 7 with English voice-over and subtitles (3 min 45 s; his words in the video session: "Video is klaar"). 1,547 ElevenLabs credits, with his OK. Sources and the re-record script are in docs/video on stream/video (draft PR #11, not merged); the MP4 is not in git. It shows the cockpit as of 6b53e0e, so before the "Close note" / "Close and delete note" buttons. Open: where the video is published for the hosts. |
| 36 | Fonts: Playfair Display + Lato, self-hosted (2026-12-16) | The Adobe Fonts kit (use.typekit.net/xtx0tcx.css) that the cockpit and OS loaded returns 404; Rik: "my license is gone, kaput". Production had been showing the fallback fonts. After a comparison of three open-licensed pairs Rik chose: "ik kies dan voor Playfair vanaf nu". The cockpit uses Playfair Display (titles) and Lato (body), SIL OFL, served by the cockpit itself as woff2 (not from Google or another third party: no visitor data to a third party and no dependency on an outside server), with lining tabular figures for times and numbers. The dead Adobe link is removed. The Freight files Rik gave the video stream are not used in the cockpit (no web licence confirmed). OS uses the same dead kit; the OS orchestrator confirms the same choice for OS with Rik in its own process. |
| 37 | Handover note: warning and delete (2026-12-18) | Rik: the writer must be told that anyone who opens the computer can open the note, so nothing private goes in it. First asked for a button to close a mistakenly opened note again for the next person; withdrawn a minute later when he saw the read note stays in the yellow bar ("that's perfect"). Instead the open note gets two buttons: "Close note" (stays in the yellow bar for the rest of the day) and "Close and delete note" (gone from the bar and the envelope, for everyone). Delete removes only the incoming note of that room, never the one written today for tomorrow. Orchestrator addition, to be confirmed by Rik: delete is a two-step on the same button. Rules unchanged: staff text only, 48 hours, one note per room. Live in production as 83376f9 (2026-12-18). Same day Rik added the general rule that the cockpit is a public screen (see CLAUDE.md); the writer warning is worded accordingly. |
| 10 | Fault notices (2026-12-08) | A fault notice stays until cleared, capped at 14 days (no customer data in it). Other notices drop after 48 hours. | Rik |
| 9 | Scope after the spike (2026-12-08) | Build the notices bar (13) and missed calls (14) with the MVP. Google review highlights (10) parked for now; resuming needs the Basic API Access request plus 2-4 weeks. The review jar (11) stays on hold. | Rik |

Still open: language of the page (Dutch, English or both); whether the greeting carries the room captain's name (raise with the captains first; personal messages stay in Telegram).

## Access and privacy

The page shows customer names, phone numbers and booking counts, so it must never sit on an open URL. Other companies must not see how many bookings Sherlocked has.

- IP whitelist: the Beurs has two fixed IPs, admins can still log in from anywhere. Risk: Beurs van Berlage is a multi-tenant building, other tenants may share the addresses. Confirm before relying on it.
- Shared password: one leak exposes everything; use only as a second layer.
- Login per host: hosts have no Sherlocked email; a PIN or badge fits better than a magic link. Belongs to the separate host identity work.
- Minimal data: first name and phone for today's bookings only, no revenue, no counts across days.
- Nothing stored: bookings are read live, no copy. Exception: notices bar and missed calls, held briefly (about 48 hours); voicemail transcripts hold personal data, so never longer.
- Screen placement: check that phone numbers are not readable from the customer side of the host desk.
- Connection monitor: tie the fixed IP to a hostname and ping it every minute so a dropped connection raises an alert instead of a blank page. Office routers often ignore pings, so another probe may be needed.
- Handover: if the whitelist fails while Marcello and Rik are both away, nobody will know why the page is blocked. Add a short README and in-page help on how access works and who to call.

## Dependencies and risks

- Quinbook 27 switch (January): a cockpit built on the 26 API can break; order numbers may change. Ask Quinbook now for the 27 docs and a sandbox.
- Quinbook updated during the recording: a "shift timer failed to synchronize" error appeared. Unknown whether that was 27 or a smaller release. The API can change without warning, so rerun the booking query after each update.
- Today's bookings query: the orders list has no play-date filter. The spike must prove a reliable per-room per-day query (sort by service time, or use slots). Webhooks are not enabled, so poll about every 5 minutes, like the groups board.
- L1nda API: activated at EUR 25 per month; key "hostdeskcockpit" being created by Marcello. Unknown whether it exposes hosts, shifts and shift requests. Without it, hosting comes from a calendar feed (unconfirmed) and shift requests move to phase 2.
- OS hosting: OS stopped working once on a free-tier Postgres. Upgrade before it becomes the first page on the floor, and degrade gracefully: last known data with a timestamp and links to Quinbook.
- Internal note format: the SMS automation and the groups tooling use the same free-text note. The cockpit only reads it, but must show the raw note when it cannot parse it.
- Scope creep: Victor wants fun and useful, Marcello wants the most needed first. Hold to the MVP.
- Calendar: December includes Christmas; Victor's go-ahead date is tight if the spike starts late.
- Voice system: the earlier assumption that the phone system only emails on voicemail is out of date. Voys can POST call notifications (see spike test 4). Needs a Freedom admin to set up.
- Notices pipeline: a new Telegram bot feeds a Make scenario that decides one room or all; OS shows it in the bar. Captains must agree to post there. Marcello also suggested a separate Telegram chat for pushes to the page.

## Route and plan

1. Spike (1-2 days): prove the per-room per-day booking query on Quinbook 26, test the L1nda API, confirm the Beurs IPs, test Voys call notifications. Gate: Rik settles the roster source and access method.
2. MVP build (6-10 days): elements 1-8, one URL per room, read-only, refresh about every 5 minutes, last-known data with timestamp. Gate: shadow week on real computers; Marcello plus one host confirm nothing is missing or wrong.
3. Rollout (2-3 days): set as start page on each room computer, upgrade OS hosting, brief hosts. Gate: Victor's go.
4. Phase 2 (8-14 days): notices bar and missed-call card first, then events agenda, then review feed with fun jar.
5. Quinbook 27 adaptation (2-4 days): once the 27 docs and sandbox are in hand, before the January switch goes live.

Estimate: December path (spike, MVP, rollout) 9-15 working days; with phase 2 and Quinbook 27, 19-33. About +/-50% until the spike has answered the L1nda and Quinbook questions. Outside the estimate: OS hosting plan cost, L1nda API at EUR 25 per month, any extra L1nda seat for the API admin.

## Parked, out of scope for December

- Host leaderboard and house competition (dropped after Marcello's objection; shared jar replaces it).
- Birthdays and general meetings (fun events only; birthdays with consent).
- Voice intercom between rooms (Telegram covers chat; revisit after December).
- Telegram inside the page and a WhatsApp button (version 2).
- Automated first message to guests: separate project. Hosts now copy the number from Quinbook, save a contact, paste a standard text in WhatsApp, and fall back to SMS. Rik wants it automated from Quinbook with replies landing on the host desk phone. Obstacle: cost (recording quotes about 13 cents per business WhatsApp message, about 4 cents for an authentication-type one, unchecked) and sending from the host desk number as sender is not allowed. A prefilled WhatsApp link per booking is a cheap middle step.
- SumUp amount prefilled from the booking: later, with the after-sales work.
- Host login for hours and sales attribution, including a badge: separate host identity project.
- Big TV screen: later, once the page proves useful.
- Video doorbell and walk-in booking: separate track.

## Backlog: calls and guidance (Rik, 2026-12-11)

Not in the MVP. Nothing is built until Rik says go.

| # | Idea | Where it lives | Status and constraints |
|---|---|---|---|
| B1 | Guest changes their own phone number (and similar small changes) instead of calling | Booking Portal / Miss Adler, not the cockpit | The cockpit stays read-only toward Quinbook. A correct number also makes later guest messages easier. |
| B2 | Incoming-call bar: the top bar flashes with "06... is calling", or "Anna is calling, Vault 19:30" when the number matches a booking of today | Cockpit, fed by Voys call notifications | Feasible: Voys notifications proven live on 2026-12-10 (ringing event). Match only against today's live bookings, store nothing. Voys does not sign its posts; accept only Voys IPs (195.35.114.0/23). |
| B3 | Voicemail inbox from the transcript e-mails | Make parses the mail, cockpit shows it | Customer data: needs Rik's decision to keep it up to 48 hours like missed calls. Unclear callers are shown as "Unknown, number, text" for customer service; they expire after 48 hours. |
| B4 | Call guidance after a host answers: 4-6 buttons (late, cancel, move, phone/number problem, other), each with a short script: what to say, what the host may do, what goes to customer service | Cockpit UI; scripts in Mrs. Hudson (Beurs SSoT) | First input: Rik's call analysis (done by Rik, to be shared). Shown when a host calls or calls back. Includes an escalation button (problem, aggressive guest, host feels unsafe) that tells the host exactly what to do; the procedures come from the Beurs SSoT (Mrs. Hudson) and do not exist yet. (Rik, 2026-12-11) |

Suggested order: Rik's call tally, then B2, then B4, then B3 (after the storage decision). B1 runs separately via the portal.

## Changes since this snapshot

- Voys call notifications (POST on created, ringing, in progress, transfer, ended; reasons completed, busy, no answer, failed, cancelled, abandoned) can replace the voicemail-email route for missed calls. Only a Freedom admin can enable them (Beheer, Integratie, Gespreksnotificaties, custom URL). Delivery and retry guarantees are unknown. Voicemail transcript may need Voys Intelligence and could cost extra.
- Marcello is creating the L1nda API key "hostdeskcockpit" and will send it via Telegram. It goes in a password manager and env vars, never in this repo.
- Not yet reflected in the doc: missed-call row, voice-system dependency and spike step above.
