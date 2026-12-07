# Stream: Notices bar (spike test 6)

Branch: `stream/notices`. Status: desk work and local spike done (2026-12-07). End-to-end test waits on Rik (test bot) and is blocked from this container (Telegram hosts denied by the network).

## Goal
Pass if a Telegram message from a test bot shows up in a test endpoint tagged "one room" or "all rooms" within about a minute, and is dropped after about 48 hours.

## Verdict so far
- **Proven here (locally, synthetic data):** parsing a Telegram update into a notice, tagging one room / all rooms, 48-hour drop, faults that stay until cleared, edits, the secret-header check on the endpoint. 5 of 5 tests pass (`node --test spikes/notices/notices.test.mjs`).
- **Not proven:** real Telegram delivery, the one-minute latency, Make in the middle. These need the test bot and a public HTTPS URL, and `api.telegram.org` is blocked from this container.
- **Recommendation:** drop Make from this pipeline. The bot can post straight to one small cockpit endpoint. Make adds a hop, a second account and per-message cost, and does nothing the endpoint does not already have to do. Details below.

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
| Retention without a customer database | Spike store (`createStore`) | Each notice has an expiry: normal notices 48 h after posting, faults until `/opgelost` (with a 14-day safety cap, to agree). Expired items are removed on every read. | `notices.test.mjs` test 3. | In production: a small key-value store with per-key expiry (for example Upstash Redis via the Vercel marketplace, `SET ... EX 172800`). Expiry is enforced by the store, not by a cleanup job. Not chosen yet: orchestrator / Rik. |
| Latency within a minute | Local endpoint test | Local round trip under 1 s. | Test 5. | Plausible (webhook, no polling), but **not proven end to end**. The page itself polls every ~5 min, so on screen a notice can take up to 5 min unless the notices block refreshes faster (suggest 60 s for that block only). |

## Proposed convention for captains
Commands in the captains' group (privacy mode stays on, so the bot sees only these):

| Captain types | Effect | Stays |
|---|---|---|
| `/alle Koffiemachine kapot, niet gebruiken` | Notice in every room | 48 h |
| `/vault Lamp 3 flikkert` (also `/alchemist`, `/architect`, `/brainfog`, `/timecrimes`, `/parlay`) | Notice in that room only | 48 h |
| `/storing vault Deur 2 klemt` | Fault, red/yellow at top of that room | Until cleared (cap 14 days) |
| `/opgelost vault` | Clears faults for that room (`/opgelost alle` clears all) | - |
| `/weg` as a reply to a notice | Removes that notice early | - |
| Edit the original message | Notice text is updated | Same expiry |

- Room keys follow the six Quinbook events found in test 1. Plain chat without a command is ignored.
- Telegram does not tell bots when a message is deleted (not re-verified here), so removal goes via `/weg` or `/opgelost`, not by deleting.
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
Do not paste the bot token in chat, git or Telegram groups. It goes in a password manager and in Vercel env as `TELEGRAM_BOT_TOKEN`.

**Step 1. Create the test bot (5 minutes, Telegram app)**
1. In Telegram, search `@BotFather` (blue tick) and open it.
2. Send `/newbot`. Name: `Sherlocked Notices Test`. Username: something ending in `bot`, for example `sherlocked_notices_test_bot`.
3. BotFather replies with a token (looks like `123456:ABC...`). Copy it straight into your password manager. Nothing else.
4. Leave privacy mode as it is (on). Do not run `/setprivacy`.
5. Create a new Telegram group, for example "Notices test", with only yourself (and Marcello if you like). Not a real team chat. Add the bot to the group.

**Step 2, recommended route (no Make)**
6. Tell the orchestrator the test bot exists. A developer session then needs: the token in the cockpit's Vercel env (`TELEGRAM_BOT_TOKEN`), a random `NOTICES_WEBHOOK_SECRET`, and a deployed test URL. It runs `setWebhook` once. You do nothing in Make.
7. Then send `/alle test 1` and `/vault test 2` in the test group and check the test page. That is the pass/fail moment.

**Step 2, alternative route (Make, if you prefer to keep Make in the picture)**
6. In Make: Create a new scenario. Add **Telegram Bot > Watch Updates** (it has an "instant" label). Click **Create a webhook**, then **Create a connection**, paste the token in the **Token** field, Save.
7. Click **Run once** and send `/alle test 1` in the test group. The module shows a bubble with the message; this also shows the group's chat id (a negative number, keep it).
8. Add **HTTP > Make a request** after it: method POST, URL = the cockpit test URL `/api/telegram`, body type JSON, body = the whole update. Add a header `X-Telegram-Bot-Api-Secret-Token` with the value of `NOTICES_WEBHOOK_SECRET` (store that value in a Make keychain, not in plain text). The developer gives you the URL and the secret.
9. Switch the scenario on and set it to run immediately.
Note: once Make owns the bot's webhook, the direct route cannot run at the same time. Switching later means a developer re-runs `setWebhook`.

**Gate (not technical):** ask the team captains whether they agree to post faults and notices with these commands in a (new or existing) group with the bot. Real group only after that.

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
`spikes/notices/notices.mjs` (parser, expiring store, endpoint) and `notices.test.mjs` (5 tests, synthetic updates, fake secret). Throwaway; no dependencies. Run: `node --test spikes/notices/notices.test.mjs`.
