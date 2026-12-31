# Handover: from the hostcockpit orchestrator session to the "Sherlocked OS" project

Written 2026-12-31 by the old orchestrator session at Rik's request ("Maak de overdracht"). That session deploys nothing any more.
Read `CLAUDE.md` (rules), then this file, then `docs/briefing.md` (all decisions, numbered). This file holds what is not in those two, or is easy to miss.
It contains no secrets, phone numbers or customer data. Keep it that way.

## 1. What is live

| Item | Value |
|---|---|
| Address | https://cockpit.sherlocked.nl (`/vault`, `/architect`, `/alchemist`, `/brain-fog`, `/desk/vault-architect`) |
| Live commit | 45397d0, contained in `main` (code identical, only docs differ) |
| Production deployment | `dpl_F5Vjsbz9QZixVAmXLnBWD8XAfBr3` |
| Rollback, one step | `dpl_DQCQ9A9KQ2HbXTEhEnwPf1pEd3nm` (f26527d: confetti with the fall) |
| Rollback, two steps | `dpl_Hfsu7fSvX8rv3BYZvrCk49xRQHmp` (1e884ff: New Year, no confetti) |
| Vercel | project `sherlocked-hostcockpit` (`prj_zStb5wA9ECMLUtGca3YgACIIwETv`), team `team_7n3VXgDw7eMTgQFKVmjljBAu`, region fra1 |
| Tests | `npm test`, 320 pass on 45397d0 |

Do not confuse it with `sherlocked-crm-portal`, which is Sherlocked OS.

## 2. How a release was done

1. Fetch the branch, clean checkout, `npm test`, read the diff of `lib/`, `api/`, `public/` and `middleware.js`.
2. Something visible: create a preview first and give Rik the unique deployment URL (never the branch alias) with click steps.
3. After Rik's OK: create a deployment with `target: production` and a `gitSource` (repo, ref, full sha). The project has no connected Git repository, so a merge to `main` deploys nothing by itself.
4. A build takes 10 to 25 seconds. READY is not enough: check that `cockpit.sherlocked.nl` points to the new deployment; the alias can lag a few seconds.
5. Note the previous deployment id as rollback, record the change in `docs/briefing.md`, tell Rik what changed and how to see it.
6. Open pages keep running the old build. Tell Rik that every room computer needs one F5.

## 3. Things that cost time before

- **Environment variables** are read at deploy time: after a change, redeploy. Without a Git connection they cannot be scoped to a branch, only to Production or Preview.
- **`REVIEWS_ENABLED`** exists twice: 1 for Production, 0 for Preview. For a preview with real reviews set the Preview one to 1, create the preview, set it back to 0. `?demo=reviews` needs no switch and shows made-up reviews.
- **`HANDOVER_ENABLED=1`** and **`HUDSON_CAPTURE=0`** are set for Production only; `HUDSON_ENABLED` is not set. So production shows buttons that a preview does not: check handover changes with `?demo=handover`.
- **Demo flags** work on previews only: `notice`, `voicemail`, `contacts`, `handover`, `nohost`, `reviews`, `ringing`, `snow`, `nye`, `newyear`.
- **Preview and production share one store** (Upstash). An old preview left open keeps writing to it.
- **Access**: a session in the cloud is not on the whitelist and gets the "No access" page. What the page looks like can only be confirmed by Rik; logs and a local browser do the rest. The whitelist comes from OS (Edge Config); `ALLOWED_IPS` is the fallback.
- **L1nda** refuses a range of more than 31 days (403). A shift that clashes with a holiday (warning triangle in L1nda) is left out of the feed. Do not call `/api/employees/`: it returns full private staff records.
- **Voys and voicemail** secrets are part of the webhook URL, so they show up in the Vercel logs as a path. Never copy such a log line into a chat, a document or git. Rik chose to leave the voicemail one like this (2026-12-12); Voys cannot send headers.
- **Telegram**: after a release that changes the update types, an admin presses "Webhook instellen" once on `/api/telegram-setup`.
- **Fonts** are self-hosted (Playfair Display and Lato). The Adobe kit is gone.
- **Holiday periods** live in `lib/festive.js` with fixed dates. Nothing festive is rendered from 2027-01-04; the file can then stay for next year or go.

## 4. Coming up by date

| Date | What | To do |
|---|---|---|
| 2026-12-31 to 2027-01-03 | New Year's Eve countdown, fireworks, New Year wish | Nothing, if the screens had one F5 since 2026-12-28 |
| 2027-01-01 | Rik's reminder: Sunday turbo shift back to standard, in OS (Beurs settings) | Rik changes it in OS and pushes; then check that Sunday slots and the Vault message times follow |
| January 2027 | Quinbook 26 to 27 | Only `lib/quinbook.js` should need a change |

## 5. Open points

**Not yet proven live**
- Telegram bot after decision 41: a draft with buttons and `/live` with Remove, tried by a member of the group.
- A feedback mail with "(reactie gevraagd)" in the subject.
- Editing a notice from OS (deleting is proven).
- Snow, fireworks and confetti on a real Beurs computer (old hardware; only tried in a test browser and on Rik's own computer).

**Waiting for Rik**
- The questions in `docs/OPEN-FOR-RIK.md` (call scripts, when the Alchemist invite goes out, the Vault start time).
- The public-screen warning is not in the Telegram bot's help text yet.
- "Who may post" in OS decides nothing any more since decision 41: relabel or remove it.
- The Architect game messages with images: how to send them.
- Room computer screen sizes.
- The intro video: finished, publishing not decided (branch `stream/video`, PR 11).

**Parked, do not build without Rik**
- Mrs. Hudson (decision 34): PR 10 is not to be merged or deployed.
- Phone panel with call guidance (backlog B4): scripts are in `docs/phone-scripts.md`.
- A place for favourite reviews ("fun chest"): undecided.

**Not approved** (so do not add them quietly)
- Storing a caller's matched name with the 48-hour call record.
- Linking reviews to bookings, or counting reviews per host.
- An AI service for translating reviews; the button uses Google's own translation.
- An automatic "too personal" check on staff texts.

## 6. Branches and pull requests

`main` now holds the live code. New work: a branch from `main` with a draft PR.

| Branch or PR | State |
|---|---|
| `stream/mvp`, PR 7 | Fully in `main`. PR 7 still points at the old orchestrator branch and can be closed |
| `stream/reviews` | Code is in `main` |
| `stream/hudson`, PR 10 | Parked, holds work that is not in `main`. Keep |
| `stream/video`, PR 11 | Holds the video sources, not in `main`. Keep until Rik decides |
| `stream/notices`, `stream/missed-calls` | Old streams; the features were rebuilt on `stream/mvp`. Not checked for leftovers |
| `stream/cockpit-note-per-room` | One commit of 2026-12-10, not in `main`, origin unknown to the old orchestrator. Ask Rik before use |
| PR 2, 5 | Spike findings of 2026-12-07. Check against `docs/spike-findings.md`, then close or merge |
| PR 3 | Same, but another session merged `main` into it on 2026-12-30: leave it to that session |

## 7. How Rik likes to work

- Dutch in chat, short and direct, no emoji. English in code, docs and commits.
- Texts for the cockpit: plain and warm, no jokes.
- Show it before it goes live when it is something to look at. Say plainly what was not seen or tested.
- When Rik has to do something: click by click, with exact names and values.
