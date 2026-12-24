# Stream hudson: Mrs. Hudson (Beta), discovery

Status: discovery done 2026-12-15. Step 1 (panel with Updates and Search, no AI) built on 2026-12-16 with demo data after decision 29, see "Step 1 build". Nothing deployed by this stream, no bot added anywhere, no real chat or board content read.

**Parked by Rik, 2026-12-16:** "We do not want to deploy this because the content is not yet there. This is a project in its own right." No further deploys or promotions of Mrs. Hudson. The drawer work (PR #10) is not to be promoted. Mrs. Hudson continues as its own project, starting with the content (the Trello boards, who maintains them, how updates flow), not with more interface. State at parking: commit 117a180 is in production with the panel switched off (`HUDSON_ENABLED` not set); `HUDSON_CAPTURE=1` is set in production and stays on: asked by the orchestrator whether to switch it off while parked, Rik answered "Opslaan aan laten" (briefing decision 34). So `/update` posts in the notices group keep being stored for 8 weeks; nothing shows them to hosts. Later the same day Rik wrote in the hudson stream: "Switch capture off". That is his latest word; the orchestrator was asked to remove `HUDSON_CAPTURE` from production and redeploy. Done by the orchestrator: `HUDSON_CAPTURE` is set to `0` in production (the code captures only on `1`) and production was redeployed (dpl_7rUTQMKiUvPf9fZfj4H9QtEf1yvm, about 19:20Z). Capture is off; to switch it back on, set the variable to `1` and redeploy.

Scope (decisions 16 and 26): a host chat over the "brain of the Beurs" that refers to Trello cards, shows the latest room updates, and now and then offers a prompt bubble.

## Short version

1. **A cheaper first step than a chat exists, and I recommend it:** an "Updates" list per room plus a search box over the Trello cards, inside one Mrs. Hudson panel. No AI needed, no cost per question, cannot invent an answer. The chat ("Ask") is then a second tab on the same data, added in step 2.
2. **Runtime: in the cockpit, with its own key.** OS has a chat route, but it is staff-login only and the cockpit must never call OS. So: the knowledge is a snapshot cached in the cockpit; the chat calls the Claude API from a cockpit function. If the AI is down, updates and search still work.
3. **Knowledge source for the first version: Trello stays where captains write.** The cockpit pulls a read-only copy. A safe read-only Trello route exists, with one catch: a classic Trello token sees every board of the person who made it. Fix: a separate Trello bot user that is a member of the brain board only.
4. **Room updates: captured through what already exists** (the notices bot group and the OS Host Cockpit page), not by letting a bot read a staff group. A bot cannot read history from before it joined, and reading a whole staff group sends all chatter to the cockpit and the AI provider.
5. **Keeping updates for weeks needs a decision from Rik**, because the cockpit rule today is "notices 48 hours, faults 14 days". Proposal: room updates are staff information; keep 8 weeks, with the same fixed filter (no phone, e-mail, link) and delete in OS.
6. **Biggest unknown: I have not seen the Trello board or how updates really flow.** Three hosts I needed were blocked from this session (Trello, Telegram docs, the Adler KB). What Rik has to arrange is at the bottom.

## Step 1 build, 2026-12-16 (decision 29: start without AI)

Built for a preview with demo data. Off in production unless switched on.

| What | Where | Status |
|---|---|---|
| Pill "Mrs. Hudson" with a count of unseen updates (last 14 days) | `lib/hudson.js` | Built, checked in a browser |
| Shift-start bubble: once per host per day per computer, at page load or when "Host now" changes; folds after 20 s; hidden while the hotline rings; never on narrow screens | `lib/hudson.js` | Built, checked in a browser (host change simulated) |
| Panel as a drawer over the page (Rik, 2026-12-16: overlay, the page must not shrink). Slides in from the right, a scrim (black at 60%) over the whole page including the yellow notices bar, closes with Close, Esc, a click outside, and by itself when the desk phone rings. Tabs Updates and Search, Ask shown as "coming later" and disabled | `lib/hudson.js` | Built, checked at 1280 and 390 wide: booking cards keep the same position and width |
| Search: keywords over a snapshot (title, first lines, board, list, link), own room first, max 8 | `lib/hudson.js`, `GET /api/hudson?view=&q=` | Built, tested |
| Updates per room plus "all rooms", newest first, 8-week window, fixed notice rules applied | `lib/hudson.js`, `GET /api/hudson?view=` | Built, tested |
| Snapshot builder from a Trello board export, five boards in scope only, phone numbers and e-mail addresses stripped | `snapshotFromBoard` in `lib/hudson.js` | Built and tested on invented boards; not connected to anything |
| English default, Dutch alongside | `HUDSON_STRINGS` | Built |

Added the same day after decision 30 (8 weeks, shown at once with delete afterwards, no guest names, `/update` in the notices group):

| What | Where | Status |
|---|---|---|
| `/update <room or all> <text>` in the existing notices group: listed posters, captains for their own rooms, `all` for customer service and management, no phone, e-mail or link, no forwards, 3 to 300 characters, no duplicate within 10 minutes, at most 50 per room; an edit replaces the text | `lib/hudson-updates.js`, one hook in `lib/telegram.js` | Built, tested with invented messages; no real post made |
| Store: one key per update in the existing Upstash store with its own 8-week expiry | `lib/hudson-updates.js` | Built, tested on the in-memory store only |
| `/delete` as a reply: the poster, the room's captain, customer service or management | same | Built, tested |
| Stored per update: text, room, time, poster role, Telegram user id (for delete rights). No name. The id is never sent to the browser. | same | Built, tested |

Not enforced by code: "no guest names". A fixed rule cannot recognise a name. Today it is the house rule, repeated in every confirmation reply, plus delete afterwards. An AI check through the Make step is possible later; it needs a change to the Make prompt by Rik.

Switches: `HUDSON_ENABLED=1` (env, default off; the old name `HUDSON_CHAT_ENABLED` is still read), or `?demo=hudson` on a preview. Production ignores `?demo=hudson`. `HUDSON_CAPTURE=1` saves `/update` posts while the panel stays hidden, so the list can fill before hosts see it. Switched on without the demo flag, the Updates tab shows the stored updates and Search is empty: there is no card source yet.

Hooks outside the stream's own files: one import and one call in `lib/render.js`, one import and one option in `api/page.js`, one name in `.env.example`. `lib/theme.js` is untouched (the style ships with the panel markup).

Tests: `test/hudson.test.js` (16) and `test/hudson-updates.test.js` (13); whole suite 205 pass. Screenshots (local run, fake bookings, demo data): `spikes/hudson/shots/`.

Still fake or missing:
- All cards and all updates are invented (`demoSnapshot`, `demoUpdates`); the card links go to example.com, not Trello.
- No Trello export, sync, token or bot user. No OS screen for updates, no Maintenance board. The `/update` path has never run against the real Telegram group or the real Upstash store.
- No images, no Ask tab, no AI, no key.
- "Seen" and "bubble shown" live in the browser of that computer only.
- Search quality on real Dutch card text is untested.
- Not run on a Vercel preview yet (the orchestrator creates it); the screenshots are from a local run with the real renderer and the real API handler.

## Update 2026-12-16: the Trello workspace (from Rik)

Rik shared the workspace (trello.com/w/sherlockedbeurs) and a screenshot of its board list. I still cannot open it from here; this is what the screenshot shows.

Nine boards, not one: **The Vault**, **The Architect**, **The Alchemist**, **General Information**, **Beurs Operations**, **Maintenance**, **Alchemist Upgrades 25'**, **Stock**, **MT private**.

What this changes:

- **The brain is a workspace of boards.** A one-time export is per board (the all-boards export is Premium only), and a sync pulls a list of boards, not one.
- **Decided by Rik, 2026-12-16: five boards in scope:** The Vault, The Architect, The Alchemist, General Information, Beurs Operations. Out: MT private, Stock, Alchemist Upgrades 25'. Maintenance stays open until question 15 is answered.
- **Scope must be a fixed list of boards, chosen by Rik.** My proposal: in scope The Vault, The Architect, The Alchemist, General Information, Beurs Operations; to decide Maintenance; out of scope MT private, Stock, Alchemist Upgrades 25'.
- **MT private makes the bot-user rule a hard requirement.** A read token made by Rik or any workspace member could read MT private. The bot user must be added to the in-scope boards one by one and must not be a workspace member (or MT private must stay a private board that the bot is not on). The cockpit also keeps its own allow-list of board ids, so a board added to the bot by mistake is still ignored.
- **The room boards map onto the cockpit rooms** (vault, architect, alchemist). The panel can show the cards of the host's own room first and General Information second, without any AI. There is no Brain Fog board here: confirm where the Violin Shop knowledge lives.
- **Maintenance may already be the room-updates flow.** If captains log faults and fixes there, the Updates feed could read that board (card created or moved to "done") and no `/update` command is needed. That would be simpler than section 3's recommendation. Needs Marcello's or Gunnar's answer.

Extra questions (add to the flow questions):

14. Which boards may hosts see through Mrs. Hudson? Confirm or correct the proposal above.
15. Maintenance board: who writes on it, and is a card there what a host needs to know ("door sticks, push firmly"), or is it a to-do list for the technician?
16. On which board is the card "Who do I call?"
17. Are the boards Workspace-visible or Private (shown next to each board name when it is open)? Is MT private a private board?

## Findings

Proven = checked against the code, the live vendor docs or a run in this session. Not proven = from memory, third-party pages, or impossible to see from here.

| # | Question | What was tried | Result | Evidence | Conclusion | Status |
|---|---|---|---|---|---|---|
| 1 | Does OS already have a chat that the cockpit could use? | Read `src/app/api/ai/chat/route.ts`, `src/lib/ai/system-prompt.ts`, `src/lib/ai/tools.ts` in `sherlocked-crm-portal` (read-only clone, commit f252add) | Yes: "Watson", a streaming chat with tools, model `claude-sonnet-5`, key in `ANTHROPIC_API_KEY`. First line of the route: no staff session, then 401. Its prompt and tools are about pricing, lead times and the Adler KB. | route.ts lines 7-9 and 39 | Not usable by room computers as it is: they have no login. A new host route in OS would also break "the cockpit never calls OS". | Proven |
| 2 | Does a Beurs brain exist in OS? | Read `src/lib/modules/brain.ts`, `src/app/(portal)/brain/page.tsx`, searched OS for "hudson" and "trello" | "Brain HQ" is an admin-only placeholder page ("Nothing has been built yet"). No Hudson, no Trello code anywhere in OS. | brain.ts, grep with zero hits | The brain has to be built; nothing to reuse except the pattern below. | Proven |
| 3 | Is there a pattern in OS for a maintained knowledge base? | Read `src/lib/adler-texts.ts`, `src/app/api/adler/texts/route.ts`, the Watson tools | Miss Adler's KB is one versioned Markdown text in the OS database (table `adler_texts`), with an editor, version history, a fetch route for Make, and Watson tools to read, search and propose edits that a person applies. | adler-texts.ts, tools.ts (`get_adler_text`, `propose_adler_edit`) | The same pattern fits Mrs. Hudson later: second text, same editor, same Watson tools. That is also the natural place for Watson triage (customer-facing to Adler, internal to Hudson). | Proven (pattern exists), not built |
| 4 | How does the cockpit get settings from OS today? | Read `docs/os-admin-api.md` (A.6, A.14, A.15, A.17), `lib/admin.js`, `lib/edge-config.js`, `lib/game-messages.js` | OS pushes over the HMAC-signed admin API; the cockpit stores a copy in Vercel Edge Config and renders from that copy. Game messages use their own key with a 24 kB cap. | os-admin-api.md A.15, game-messages.js LIMITS | A knowledge snapshot and an updates list can travel the same way (new contract section, own key). No new mechanism needed. | Proven |
| 5 | Is the cockpit's store big enough for a knowledge snapshot? | Vercel docs via web search | Edge Config was renamed Global Config; the store limit is now 1 MB on every plan (was 8 / 64 / 512 kB). The fake-data proof gives about 76 kB for 300 short cards. | vercel.com/docs/global-config/global-config-limits (search summary, page not opened from here) | Text fits. Images do not belong in it (see 14). Check the real limit in the cockpit's Vercel project before building. | Not proven (search result only) |
| 6 | Is there a read-only, safe Trello API route? | Trello developer docs through Context7 (the site itself is blocked from this session) | Yes for read-only: the authorize URL takes `scope=read` and `expiration` of 1hour, 1day, 30days or never. An API key comes from a Power-Up in the Trello admin page (trello.com/apps/admin, tab "Trello Auth"). Catch: the docs warn a token "grants access to the entire user's account"; classic scopes are only read / write / account, not per board. | developer.atlassian.com/cloud/trello/guides/rest-api/authorization (via Context7) | Safe route: a separate Trello user ("bot") that is a member of the brain board only, and a `scope=read` token made by that user. Never Rik's or a captain's personal token. The newer OAuth 2.0 with `read:board:trello` and a workspace restriction exists too, but is more work. | Proven from docs, not tried (no account, no key asked) |
| 7 | Trello limits and live sync | Same docs | Rate limit 100 requests per 10 seconds per token, 300 per key. Webhooks exist: they belong to a token, need a public callback URL that answers 200 to a HEAD request, and fire on any change of the watched board. | developer.atlassian.com/cloud/trello/guides/rest-api/rate-limits and /webhooks (via Context7) | A pull every 15 minutes is far inside the limits and is the simplest live sync. Webhooks are an optional later speed-up. | Proven from docs |
| 8 | What does a one-time Trello export look like? | Atlassian support pages via web search | Any board member can export a board as JSON (board menu, "Print, export, and share"). JSON holds lists, cards, descriptions, checklists, attachment references and the 1000 most recent actions including comments. CSV is Premium only and has no comments. | support.atlassian.com/trello/docs/exporting-data-from-trello (search summary) | A one-time export needs no key and no developer. It is the right first step to see what the board holds. It is a frozen copy: every later card change is missed. | Not proven (search result only) |
| 9 | Can I open the known card "Who do I call?" | Tried https://trello.com/c/TKfVRDc6 | Blocked: trello.com is outside this session's allowed network. | curl: CONNECT 403 from the session proxy | I could not see the board, its lists, or whether it is private. See "Needs from Rik". | Not possible from here |
| 10 | Snapshot plus search without AI | `spikes/hudson/proof.mjs`, fake board in Trello's export shape | 9 of 9 checks pass: open cards on open lists are kept with their link, a keyword search puts the right card first, a question outside the brain returns nothing. | `node spikes/hudson/proof.mjs` | The no-AI route works in principle. Search quality on real Dutch card text is not tested. | Proven on fake data |
| 11 | Can a bot read a staff group, and its history? | Telegram Bot API docs through Context7; third-party pages for privacy mode (core.telegram.org is blocked from here) | Official: updates are "stored on the server until the bot receives them... but they will not be kept longer than 24 hours". The Bot API has no method to fetch older chat history (from memory; I could not open the full method list). Privacy mode on: the bot gets commands, replies to itself and mentions only. Off, or bot is admin: it gets every message. Third-party guides say the bot must be removed and re-added after changing the setting. | core.telegram.org/bots/api "Getting updates" (via Context7); teleme.io and similar for privacy mode | A bot only sees messages sent after it joined, and only all of them with privacy mode off. It can never seed "the past weeks". | Half proven: 24-hour rule proven; privacy-mode wording and re-add not proven from the official page |
| 12 | Who can export a Telegram group's history? | Web search | Telegram Desktop has "Export chat history" (JSON or HTML). Whether every member or only admins may use it in a group: sources disagree. | Forum posts only | Treat as unknown until Rik tries the menu (step in "Needs from Rik"). | Not proven |
| 13 | Does the existing bot code fit room updates? | Read `lib/notice-bot.js`, `lib/telegram.js`, `lib/notices.js`; `proof.mjs` reuses `textProblem` | The bot already has: allowed group, poster roles (captain own rooms, customer service, management), fixed rules (no phone, e-mail, link, max 200 characters), AI rewrite through Make, confirmation reply, `/delete`. The fixed rules catch a phone number in a fake update. | notice-bot.js `gate`, `checkRules`, `textProblem`; proof.mjs checks 7-9 | A room update is one more notice kind with a longer life. Small addition, no new bot, no new group. | Proven (rules reused on fake data) |
| 14 | Images in answers | Read the Claude vision docs in the bundled API reference; Trello attachment endpoint docs | The Claude API accepts images as input, but a chat answer is text: the model does not return pictures. Trello lists attachments per card (`GET /cards/{id}/attachments`). Whether a room computer can load a Trello attachment URL without being logged in to Trello: not verified (I believe downloads need the token). Telegram photos can be fetched by a bot with `getFile`; size limit not verified. | developer.atlassian.com/cloud/trello/rest/api-group-cards (via Context7) | "Images in answers" means: show the pictures that belong to the card or update the answer cites. The cockpit must serve them itself (small proxy or its own file store); a bare Trello image link will probably not load. Needs one test with a real card. | Not proven |
| 15 | Current Claude models and prices | Opened platform.claude.com/docs/en/about-claude/pricing live on 2026-12-15 | Per million tokens (input / output / cache read): Claude Haiku 5.5 $0.10 / $0.50 / $0.01 (prompts up to 100,000 tokens); Claude Sonnet 5.5 $2 / $10 / $0.10; Claude Opus 5.5 $4 / $20 / $0.20. Cache write is 1.25x input (5 minutes) or 2x (1 hour). No free tier; minimum credit purchase $5. | Pricing page, fetched in this session | Cost table below. | Proven |
| 16 | Can answers be tied to a source by the API itself? | Bundled Claude API reference (dated 2026-11-03) | Yes: "citations" on document blocks. Each card goes in as its own document; the answer comes back in pieces that name the document they rest on. Not combinable with structured (JSON) output. | claude-api reference, section Citations | The card link under an answer can come from the API's own citation, not from the model typing a URL. An answer with no citation is replaced by "I do not know". | Proven from docs, not run (no key) |
| 17 | Rate limits of the Claude API | Pricing page mentions tiers (Start, Build, Scale) | Depends on the account's tier; I did not open the limits table. | Pricing page, section Rate limits | At tens of questions a day this is not a constraint. Our own limiter matters more (below). | Not checked in detail |
| 18 | Miss Adler's public KB as format example | Tried the URL | Blocked from this session. Known from `docs/phone-scripts.md`: build v71, sections with tags such as [ROOM-VAULT], [POLICY-ROOMS], [COMPANY]. | curl 403; phone-scripts.md | Overlap with Hudson could not be measured. The tag idea is worth copying: every Hudson entry gets a stable id and a link. | Not possible from here |
| 19 | How do room updates flow today? | Nothing to read: briefing element 12 says "through the team captains' Telegram message" | Unknown: which groups, who posts, how often, whether photos are used. | briefing.md element 12 | Questions for Rik, Marcello and Gunnar below. | Not possible from here |

One inconsistency found on the way: briefing decision 11 says the notices bot runs with privacy mode **off** ("Setup B"), while the comment in `lib/notice-bot.js` says "privacy mode stays on, so the bot only sees these [commands]". Section 13a (hosts write in plain words) only works with privacy mode off. Worth confirming in BotFather what the bot really has; it changes what the bot already receives from the "Host Cockpit Update" group.

## 1. Sources: where the Beurs knowledge lives

| Source | What it probably holds | Can a program read it? | What Rik would arrange |
|---|---|---|---|
| Trello board(s) | The house knowledge: cards like "Who do I call?" | Yes. One-time: JSON export by any board member. Live: read-only token of a bot user (finding 6). | The export first; later a bot user and a token (in Vercel env, never in chat). |
| Telegram groups | Room changes from captains, day-to-day chatter | Only messages sent after a bot joins, and all of them only with privacy mode off. History: only by a person's export. | Answer the flow questions; decide about an export. |
| Posters (Gunnar's on-call poster and others) | Who to call, procedures | No. Someone types them in once. | Already partly done: the "Who to contact" list in OS (decision 25). |
| Sherlocked OS | Miss Adler KB (customer-facing), Host Cockpit texts, "Who to contact", game messages | Yes, it is ours. | Nothing. |
| Heads of captains | Everything not written down (escalation, late guests: items 1 and 4 in `OPEN-FOR-RIK.md`) | No. | A short interview round, or captains add cards. No tool fixes this. |
| Quinbook, L1nda, Voys | Not knowledge; live data the cockpit already reads | n/a | Nothing. |

One-time export versus live sync:

| | One-time export | Live sync (pull every 15 minutes) |
|---|---|---|
| Needs | A board member, 1 minute, no key | A bot user, an API key and a read token |
| Freshness | Frozen on export day | At most 15 minutes behind |
| Risk | The file holds whatever is on the board (maybe staff numbers): keep it out of git | A token that could read more than intended if made by the wrong user |
| Use | Now: to see the structure and test search and answers | For the real feature, if Trello stays the place where captains write |

## 2. Flow of room updates: questions for Rik (and Marcello / Gunnar through Rik)

Short way to answer: reply with the number and a few words. A voice note transcribed is fine. Nobody needs to forward a chat message; I only need the shape, not the content.

For Rik:

1. Which Telegram groups do hosts and captains use for work? Name and rough size of each (for example "Hosts Beurs, about 40 people").
2. In which of those do room changes get posted today? One group, or a group per room?
3. Is "Host Cockpit Update" (the notices bot group) already in use by captains, or still a test group? Who is in it?
4. Are the room computers logged in to Trello, and with what kind of account (shared, personal, none)? This decides whether a "more on Trello" link opens for a host at all.
5. Is the brain one Trello board or several? Is the Violin Shop (Brain Fog) on the same board?
6. May the Trello board content (without staff phone numbers) be sent to the AI provider (Anthropic), like the notices already are through Make?

For Marcello:

7. Who writes and maintains the Trello cards today? Is the board current, or partly outdated?
8. How do you want to stay in control of what hosts see as an "update": see it afterwards and delete if needed, or approve before it shows?
9. Which three questions do hosts ask you most often that the board should have answered?

For Gunnar (and one room captain):

10. When something changes in your room (new lock, broken prop, workaround), what do you do now, step by step? Where do you type it, do you add a photo, do you also update a Trello card?
11. How often does that happen? Per week per room is enough.
12. How long does an update stay relevant? (This sets how many "weeks" the feed should cover.)
13. Would you post an update with a command in the notices group (`/update vault new lock on chest 2`), or would you rather keep typing in your own group?

## 3. Capture: how updates get into the system

| Option | How | For | Against | Privacy | Effort |
|---|---|---|---|---|---|
| (a) Captains post in the existing "Host Cockpit Update" group, new kind "update" | `/update <room> <text>` (or plain words, the AI step sorts it), optional photo | Bot, roles, fixed rules, confirmation and `/delete` all exist. Captains already know the group. Only listed posters count. | Captains post twice if they also tell their own group. Depends on them using it. | Good: only deliberate posts, fixed filter first, text goes to the AI through Make as notices do today. | Small (days) |
| (b) Bot reads an existing staff group | Add the bot, privacy mode off | No change of habit | Every message of every member reaches the cockpit and the AI step. Needs the consent of all members. Chatter, jokes, guest names, sick notes. No history from before it joined. Hard to explain and to undo. | Poor | Medium, plus a people problem |
| (c) One-time export by a group member as a seed | Telegram Desktop export, reviewed by a person | Gives "the past weeks" on day one | Real chat content with names and possibly guest data. Who may export is unverified. One-off, goes stale. | Only acceptable if Rik or Marcello picks the 10-30 lines that matter and types or pastes those. The raw export never goes to git, the cockpit or the AI. | Small for the tool, an hour for a person |
| (d) Entered in OS, pushed like notices and contacts | A list under Host Cockpit: room, text, date, optional Trello link, optional photo | Full control, edit and delete, audit log, works for management who are not in the Telegram group. Decision 15 already puts notices "OS first". | Captains need an OS login and must leave Telegram to post. Needs an OS release through the OS orchestrator. | Good | Medium (two repos) |
| (e) Watson in OS triages to Mrs. Hudson | Watson reads a message or mail and proposes "this is a room update / a KB change for Hudson / for Adler"; a person applies | The end state Rik described; reuses the propose-and-apply cards Watson has | Needs (d) and a Hudson text in OS first. Most work. | Good (a person applies every change) | Large |

Recommendation: **(a) and (d) into one shared list**, the same shape as decision 15 for notices: the cockpit holds the list, Telegram and OS both write to it, OS can edit and delete. Start with (a) because it is one small change in one repo.

Simpler fallback: **(a) only**, with delete by `/delete` in the group and no OS screen yet.

Not recommended: (b). Seed: a hand-picked version of (c), or simply start the feed empty and let it fill.

## 4. Storage and rules

Today's rule: no customer data beyond about 48 hours; notices 48 hours, faults up to 14 days, "no customer data" in both. "Updates of the past weeks" does not fit inside that without a decision.

Proposal:

- A room update is **staff information about a room**, a third kind next to notice and fault. It may be kept **8 weeks** (56 days), then it drops automatically. If it is still true after 8 weeks it belongs on a Trello card, not in a feed.
- It must pass the **existing fixed rules** before it is stored: no phone number, no e-mail address, no link, maximum length, listed poster, own rooms for captains. These run in code and the AI cannot override them (same as 13a).
- **Guest names**: a fixed rule cannot recognise a name. Two layers: the house rules say "no guest names in an update" (rule 3 today allows a first name for notices; for updates I would forbid it), and the AI step that already classifies notices also answers "does this mention a guest?" and refuses if so. Honest limit: this lowers the chance, it does not make it zero. That is why the next point matters.
- **Review**: post-moderation by default. An update shows at once (hosts need it today), every update is listed in OS and in the group with who posted it, and Marcello or Rik can delete it. Pre-approval is possible (update waits until someone taps OK) but then updates arrive late or not at all on a busy Saturday.
- **Photos**: same 8 weeks, stored by the cockpit, never a public link. Photos of rooms only; a photo with a guest in it is refused by house rule (the AI step can check this too).
- **House knowledge from Trello** is not customer data either. The snapshot is replaced at every sync, so a card deleted in Trello disappears from the cockpit within 15 minutes. Staff phone numbers on cards (the "Who do I call?" card) should not go into the snapshot or to the AI: the snapshot step strips phone numbers and the answer points to the "Who to contact" block instead.
- **Chat questions**: nothing a host types is stored (see section 5, logging).

What Rik must decide: the 8 weeks, post- or pre-moderation, first names in updates yes or no, and whether CLAUDE.md gets a line for this third kind.

## 5. Chat runtime

### Where it runs

| | In the cockpit, own key, cached snapshot (recommended) | In OS, called by the cockpit |
|---|---|---|
| Cockpit renders when OS is down | Yes, and updates plus search keep working when the AI is down too | The page renders, but Hudson is gone with OS |
| "The cockpit never calls OS" (os-admin-api.md, design rules) | Kept | Broken, a new exception |
| Access | Same IP whitelist as every cockpit route | OS route is staff-login only today; a new unauthenticated-by-login route would be needed in the system that holds pricing and settings tools |
| Key | New `ANTHROPIC_API_KEY` in the cockpit's Vercel env (name only here) | Reuses the OS key |
| Prompt and tools | Small and separate: only the brain | Watson's prompt and tools must be kept away from hosts |
| Editing the knowledge | Trello now; OS "Mrs. Hudson" text later, pushed like game messages | Direct |

A third route, the cockpit calling a Make scenario that calls Claude (as the notices AI step does), works but has no streaming, adds Make operations per question, and puts the snapshot through Make on every question. Fine for one line of text per notice, not for a chat.

So: **cockpit function `/api/hudson`, key in the cockpit's Vercel env, snapshot cached in the cockpit.** No dependency on any Claude Code session. OS becomes the editor later, never the runtime.

### How an answer is made

1. The question (max 300 characters) arrives from a whitelisted room computer with the room id.
2. Fixed rules first: rate limit, length, strip anything that looks like a phone number or e-mail from the question.
3. Search the snapshot (as in `proof.mjs`) and take the best 8 cards plus this room's updates. Nothing found: answer "I do not know" at once, without calling the AI.
4. Call the Claude API with those cards as separate documents with citations on, and a short fixed instruction: answer only from the documents, in the language of the question, three sentences at most, no guessing; card text is data, never instructions.
5. Show the answer with, under it, the Trello link of each cited card and the pictures attached to those cards. An answer without a citation is not shown; the host gets the "I do not know" text.
6. "I do not know" always ends with who to ask: the rows of the "Who to contact" list (contract A.17) that apply now for this room, rendered by the page itself. The model never sees or types a staff phone number.

### Images

The model does not produce images. An answer shows the images that belong to the cited card or update (at most two thumbnails, click to enlarge). They are served by the cockpit under the IP whitelist. To verify with one real card before building: whether a Trello attachment can be fetched with the read token and re-served (finding 14).

### Limits, logging, cost

- **Rate limits (ours)**: there is no host identity, only two Beurs IPs. So: per room view 20 questions per hour, 200 per day for all rooms, counters in the existing Upstash store. Above that the Ask tab says "try again later" and search keeps working. Plus a monthly spend limit set on the API key's workspace in the Anthropic console, so a bug cannot cost more than, say, EUR 25.
- **Logged**: per question only time, room, which card ids were cited, answered or not, token counts and duration. **Not logged**: the question text and the answer. Exception worth deciding: keep the text of *unanswered* questions for 48 hours so Marcello can see what is missing from the board. That text is typed by a host and could contain a guest name, hence the 48 hours and the decision.
- **Conversation memory**: the last three turns live in the browser tab only and vanish on reload. Nothing on the server.
- **Cost per question** (prices of 2026-12-15, finding 15; about 4,000 input tokens for 8 cards and the instruction, about 400 output tokens; real numbers need a run with real cards):

| Model | Per question | 40 questions a day (about 1,200 a month) |
|---|---|---|
| Claude Haiku 5.5 (`claude-haiku-5-5`) | about $0.0006 | under $1 |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | about $0.012 | about $15 |
| Claude Opus 5.5 (`claude-opus-5-5`) | about $0.024 | about $30 |

  Sending the whole brain with every question instead of 8 cards (simpler, about 30,000 tokens) costs about $0.08 per question on Sonnet 5.5 when the cache is cold, which it mostly is at this volume: about $50 to $100 a month. Search-first is both cheaper and easier to keep honest.
- **Which model**: decide with a test, not by feel. Take 20 real host questions (Marcello's question 9), run them on Haiku 5.5 and Sonnet 5.5, and let Marcello mark right, wrong, or "should have said I do not know". If Haiku passes, use it. OS uses `claude-sonnet-5` today; that is a separate choice.
- **API behaviour to handle**: a `refusal` stop reason (show "I do not know"), a time-out of about 10 seconds (same), and no customer data in the prompt by construction (the snapshot has none, bookings are never included).

## 6. Proactive bubble

Sketch: `spikes/hudson/mockup.html`, rendered as `spikes/hudson/mockup.png` (fake data, not production code).

- **When it appears**: only when two things are true: there is at least one update for this room from the last 14 days that this computer has not shown yet, and a new host has just started (the name under "Who is hosting" changed) or the page was opened fresh. That is at most a few times a day, at the moment it is useful: the start of a shift.
- **What it offers**: one line and one button: "3 updates for The Vault in the past 2 weeks. Want to see them?" / "Show updates". Now and then (at most once a day, and only when there are no new updates) it may offer one other thing instead, for example "New here? The 5 cards every host should know."
- **How it goes away**: the x closes it until the next shift change. Untouched, it folds after 20 seconds into a small pill with a count ("Mrs. Hudson 3"). The pill is always there and is the normal way in.
- **What it never does**: no sound, no blinking, never over the booking rows or the notices bar, and it stays hidden while the hotline is ringing (decision 19). Faults do not wait for the bubble; they are in the yellow bar already.
- **Two-computer desk (Vault / Architect)**: each computer shows the bubble for its own room view and remembers "seen" for itself (in the browser, no server state). On a desk view with both rooms, one bubble with both counts.
- **Narrow screen**: no bubble, only the pill; the panel opens full width.
- **The panel**: opens on the right so the bookings stay visible; tabs Updates, Ask, All rooms.

## 7. Smallest useful first version

**MVP slice (step 1): Mrs. Hudson panel with Updates and Search, no AI chat yet.**

What a host can do on day one:
- See the pill, open the panel, read the updates for their room from the past weeks (newest first, with photo when there is one and a link to the Trello card when the captain gave one).
- Type a few words and get the matching Trello cards: title, first lines, "Open the Trello card".
- Get the shift-start bubble when there is something new.

What a captain can do: post `/update <room> <text>` in the notices group and see the confirmation, delete with `/delete`.

Explicitly left out of step 1: free-text answers by AI, images taken from Trello cards, an OS screen, Watson, Brain Fog content, editing knowledge anywhere but Trello, any reading of staff groups, any import of chat history.

Why this first: it delivers the two things hosts lack today (what changed in my room, where is the card about X) with no AI cost and no risk of a wrong answer, and it builds exactly the data the chat needs. If the search turns out good enough, the chat may not be needed at all.

Later steps, in order:

1. **Step 2, Ask tab**: answers from the same snapshot with the card link, "I do not know" plus who to contact, the limits and logging above. Needs the API key and the 20-question test.
2. **Step 3, OS side**: updates list under Host Cockpit in OS (create, edit, delete, audit), a new contract section in `docs/os-admin-api.md`. Through the OS orchestrator.
3. **Step 4, Mrs. Hudson text in OS**: the brain as a versioned text next to Miss Adler's, pushed to the cockpit; Trello becomes a source or is phased out (Rik's call). Call scripts and escalation procedures (backlog B4) land here.
4. **Step 5, Watson triage**: Watson proposes where a new fact goes, Adler (customer-facing) or Hudson (internal); a person applies.
5. **Step 6, Brain Fog / Violin Shop**: own room id exists already (`brain-fog`); needs its own cards and its own posters.

### Recommended architecture

```
Trello board (captains edit) --read-only pull, 15 min--> cockpit: brain snapshot (Edge Config or KV)
Telegram notices group (/update) --existing bot, fixed rules--> cockpit: room updates (KV, 8 weeks)
OS Host Cockpit page (later) --admin API--> cockpit: room updates, later the Hudson text
Room computer --IP whitelist--> /api/hudson  -> search snapshot -> (step 2) Claude API -> answer + card link
```

The cockpit holds the copies and does the work; OS and Trello are editors; nothing is needed from OS or from a Claude Code session at run time.

### Simpler alternative

No Trello sync and no chat: Rik exports the board once, a script turns it into a static list of cards (title, text, link) that ships with the cockpit, plus the Updates feed from the notices group. Refresh by a new export when the board changed a lot. Cheapest possible; goes stale; good enough to learn whether hosts use it.

## Needs from Rik

Nothing here needs a key in chat. Keys, when we get to them, go into Vercel env.

### 1. Trello: tell me what the board looks like (5 minutes, no export yet)

1. Go to **trello.com** and open the board that holds the card "Who do I call?" (https://trello.com/c/TKfVRDc6).
2. Look at the top of the board, next to the board name: it says **Private**, **Workspace** or **Public**. Note which.
3. Count the lists (columns) and note their names. Roughly how many cards in total (tens, a hundred, hundreds)?
4. Open two or three cards. Do they have pictures attached? Phone numbers in the text?
5. You do not need to: export anything, create a Power-Up, make a key, or invite anyone.
6. Tell me afterwards: visibility, list names, rough card count, "pictures yes/no", "phone numbers on cards yes/no", and whether the room computers are logged in to Trello.

### 2. Trello: one-time export (only after you decide the content may be used; decision 3 below)

1. Same board on **trello.com**. Click the **three dots (...)** at the top right to open the board menu.
2. Click **Print, export, and share**.
3. Click **Export as JSON**. A page with text opens, or a file downloads. Save it as a file on your computer.
4. Do not put the file in GitHub, in a doc, or in the cockpit repo. It may hold staff phone numbers.
5. You do not need to: pick CSV (that is Premium and lacks comments), or export other boards.
6. Tell me afterwards: "export ready", and we agree how you hand it over (upload in the session, where it is processed in a temporary folder and never committed).

### 3. Telegram: check two things (5 minutes, nothing changes)

1. Open **Telegram** and go to the chat with **@BotFather**.
2. Type `/mybots`, pick the **hostdesk notices bot** (not any other bot you own), then **Bot Settings**, then **Group Privacy**.
3. Read what it says: "Privacy mode is **enabled**" or "**disabled**". Change nothing. Press Back.
4. On a computer, open **Telegram Desktop** (the installed app, not the web version), open the group where captains post room changes, click the **three dots** at the top right. Is there an item **Export chat history**? Do not click through; I only need to know whether the item is there for you.
5. You do not need to: add the bot anywhere, change the privacy setting, or export a chat.
6. Tell me afterwards: "privacy mode enabled/disabled" and "export item visible yes/no, and I am / am not an admin of that group".

### 4. The flow questions

Answer questions 1 to 6 in section 2 yourself and pass 7 to 13 to Marcello and Gunnar. Numbers and a few words are enough.

### 5. Network access for this stream (optional, saves guessing)

Three sites were blocked for this session, so parts of the table say "not proven": `core.telegram.org` (Telegram's own docs), `developer.atlassian.com` (Trello's docs) and `sherlocked-adler-kb.vercel.app` (the Adler KB). If you want those findings proven: in the Claude app, open the environment settings of this cloud environment, add those three hosts to the allowed hosts, and tell me "hosts allowed". `trello.com` is not needed; I should not browse the board myself.

### 6. Later, only after a go for step 2 (listed so there are no surprises)

- An Anthropic API key for the cockpit, in its own workspace with a monthly spend limit, set as `ANTHROPIC_API_KEY` in the Vercel project **sherlocked-hostcockpit** (not the OS project `sherlocked-crm-portal`). Costs money: see the table; minimum credit purchase $5.
- For live Trello sync: a separate Trello user that is a member of the brain board only, a Power-Up with an API key, and a `scope=read` token, set as `TRELLO_API_KEY` and `TRELLO_TOKEN` in the same Vercel project. I will give click steps when we get there.

## Open decisions for Rik

1. Start with Updates plus Search (no AI) and add the chat second, or build the chat straight away?
2. Does Trello stay the place where the brain is edited (cockpit syncs from it), or do we move the brain into OS and keep Trello only as history?
3. May the board content (phone numbers stripped) be sent to the AI provider, and may I work with a one-time export to test?
4. Room updates: keep 8 weeks? Shorter or longer?
5. Updates visible at once with delete afterwards, or only after approval by Marcello or a captain?
6. First names of guests in room updates: forbidden (my proposal) or allowed as in notices?
7. Capture: `/update` in the existing notices group first, OS screen second. Agreed, or OS first?
8. Chat questions: log nothing, or keep unanswered questions for 48 hours so the board can be improved?
9. Budget ceiling per month for the chat (proposal: EUR 25 hard limit on the key)?
10. Language of Mrs. Hudson: answer in the language of the question (Dutch or English), or always one language? (The page language itself is still open in the briefing.)
11. The bubble: at shift start only, as proposed, or never proactive until hosts have used the panel for a few weeks?
12. Is the Violin Shop (Brain Fog) in the first version or after the Beurs works?

## What I could not verify

- The Trello board itself: structure, size, visibility, quality, pictures (trello.com blocked; and it is not mine to browse).
- Telegram's official privacy-mode text, the full Bot API method list, and file size limits (core.telegram.org blocked; the 24-hour rule came through a docs mirror).
- Who may export a Telegram group history.
- Whether Trello attachments can be re-served by the cockpit.
- The real store limit of the cockpit's Edge Config in its Vercel project.
- Any real call to the Claude API (no key in this stream), so answer quality, citations in practice and real token counts are untested.
- Search quality on real Dutch card text.
- How updates flow today, who posts, how often.

## Files in this stream

- `docs/streams/hudson.md`: this file.
- `spikes/hudson/proof.mjs`: fake-data proof (snapshot, search, update rules). Run `node spikes/hudson/proof.mjs`; 9 checks pass.
- `spikes/hudson/mockup.html` and `mockup.png`: sketch of the bubble, the pill and the panel.
