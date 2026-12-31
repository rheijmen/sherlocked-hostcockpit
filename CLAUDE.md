# Host cockpit: rules for Claude Code

Owner: Rik Heijmen (not a coder; explain choices plainly, keep steps small, be direct and honest, no emoji). Language: English in code, docs and commits.

## What this is

A read-only start page on each Sherlocked Beurs room computer. Read `README.md`, `docs/HANDOVER.md` (how releases work, pitfalls, open points) and `docs/briefing.md` (all decisions) first.

## Hard constraints

- Read-only toward every source system (Quinbook, L1nda, Voys). Never write, cancel, edit or send anything in them.
- Store nothing about customers beyond about 48 hours, and only for the notices bar, host desk hotline calls (missed and answered) and voicemail transcripts. Bookings are read live; keep no copy. (Rik, 2026-12-11)
- Google review highlights: one copy of what the card shows (reviewer first name, review text, date, room) may be kept at most 48 hours and is replaced at every fetch. Read only: never reply to a review. No link between a review and a booking, no counts or scores per host. (Rik, 2026-12-23: "Bouwen met 48 uur")
- Room updates for Mrs. Hudson are staff information about a room, never customer data: no guest names (not even first names), no phone number, e-mail or link. They may be kept up to 8 weeks and are shown at once, with delete afterwards by management. (Rik, 2026-12-16)
- Handover notes between hosts are staff information, never customer data: no guest names, no phone number, e-mail or link, max 300 characters, one note per room. They are kept 48 hours after writing and then deleted. (Rik, 2026-12-16)
- The cockpit is a public screen: anyone who walks up to a room computer can read it. Every text that staff write into it (handover notes, notices, room updates) may be addressed to a colleague by first name, but must not be personal or contain sensitive information of any kind (health, absence reasons, conflicts, private matters, money). Say so at every place where staff type text; the automatic check only catches phone numbers, e-mail addresses and links. (Rik, 2026-12-18)
- Show minimal customer data: first name and phone for today's bookings. Exception: the person card of a caller may show that number's bookings from 7 days back to upcoming (name, room, date/time, Quinbook link); the hotline list and person card may show the booker's first and last name when known (Rik, 2026-12-11). The person card (only there) may also show the booker's email as a mailto link when Quinbook has it, read live and never stored (Rik, 2026-12-15). No revenue, no counts across days. (Rik, 2026-12-11)
- Access: IP whitelist of the two fixed Beurs IPs plus an admin login from elsewhere. Do not ship an open URL.
- Polling about every 5 minutes. Quinbook webhooks are not enabled on our account.
- Target Quinbook 26 now; keep the Quinbook client in one module so the January move to 27 touches one place.
- If the data feed fails, show the last known data with a timestamp and links to Quinbook. Never a blank page.
- If a booking note cannot be parsed, show the raw note.
- Google Business Profile API: never make a public statement or press release about our use of the API that suggests a partnership with, sponsorship by or endorsement by Google without its prior written approval. This covers the cockpit, videos and anything else we publish. (Rik, quoting Google's terms, 2026-12-23)
- Sherlocked OS (repo `SherlockedTeam/sherlocked-crm-portal`) is the admin screen for the cockpit: live notices, who may post, IP whitelist, integration status. It talks to the cockpit through a secured server-to-server admin API. The cockpit stays its own Vercel project, caches its settings and keeps showing the page when OS is down: no dependency on OS auth or its database at page-render time. Keys stay in the cockpit's Vercel env; OS shows status only. (Rik, 2026-12-08)

## Secrets and data

- No keys, tokens or real customer data in git, in test fixtures, or in docs. Use `.env.example` for names only.
- Spike code is throwaway. Do not polish it; record findings in `docs/spike-findings.md`.

## Working style

- Small steps, one pass/fail test at a time, report what was proven and what was not.
- Flag a better or simpler route when you see one, even if not asked.
- When Rik has to do something himself (Vercel, OS, GitHub, Quinbook, Telegram), give click-by-click steps: which site, which project (name it, and say which one it is NOT when two look alike), which menu, which field, the exact key and value in a table, which boxes to tick, what he does not need to do, and what to tell you afterwards. (Rik, 2026-12-10)
- With every preview or release, tell Rik how to test or see it: a URL, short click steps, or a screenshot/visual. Combine go-lives when Rik asks. (Rik, 2026-12-11)
- Texts we write ourselves (cockpit, messages): plain and warm, no jokes or puns. (Rik, 2026-12-24, about a joke in the Christmas message: "Probeer niet leuk te zijn, dat is eigenlijk gewoon vaak de plank mis.")
- Do not add features beyond the MVP list in `docs/briefing.md` (elements 1-8, plus 13 and 14, pulled forward on 2026-12-08, and 10, the review card, live since 2026-12-23) without asking.

## Deploys

- One deploy owner (Rik, 2026-12-30): the claude.ai project "Sherlocked OS". It took over from the hostcockpit orchestrator session. Only threads of that project merge, deploy and promote the cockpit, one thread at a time: first check that no other deploy is running. Work happens on a branch with a draft PR. Sherlocked OS (`sherlocked-crm-portal`) is deployed by the same project; its own CLAUDE.md holds the rules.
- Promoting a stream build to production by redeploy also moves the git-branch alias (`...-git-stream-mvp-...vercel.app`) to the production deployment, where `?demo=` is switched off. For anything Rik tests on a preview, give the unique deployment URL of that preview, never the branch alias, and check the page footer (version and deployment suffix) to see which build answers. (Found 2026-12-15)
- Every merge and production deploy waits for Rik's OK, given in that project for that deploy. The earlier "Keep promoting" (2026-12-18: tested builds go straight to production) was given to the old session and does not carry over unless Rik says so. Hosts are on the page: keep a rollback deployment id with every promotion, tell Rik what changed and how to test it, and say plainly what was not seen live.

## Commits

Short imperative subject. Add the attribution lines Claude Code adds by default.
