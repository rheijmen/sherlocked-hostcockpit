# Streams

Three parallel streams for the features pulled forward on 2026-12-08. One orchestrator session plans, tracks and merges; each stream works in its own branch and writes results only in its own file here.

| Stream | Branch | Spike test | Feature | File |
|---|---|---|---|---|
| notices | `stream/notices` | 6 | Notices bar (element 13): Telegram bot to Make to the cockpit | `notices.md` |
| missed-calls | `stream/missed-calls` | 4 | Missed calls (element 14): Voys call notifications | `missed-calls.md` |
| os-admin | `stream/host-cockpit` in `SherlockedTeam/sherlocked-crm-portal` | - | Host Cockpit admin page in Sherlocked OS (decision 12) | `os-admin.md` (mirrored from the OS repo) |
| reviews | `stream/reviews` | 7 | Google review highlights (element 10), parked 2026-12-08 | `reviews.md` |
| hudson | `stream/hudson` | - | Mrs. Hudson (Beta): host chat over the Beurs brain, Trello references, room updates (decisions 16 and 26). Discovery first, started 2026-12-15 | `hudson.md` |

## Rules for every stream

- Read `CLAUDE.md`, `docs/briefing.md`, `docs/spike-plan.md` and `docs/spike-findings.md` first. All hard constraints in `CLAUDE.md` apply.
- Work only in your own branch and your own `docs/streams/<name>.md` (plus throwaway spike code under `spikes/<name>/`). Never push to `main` or to another stream's branch. The orchestrator merges.
- Read-only toward Quinbook, L1nda and Voys. No real team chats, no real guests, no real customer data in git.
- Anything that needs a human (an account, an admin setting, a key, a request to Google, a test call) or costs money: stop, write exactly what is needed and from whom in your file under "Needs from Rik", and report to the orchestrator. Do not ask for secrets in chat; keys go in environment variables.
- Check current docs before using any API (Context7 or the vendor docs). Do not assume an endpoint exists; if you cannot verify something, say so.
- Report in a table: question, what was tried, result, evidence, conclusion. Evidence beats opinions. Mark clearly what is proven and what is not.
- Write in English. Keep it short.
