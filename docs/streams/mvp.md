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
- Plain Vercel functions plus Routing Middleware, no framework. One dependency (`@vercel/functions`).
- Rooms, locations and desks in `lib/rooms.js`. URLs: `/vault`, `/architect`, `/alchemist`, `/brain-fog`, `/desk/vault-architect`. Works for one or two computers at the shared desk.
- Access: middleware reads `cockpit_settings.settings.ipWhitelist` from Edge Config (30 s cache), falls back to `ALLOWED_IPS`. Else admin cookie from `/login` (password `ADMIN_LOGIN_SECRET`, 12 h, 5 tries per 10 min). Exempt: `/api/admin/*`, `/api/telegram`, `/api/voys/*`, `/login`.
- Bookings: Quinbook orders list by play date plus one detail call per room order (note, per-item slot time, language, real paid amount). One row per room per slot. No server copy beyond a 60 s in-memory dedupe. The browser keeps the last good screen when a refresh fails and shows "Verversen mislukt" with the time and a Quinbook link. A fresh page during a Quinbook outage renders the room shell with roster, notices, an error line and links to Quinbook for today and tomorrow (tested).
- Roster: L1nda layer metrics per room plus the reset layer, 10 min cache, first name and times only.
- Refresh: whole page block every 5 min, notices bar every 60 s.
- Notices store `lib/notices.js`: 48 h, faults max 14 days, kept 24 h after expiry for OS history. `createNotice()` is the seam for whichever source is chosen (Telegram, OS or both).
- Settings document in Edge Config key `cockpit_settings`: `{version, updatedAt, updatedBy, settings:{ipWhitelist, posters}, staticTexts:{onCall, captains}}`. `staticTexts` is outside contract v1; PUT /settings keeps it. OS needs a v1.1 field to edit it.
- Styling in `lib/theme.js` (CSS variables, `--accent` per room).

## Done in Vercel
- Edge Config store `hostcockpit-settings` (team Sherlocked) created 2026-12-09, seeded with the current ALLOWED_IPS (values not in git). Not yet connected to the project.

## Needs from Rik
1. Env vars in the Vercel project (Sensitive, Production and Preview): `QUINBOOK_BASE_URL`, `QUINBOOK_CLIENT_ID`, `QUINBOOK_CLIENT_SECRET`, `L1NDA_API_KEY`, `ADMIN_LOGIN_SECRET` (long random), `HOST_COCKPIT_ADMIN_SECRET` (`openssl rand -hex 32`, same value in OS).
2. `VERCEL_API_TOKEN` (scope: team Sherlocked) for Edge Config writes from PUT /settings.
3. Upstash Redis via Vercel Marketplace, connected to the project (sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`).
4. Feedback mail: `RESEND_API_KEY`, `FEEDBACK_FROM` (verified sender domain), `FEEDBACK_TO`.

## Open
- Element 7 (open shift requests): not in the L1nda public API. Phase 2 or out.
- Brain Fog needs its own location IP on the whitelist (added in OS, not by this stream).
- Whitelist is one flat list for all rooms; per-location lists would need a contract change.
