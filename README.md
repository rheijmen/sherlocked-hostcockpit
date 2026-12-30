# Host cockpit

A read-only start page for the Sherlocked room computers at the Beurs. Each room computer opens it first and sees that room's bookings, internal notes, who is hosting, on-call, open shift requests, notices and missed calls in one place.

Status: pre-build. The next step is a 1-2 day spike (see `docs/spike-plan.md`) that proves the data connections before anything is built.

## Where things are

| What | Where |
|------|-------|
| Full briefing (source of truth, with comments) | Claude Doc "Host cockpit: briefing for the Beurs start page" (https://claude.ai/artifact/MZBKyoM2aaf4AFW1idQEvH) |
| Working snapshot of the briefing | `docs/briefing.md` |
| Spike plan (6 tests, pass/fail) | `docs/spike-plan.md` |
| Rules for Claude Code in this repo | `CLAUDE.md` |
| Cockpit URL (canonical) | `https://cockpit.sherlocked.nl/<room>` (rooms: `vault`, `architect`, `alchemist`, `brain-fog`; shared desk: `/desk/vault-architect`). The `*.vercel.app` address keeps working. |
| Build status | `docs/streams/mvp.md` |
| Env variable names (no values) | `.env.example` |

## Data sources

- Quinbook 26 API: bookings and notes, read-only, polled about every 5 minutes. Quinbook 27 follows in January.
- L1nda API: hosts, shifts and shift requests (key name `hostdeskcockpit`, read-only if possible). Unverified what it exposes.
- Voys call notifications: missed calls (webhook, to be tested).
- Telegram bot via Make: notices bar.

## Secrets

Never commit keys, tokens or real customer data. Keep them in a password manager and in environment variables (Vercel project settings, or a local `.env` that is gitignored).

## Related projects

This repo is separate from the Quinbook roster / staff scheduling requirements project and from Sherlocked OS.
