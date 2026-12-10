# Stream: Notices bar (spike test 6)

Branch: `stream/notices`. Status: local spike with rules and filter done (2026-12-08). Test bot exists (`hostdeskbot`, created by Rik). End-to-end test waits on a deployed cockpit URL; Telegram is blocked from this container.

## Decisions (Rik, 2026-12-08)
- 2026-12-10: all commands English (`/fault`, `/all`, `/solved`, `/delete`; Dutch names stay as aliases), bot replies English, and the AI writes the screen line in the language of the message, Dutch or English (Make prompt updated, scenario 10308994).
- 2026-12-09, final English house rules: (1) only what hosts need to know today or tomorrow; (2) one short notice per message, max 200 characters; (3) guests: first name, room and time only, no phone, e-mail or surname; (4) no links, no forwards; (5) a fault stays until `/solved [room]`; (6) wrong notice: reply `/delete`; (7) private message: use your own Telegram and DM; (8) an AI service filters messages, no customer data. Commands renamed: `/solved` (was `/opgelost`) and `/delete` (was `/weg`); the Dutch ones still work as aliases. Still Dutch: `/storing`, `/alle` (asked Rik whether to rename to `/fault`, `/all`). The AI prompt now says today or tomorrow, and first name, room and time. Bot replies are still Dutch.
- House rules approved (including the AI line). Setup B chosen: privacy mode disabled in BotFather, no admin rights. Captains and customer service will agree to the rules before the real group starts. AI step and prompt approved; Rik builds the Make scenario.
- `TELEGRAM_BOT_TOKEN` is in Vercel (project `sherlocked-hostcockpit`, Sensitive, production only), checked 2026-12-08 without reading the value. A preview deployment will not have it.
- The lists of who may post (captains with rooms, customer service, management) should be managed in Sherlocked OS, not in Vercel env vars (Rik). The orchestrator is working out the OS side; nothing built for it here. For the live test only, the spike reads Telegram user ids (no names) from env vars as a stopgap.
- Captains post only for their own room(s); enforced. `/team` for captains with several rooms: later. The bot does not pin; Rik pins the house rules himself. Group members on no list: silent.
- Route: Telegram straight to the cockpit. No Make.
- Strict rules and a filter to stop mistakes (below).
- `/alle` is management only; limits 200 characters and 5 notices per room; senders not on the list get no reply (silent). Confirmed by Rik 2026-12-08. Rik answered "Y" to the either/or question on strangers; read as the first option (no reply), which is also what the spike does.
- One dedicated group, **"Hostdesk meldingen"**, for everyone who may post. `hostdeskbot` is the host of that group and the interpreter: it explains the rules, turns commands into screen notices and answers mistakes. No private messages to the bot.
- Customer service also posts relevant messages, so it gets its own role, with `/alle`. This widens the earlier "/alle management only" decision to management plus customer service (Rik, 2026-12-08).
- Correction (Rik via orchestrator, 2026-12-08): private messages and personal chat are **not** ignored. The bot replies with a short redirect: use your own Telegram for private or personal messages; only send notices relevant to your role and the moment, or general ones for all rooms. At most once per sender per hour, so the group is not spammed.

## Goal
Pass if a Telegram message from a test bot shows up in a test endpoint tagged "one room" or "all rooms" within about a minute, and is dropped after about 48 hours.

## Verdict so far
- **Proven here (locally, synthetic data):** parsing a Telegram update into a notice, tagging one room / all rooms, 48-hour drop, faults that stay until cleared, edits, the secret-header check on the endpoint. 25 of 25 tests pass (14 rules and filter, 11 AI step with a mocked Make reply) (`node --test spikes/notices/notices.test.mjs`).
- **Not proven:** real Telegram delivery, the one-minute latency, Make in the middle. These need the test bot and a public HTTPS URL, and `api.telegram.org` is blocked from this container.
- **Decided:** no Make. The bot posts straight to one small cockpit endpoint (comparison kept below for the record).

## Findings
| Question | What was tried | Result | Evidence | Conclusion |
|---|---|---|---|---|
| How does a bot receive messages? | Telegram Bot API docs via Context7 (`/websites/core_telegram_bots_api`, `/tdlib/telegram-bot-api`); core.telegram.org itself is blocked here | Two ways that rule each other out: `getUpdates` (polling) or `setWebhook` (Telegram POSTs each update to an HTTPS URL). Undelivered updates are kept at most 24 h. `getUpdates` returns 409 while a webhook is set. | Bot API "Getting updates": "two mutually exclusive ways ... not be kept longer than 24 hours". tdlib source docs: "409 Conflict: can't use getUpdates method while webhook is active". | Webhook is the right fit: instant, no polling job. A bot has one webhook, so it goes to either Make or the cockpit, not both. |
| Can the endpoint check that a call really comes from Telegram? | Same docs | Yes. `setWebhook` takes `secret_token` (1-256 chars, A-Z a-z 0-9 _ -); Telegram sends it in the header `X-Telegram-Bot-Api-Secret-Token`. URL must be HTTPS, ports 80/88/443/8443. | tdlib docs, setWebhook table; Bot API changelog 6.1 "Added the parameter secret_token to the method setWebhook". | Endpoint rejects any call without the right header (spike does this). |
| What if the endpoint is down? | Same docs | Telegram retries a non-2xx with back-off (60-120 s, doubling, max 1 h) until the update expires (24 h). | tdlib docs, "Delivery protocol". | A short outage loses nothing; notices arrive late, not never. |
| Webhook vs IP whitelist | Bot API changelog (May 2019) | Webhook calls come from Telegram subnets `149.154.160.0/20` and `91.108.4.0/22` (current list on core.telegram.org/bots/webhooks, not re-checked: host blocked). | Changelog 31 May 2019. | **Conflict with our access rule:** the cockpit allows only the two Beurs IPs. The inbound endpoint (`/api/telegram`) must be exempt from the IP whitelist and protected by the secret header instead. It returns nothing but "ok", so it exposes no data. |
| Which group messages does a bot see? | Context7 query for privacy mode; the privacy-mode FAQ page itself did not come back | With privacy mode on (the default), a bot still receives commands meant for it and replies to its messages. Full rule list not re-read. | Bot API 3.6 changelog: "replying to any message in a supergroup with a message that mentions the bot or features a command for it acts as forwarding the original message to the bot". | Use commands (`/alle ...`) and keep privacy mode on. The bot then never sees normal team chat, which fits "store minimal data". Hashtags (`#alle`) would need privacy mode off, so the bot (and our endpoint) would receive every chat message. |
| What does an update contain? | Spike fixture built on the documented Update/Message shape | `update_id`, and `message` or `edited_message` with `message_id`, `date` (unix seconds), `chat.id`, `from.first_name`, `text`, optional `reply_to_message`. | Bot API Update/Message types; Make doc's own troubleshooting ("Find the ID in the output bundle"). | We keep only text, target, kind, first name of the poster, time. No phone, no username, no customer data. |
| Make: how does it receive Telegram? | Make connector, `app_documentation_get telegram` and `gateway` (help.make.com is blocked here) | Telegram Bot app has an `instant` **Watch Updates** trigger: "uses a webhook to instantly trigger a scenario in Make". Connection = bot token from BotFather. "The Watch updates trigger cannot be combined with the Get Updates or Get Chats modules." | Make docs, Telegram Bot app. | Make takes over the bot's webhook. Works, but then Make has to forward to the cockpit. |
| Make: can it forward to the cockpit? | Make docs, `http` app | Yes: HTTP app "Make a request" (version 4), with API-key auth stored in a keychain. Custom webhooks accept JSON up to 5 MB and answer "Accepted" right away. | Make docs, HTTP and Webhooks apps. | Make route = Watch Updates -> filter/parse -> HTTP POST to cockpit with our own secret header. |
| Retention without a customer database | Spike store (`createStore`) | Each notice has an expiry: normal notices 48 h after posting, faults until `/solved` (with a 14-day cap, decided by Rik, briefing decision 10). Expired items are removed on every read. | `notices.test.mjs` test 3. | In production: a small key-value store with per-key expiry (for example Upstash Redis via the Vercel marketplace, `SET ... EX 172800`). Expiry is enforced by the store, not by a cleanup job. Not chosen yet: orchestrator / Rik. |
| Latency within a minute | Local endpoint test | Local round trip under 1 s. | Test 5. | Plausible (webhook, no polling), but **not proven end to end**. The page itself polls every ~5 min, so on screen a notice can take up to 5 min unless the notices block refreshes faster (suggest 60 s for that block only). |


## Rules and filter (in the spike, 14/14 tests pass)
Order of checks on every incoming update. Silent = ignored without a reply; otherwise the bot replies in the group with the reason, so the captain sees the mistake at once.

| # | Rule | On fail |
|---|---|---|
| 1 | Only the "Hostdesk meldingen" group (`TELEGRAM_ALLOWED_CHAT_ID`) can put anything on screen. A private message to the bot is never stored and gets the redirect reply (anyone, at most once per hour). Other groups: silent. | Redirect / silent |
| 2 | Sender must be on a list: captains with their rooms (`TELEGRAM_CAPTAIN_ROOMS`), customer service (`TELEGRAM_CS_IDS`) or management (`TELEGRAM_ADMIN_IDS`). No bots. `/help` gives the house rules to anyone on a list. | Silent |
| 3 | Plain chat (no `/`) from a listed sender gets the redirect reply, at most once per sender per hour; nothing is stored. A mistyped command (`/valt`) always gets "Niet begrepen ... stuur /help". | Redirect / help |
| 4 | Roles: captains post, clear faults and `/delete` only in their own room(s); customer service any room plus `/alle`; management everything, including `/solved alle`. | Reply |
| 5 | Forwarded messages are refused: type the notice yourself. | Reply |
| 6 | Length 3 to 200 characters. | Reply |
| 7 | Privacy filter: no phone numbers (9+ digits), no e-mail addresses. Keeps customer data off the screen. Times like 18:30 pass. | Reply |
| 8 | No links (nobody clicks unknown links on room computers). | Reply |
| 9 | No duplicate of the same text for the same room within 10 minutes. | Reply |
| 10 | Max 5 notices per room at once; remove one with `/delete` first. | Reply |
| 11 | Every accepted command gets a confirmation: "Op het scherm: The Vault, 48 uur." | - |
| 12 | The endpoint always answers 200 to Telegram, also on a refusal, so Telegram does not resend refused messages. | - |

All rule choices confirmed by Rik (see Decisions). Edits pass the same filter. `/help` is built; `/lijst` (what is on screen now) is not yet, it is small.

New env names for `.env.example` (orchestrator, not my file): `TELEGRAM_ALLOWED_CHAT_ID`, `TELEGRAM_CAPTAIN_ROOMS` (format `111:vault,alchemist;222:architect`), `TELEGRAM_CS_IDS`, `TELEGRAM_ADMIN_IDS` (comma-separated Telegram user ids). `TELEGRAM_CAPTAIN_ROOMS` replaces the earlier `TELEGRAM_CAPTAIN_IDS`. The bot replies through `sendMessage`, so the cockpit needs `TELEGRAM_BOT_TOKEN` at runtime as well.

## Where the bot token goes
- **Now:** in the password manager only.
- **Then:** in Vercel, project settings, Environment Variables, name `TELEGRAM_BOT_TOKEN`, marked Sensitive. Rik pastes it there himself, so it never passes through chat or git. The Vercel project now exists: `sherlocked-hostcockpit` (team Sherlocked). Do not deploy the notices route yet; when the live test is due, `/api/telegram` must be exempt from the IP check in the access middleware (`spikes/access/middleware.js`) and guarded by the secret header.
- **setWebhook** is then run from the cockpit itself (a one-off admin-only route that reads the token from env), so the token is never typed into a browser address bar.
- Why not the Claude credential form: that form injects a key as an HTTP header for a host. Telegram puts the token in the URL path (`/bot<token>/method`), so the form cannot carry it, and `api.telegram.org` is blocked from this container anyway.
- If the token is ever exposed: BotFather, `/revoke`, then update Vercel.


## AI step (briefing 13a, approved by Rik 2026-12-08)
Hosts and colleagues type plain words; the cockpit asks an AI (Claude, via a Make scenario) whether it is a notice, for which room(s), fault or message, and for one short line. Spike: `spikes/notices/ai-step.mjs`, tests in `ai-step.test.mjs` (11 tests, mocked Make reply). Make side, step by step with prompt and JSON schema: `spikes/notices/make-ai-scenario.md`.

Order per message (the AI can never widen what the fixed rules allow):
1. Gate: right group, listed sender, private chat gets the redirect. Control commands (`/solved`, `/delete`, `/help`) never go to the AI.
2. Fixed rules on the raw text: not forwarded, 3 to 500 characters typed, no phone numbers, e-mail addresses or links. A captain whose text names another room is refused here, so the AI cannot quietly move it to the captain's own room.
3. Cockpit POSTs `{text, sender_role, allowed_rooms}` to the Make webhook (header `x-make-apikey`), timeout 8 s. `allowed_rooms` = the captain's own rooms, or every room plus `all` for customer service and management.
4. Validate the answer: JSON shape; `rooms` non-empty and all within `allowed_rooms` (`all` wins over a list); `kind` is `fault` or `message`; `line` 3 to 200 characters and passes the fixed rules again. Anything else counts as a failed AI call.
5. Notice: per room the duplicate and max-5 checks, then store; the bot replies with the exact line and "Fout? Antwoord op je bericht met /delete." One message can land in several rooms; `/delete` removes all of them. An edit replaces the earlier version.
6. Not a notice: nothing stored; redirect at most once per sender per hour.
7. AI fails, times out, or answers badly: plain words get "Ik kon dit niet automatisch verwerken. Probeer het opnieuw, of gebruik een commando"; a room command (`/vault ...`) is posted with the original text. The notices bar never depends on the AI.

Room commands still work. They keep their room and kind; the AI only rewrites the line, and the original text is the fallback.

Privacy: team messages (not customer data) go to Anthropic through Make. Added to `/help` and should go in the pinned house rules: "Berichten hier worden door een AI-dienst gelezen om de schermregel te maken. Zet er geen klantgegevens in." The fixed rules strip phone numbers and e-mail before the AI is called. Model: Claude Haiku 5.5, effort Low (fast, cheap); not Fable 5, which Make's docs say Anthropic may keep for 30 days.

Checked via the Make connector (2026-12-08): the Custom webhook, Anthropic Claude "Create a Prompt" (with System Prompt, Temperature and Output Format: JSON schema) and Webhook response modules exist in organisation Sherlocked International (eu2, Core plan, 20,000 operations a month). A notice costs 3 operations plus Anthropic tokens.

New env names: `NOTICES_AI_WEBHOOK_URL`, `NOTICES_AI_WEBHOOK_KEY`.

**Make scenario built (2026-12-08, by Claude at Rik's request):** id 10308994, active, existing Anthropic connection, Haiku 5.5. Details in `make-ai-scenario.md`. A temporary copy that starts with the Claude step (`TEMP - Notices AI prompt test`, id 10309004, deleted 2026-12-09 at Rik's request) ran the five fake test messages: all five runs succeeded (Claude answered in about 2.6 s). Their answers are only visible in Make's run history (the Core plan does not expose run data to the API). A real HTTP test from this container is blocked: the proxy refuses hook.eu2.make.com.

Not proven: what Claude actually answers (those test runs used the old JSON-schema setting; check in the live test), real latency (8-second limit), the exact Make mapping for the response body (`content[1].text`), and how well the prompt sorts real team messages. Test with the examples in `make-ai-scenario.md` once Rik has built it.

Not built, on purpose: managing notices, permissions or the IP whitelist from Sherlocked OS. The orchestrator is working that out with Rik.

## Communication rules for "Hostdesk meldingen" (draft, for Rik to approve)
Purpose of the group: the one place to put something on the host screens. The screen is one-way: hosts read it, they do not reply through it. Questions to a host still go by phone or the normal team chat.

Who posts what:
| Role | Posts | Typical message |
|---|---|---|
| Room captain | Notices and faults for their own room(s) only | "/vault Lamp 3 flikkert, niet aankomen" / "/storing vault Deur 2 klemt" |
| Customer service | Room notices, `/alle` | "/vault Groep van 18:30 komt 20 min later" / "/alle Telefoon ligt eruit, bel via mobiel" |
| Management | Everything, clears all faults | "/alle Vanavond om 22:00 korte teamborrel" |

House rules (Rik pins these himself; the bot sends them on `/help`):
1. Only what a host needs to know **today** goes on screen. Everything else stays in normal chat.
2. One notice per message, short (max 200 characters), in plain language.
3. Guests: first name and booking time only. Never a phone number, e-mail or last name.
4. No links, no forwarded messages: type it yourself.
5. A fault stays until someone types `/solved <kamer>`. Fixed it? Clear it.
6. Wrong notice? Reply to it with `/delete`.
6a. Messages here are read by an AI service to make the screen line. No customer details.
7. Private or personal? Use your own Telegram. This group is for notices only; the bot reminds you (at most once an hour).

How the bot acts as host (to set up in Telegram):
- Rik pins the house rules himself. The bot does not pin anything (Rik, 2026-12-08).
- Private chat: the bot can only answer someone who has started it (pressed Start); that is fine.
- Group members on no list get no reply in the group, no redirect (Rik, 2026-12-08). In a private chat everyone who started the bot gets the redirect.

Does the bot still need admin rights? With pinning gone, admin would only buy two things: seeing plain group chat (for the redirect) and private confirmations (ephemeral messages). Both have a route without admin rights. From the docs; not tested live:
| Setup | What the bot sees | Redirect on plain group chat | Confirmations | Powers |
|---|---|---|---|---|
| A. Privacy mode on, no admin | Commands and replies to the bot only | No (private-chat redirect still works) | Short normal reply in the group | None |
| B. Privacy mode off (BotFather `/setprivacy`, Disable), no admin | All group messages | Yes | Short normal reply in the group | None |
| C. Admin | All group messages | Yes | Can be private to the sender (ephemeral) | Whatever rights it is given |

- In every setup the cockpit stores nothing that is not a valid command. The only extra state is "sender X was reminded at time T", kept for one hour.
- Private confirmations without admin are possible too, but only for "ephemeral commands": the captain's command is then invisible to the group, so the group no longer sees what goes on screen. Not recommended; the open group is a useful check.
- Recommendation: **B**. It gives the redirect Rik wants with the least power, and the bot can't pin, delete or change anything. Choose A if you prefer the bot to see as little chat as possible and can live without the redirect in the group. Rik decides.
- Not verified: that privacy mode off shows all group messages (the privacy-mode FAQ was blocked here). Check in the live test.
- Not built and not proposed: the bot deleting people's messages or moderating chat. It only interprets commands.

## Proposed convention for captains
Commands in the captains' group (privacy mode stays on, so the bot sees only these):

| Captain types | Effect | Stays |
|---|---|---|
| `/alle Koffiemachine kapot, niet gebruiken` | Notice in every room | 48 h |
| `/vault Lamp 3 flikkert` (also `/alchemist`, `/architect`, `/brainfog`, `/timecrimes`, `/parlay`) | Notice in that room only | 48 h |
| `/storing vault Deur 2 klemt` | Fault, red/yellow at top of that room | Until cleared (cap 14 days) |
| `/solved vault` | Clears faults for that room (`/solved alle` clears all) | - |
| `/delete` as a reply to a notice | Removes that notice early | - |
| Edit the original message | Notice text is updated | Same expiry |

- Room keys follow the six Quinbook events found in test 1. Plain chat without a command is ignored.
- Telegram does not tell bots when a message is deleted (not re-verified here), so removal goes via `/delete` or `/solved`, not by deleting.
- Optional nice touch: the bot replies "Staat op het scherm (Vault, 48 u)" so captains know it landed. That is one `sendMessage` call; skip for the spike.
- Only messages from one allowed group (chat id in an env var) are accepted; the spike checks this.

## Make in the middle vs straight to the cockpit
| | Telegram -> Make -> cockpit | Telegram -> cockpit |
|---|---|---|
| Moving parts | Bot, Make scenario (3 modules), cockpit endpoint, store | Bot, cockpit endpoint, store |
| Cockpit work | Still needs an inbound endpoint, a secret check, tagging rules and storage | Same, plus about 20 lines to parse the update (done in the spike) |
| Setup for Rik | Click-through in Make (no code) | One `setWebhook` call, done once (a developer or a one-line script) |
| Cost | Make operations per message (small, but a second paid dependency) | None beyond Vercel and the store |
| Failure points | Make outage or scenario switched off silently stops notices | Only Telegram and the cockpit |
| Security | Token lives in Make as well; two secrets (Telegram->Make, Make->cockpit) | Token only in Vercel env; one secret header from Telegram |
| Where tagging logic lives | Split between Make filters and the cockpit, or all in the cockpit (then Make only relays) | One place |

**Conclusion:** Make only relays here. Since the cockpit must own the endpoint, the rules and the 48 h store anyway, Make adds a hop and a dependency for no gain. Recommend direct. Make stays useful if Rik later wants the same Telegram messages to also go somewhere else (Sheets log, OS); that can be added without changing the cockpit. For the spike, either route proves the same thing; direct is fewer steps.

## Needs from Rik
Done: bot, token in Vercel, route, group model, roles, house rules, setup B, rule choices, AI step approval, Make scenario (built by Claude), webhook secured with an API key and `NOTICES_AI_WEBHOOK_URL` / `NOTICES_AI_WEBHOOK_KEY` in Vercel (checked 2026-12-08: key attached in Make with header `x-make-apikey`, both env vars present as Sensitive, production only).

1. Test group exists: "Notices test" (Rik, 2026-12-09). Confirm `hostdeskbot` is a member and the house rules are pinned. Its chat id is read from the first update once the webhook is live; it then goes into `TELEGRAM_ALLOWED_CHAT_ID`.
2. Captains and customer service agree to the rules (gate before the real group).
3. With the orchestrator: how Sherlocked OS will hold the lists of who may post and their rooms.

## Not proven yet
- Real delivery from Telegram and the one-minute latency (needs the bot and a deployed HTTPS URL; also blocked here, see below).
- Exact privacy-mode rules (whether a plain `/alle` without `@botname` reaches the bot in a group with several bots). The spike accepts both forms. Check in the live test.
- That Telegram sends no update when a message is deleted (assumed, not re-read).
- Choice of store for the 48 h expiry (Upstash Redis or similar); not tested.
- Make plan limits and operation cost for the Make route (Make plan pages blocked here).

## Blockers in this container
- `api.telegram.org` and `core.telegram.org`: proxy returns 403 (CONNECT refused). No live bot calls possible from here; Telegram docs read via Context7 instead.
- `help.make.com`, `www.make.com`, `apps.make.com`: not reachable. Make docs read through the Make connector (`app_documentation_get`) instead.
Not worked around. A live test runs from the deployed cockpit or Rik's machine, not from here.

## Spike code
`spikes/notices/notices.mjs` (parser, rules and filter, expiring store, endpoint) and `notices.test.mjs` (14 tests, synthetic updates, fake secret, fake ids). Throwaway; no dependencies. Run: `node --test spikes/notices/notices.test.mjs`.
