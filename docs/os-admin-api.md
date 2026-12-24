<!-- Mirror of docs/host-cockpit-admin.md in SherlockedTeam/sherlocked-crm-portal, branch stream/host-cockpit (contract v1). The OS repo is the source; update both together. -->
# Host Cockpit admin in Sherlocked OS

Status: contract v1, drafted 2026-12-08 (stream `os-admin`, branch `stream/host-cockpit`).

The host cockpit is the read-only start page on the Beurs room computers. It lives in its own repo
(`rheijmen/sherlocked-hostcockpit`) and its own Vercel project (`sherlocked-hostcockpit`, Sherlocked team).
Rik decided on 2026-12-08 that Sherlocked OS is its admin screen. This document is the single contract
between the two apps and the plan for the OS side.

Design rules (non-negotiable):

- OS talks to the cockpit through a secured server-to-server admin API. The browser never calls the cockpit.
- The cockpit is the source of truth for notices, settings and integration status. OS stores nothing about it
  except audit-log lines.
- The cockpit caches its own settings and keeps working when OS is down. It never calls OS, least of all at
  page-render time.
- No integration keys (Quinbook, L1nda, Voys, Telegram, Make) in OS. They stay in the cockpit's Vercel env.
  OS only sees status and a sanitized last-error text.

---

## Part A. Admin API contract (cockpit implements, OS calls)

### A.1 Base

- Base URL: `${HOST_COCKPIT_BASE_URL}/api/admin/v1` (for example `https://cockpit.sherlocked.nl/api/admin/v1`).
- HTTPS only. JSON only: requests with a body send `Content-Type: application/json`, every response is JSON.
- All timestamps are ISO 8601 UTC strings (`2026-12-08T14:03:00.000Z`).
- The IP whitelist of the cockpit does NOT apply to `/api/admin/*`: OS runs on Vercel with changing IPs.
  These routes are protected by the signature below instead.
- Responses carry `Cache-Control: no-store`.

### A.2 Authentication: HMAC-signed requests with timestamp

One shared secret, `HOST_COCKPIT_ADMIN_SECRET`, at least 32 random bytes (64 hex characters), set in both
Vercel projects. It never goes to the browser, git or chat.

Every request carries:

| Header | Value |
|---|---|
| `X-Cockpit-Timestamp` | Unix time in seconds, as a decimal string |
| `X-Cockpit-Actor` | E-mail of the OS user who caused the call (lowercase), for the cockpit's own log |
| `X-Cockpit-Signature` | `v1=` followed by the lowercase hex HMAC-SHA256 described below |
| `Idempotency-Key` | Required on `PUT` and `DELETE`: a UUID v4, one per user action |

Canonical string (fields joined by a single `\n`, no trailing newline):

```
v1
<timestamp>
<METHOD uppercase>
<path including query string, exactly as sent, e.g. /api/admin/v1/notices?status=active>
<actor>
<sha256 hex of the raw request body; for an empty body the sha256 of the empty string>
```

`signature = hex(HMAC_SHA256(secret, canonical))`.

The cockpit must:

1. Reject when any header is missing or malformed: `401 unauthorized`.
2. Reject when `|now - timestamp| > 300` seconds: `401 stale_timestamp`.
3. Recompute the signature over the raw body bytes and compare in constant time
   (`crypto.timingSafeEqual`): mismatch is `401 unauthorized`.
4. Optional but recommended: remember accepted signatures for 10 minutes and reject a repeat
   (`401 replayed`), so a captured GET cannot be replayed inside the window.

Secret rotation: the cockpit may accept a second secret `HOST_COCKPIT_ADMIN_SECRET_NEXT` during a rotation.
OS always signs with exactly one secret.

The reference implementation of signing and verifying is `src/lib/host-cockpit/sign.ts` in this repo
(plain `node:crypto`, no dependencies); the cockpit may copy it verbatim.

### A.3 Idempotency

- `PUT` and `DELETE` require `Idempotency-Key`. Missing: `400 bad_request`.
- The cockpit stores `(key -> status, response body, sha256 of request body)` for 24 hours.
- Same key, same body: return the stored response again, do not apply twice.
- Same key, different body: `409 idempotency_conflict`.
- `DELETE` of an already deleted notice is a success (`200`, same body), so a retry after a timeout is safe
  even without the stored key.
- OS reuses the same key when it retries one user action, and makes a new key per new user action.

### A.4 Errors

Every non-2xx response has this body:

```json
{ "error": { "code": "version_conflict", "message": "Settings changed since version 7.", "details": {} } }
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `bad_request` | Malformed JSON, missing `Idempotency-Key`, unknown query values |
| 401 | `unauthorized`, `stale_timestamp`, `replayed` | Signature checks (A.2) |
| 404 | `not_found` | Unknown notice id |
| 409 | `version_conflict` | `PUT /settings` with an old `version`; `details.current` holds the current settings response (A.6) |
| 409 | `idempotency_conflict` | Key reused with another body |
| 422 | `validation_failed` | `details.errors: [{ "path": "ipWhitelist[2].ip", "message": "Not a valid IPv4 or IPv6 address" }]` |
| 429 | `rate_limited` | More than 60 requests per minute; `Retry-After` header in seconds |
| 500 | `internal` | Anything else. The message must not contain secrets or stack traces |

`message` is shown to OS admins as is, so it is short, English, and free of secrets.

### A.5 Notices

A notice is a live message from the Telegram bot shown on the cockpit.

```json
{
  "id": "ntc_01JF3K6Q7X",
  "text": "The Vault: lock 3 sticks, use the spare key.",
  "rooms": ["vault"],
  "postedBy": { "telegramUserId": 123456789, "name": "Sanne" },
  "postedAt": "2026-12-08T13:10:00.000Z",
  "expiresAt": "2026-12-09T05:00:00.000Z",
  "status": "active",
  "deletedAt": null,
  "deletedBy": null
}
```

- `rooms`: room ids (see A.6 `rooms`). Empty array = shown for all rooms.
- `expiresAt`: may be `null` (no expiry).
- `status`: `active` | `expired` | `deleted`.
- `deletedBy`: the `X-Cockpit-Actor` e-mail when deleted from OS, or `"telegram:<id>"` when the poster removed it.

**`GET /notices?status=active|all&limit=<1..200>`** (defaults `status=active`, `limit=50`), newest first.

```json
{ "notices": [ /* notice objects */ ], "fetchedAt": "2026-12-08T14:03:00.000Z" }
```

**`DELETE /notices/{id}`** (requires `Idempotency-Key`). Soft delete: the cockpit stops showing it at once
(next render or poll). Response `200`:

```json
{ "notice": { /* notice object with status "deleted", deletedAt and deletedBy filled */ } }
```

`404 not_found` for an unknown id.

### A.6 Settings (whitelist and poster lists), with optimistic locking

One settings document with one integer `version`. Every successful write increments it by 1.

**`GET /settings`**

```json
{
  "version": 7,
  "updatedAt": "2026-12-08T12:00:00.000Z",
  "updatedBy": "rik@sherlocked.nl",
  "settings": {
    "ipWhitelist": [
      { "ip": "203.0.113.10", "label": "Beurs router" },
      { "ip": "2001:db8::10", "label": "Beurs router IPv6" }
    ],
    "posters": [
      { "telegramUserId": 123456789, "name": "Sanne", "role": "captain", "rooms": ["vault", "architect"] },
      { "telegramUserId": 987654321, "name": "Customer service", "role": "customer_service", "rooms": [] },
      { "telegramUserId": 555000111, "name": "Victor", "role": "management", "rooms": [] }
    ]
  },
  "rooms": [
    { "id": "vault", "name": "The Vault" },
    { "id": "architect", "name": "The Architect" },
    { "id": "alchemist", "name": "The Alchemist" },
    { "id": "brain-fog", "name": "Sherlock's Brain Fog" }
  ]
}
```

- `rooms` is the read-only room catalog the cockpit knows; OS uses it for pickers and labels and never sends it back.
- `ipWhitelist[].ip`: one IPv4 or IPv6 address in canonical text form. No CIDR ranges in v1. `label`: free text,
  max 60 characters, may be empty.
- **No longer used for access since 2026-12-20 (Rik: the group is the access).** Every human member of the Telegram group may post for every room and for all rooms; the cockpit still stores and returns `posters` but does not read it to decide who may post. Do not build new OS screens on it.
- `posters[].role`: `captain` | `customer_service` | `management`.
- `posters[].rooms`: for `captain` at least one known room id; for the other roles always `[]` (they post for all rooms).
- `posters[].telegramUserId`: positive integer, unique in the list. `name`: 1 to 60 characters.

**`PUT /settings`** (requires `Idempotency-Key`). Full replacement of `settings`, guarded by the version the
admin started from:

```json
{ "version": 7, "settings": { "ipWhitelist": [ ... ], "posters": [ ... ] } }
```

- `version` differs from the current one: `409 version_conflict`, `details.current` = the full `GET /settings`
  body. Nothing is written.
- Validation fails: `422 validation_failed`. The cockpit validates on its own, independent of OS:
  - `ipWhitelist` is never empty (an empty whitelist would lock out every room computer);
  - every `ip` is a valid IPv4 or IPv6 address, no duplicates;
  - poster rules above; unknown room ids rejected.
- Success: `200` with the new `GET /settings` body (`version` is now 8).

OS edits one part at a time (whitelist or posters) but always sends both, taken from the version it loaded,
so the version check protects against lost updates from a second admin.

Cockpit caching rule: after a successful `PUT`, the cockpit persists the document in its own store (Vercel
Edge Config on the cockpit project, decided 2026-12-08, cockpit decision 13; `ALLOWED_IPS` env var is the whitelist
fallback) and the page and Telegram webhook read from that store. Nothing in the
cockpit reads from OS.

### A.7 Integration status

**`GET /integrations`**

```json
{
  "integrations": [
    {
      "id": "quinbook",
      "label": "Quinbook",
      "state": "ok",
      "lastSuccessAt": "2026-12-08T14:00:00.000Z",
      "lastErrorAt": "2026-12-07T22:15:00.000Z",
      "lastError": "HTTP 503 from bookings endpoint"
    }
  ],
  "checkedAt": "2026-12-08T14:03:00.000Z"
}
```

- `id`: `quinbook` | `l1nda` | `voys` | `telegram` | `make`. Always all five, in this order.
- `state`: `ok` | `failing` | `unknown` (never ran yet). The cockpit decides: `failing` when the latest attempt
  failed, `ok` when the latest attempt succeeded.
- `lastSuccessAt`, `lastErrorAt`, `lastError`: `null` when not applicable. `lastError` is at most 300 characters
  and must be sanitized: no keys, tokens, full URLs with query strings, or personal data of guests.
- Read-only. The cockpit computes this from its own calls; OS never triggers a check.

### A.8 Timeouts and behaviour when one side is down

- OS uses an 8 second timeout per call and does not retry `GET`s automatically. A mutating call is retried at
  most once, with the same `Idempotency-Key`, and only after a network error or a `5xx`.
- Cockpit down: the OS page shows "Cockpit unreachable" per section, with the error code; nothing breaks in OS.
- OS down: the cockpit is unaffected; only editing is unavailable.

### A.9 Notices from OS (v1.1 draft, 2026-12-09)

Status: **draft**. Built on the cockpit side (branch `stream/mvp`); OS form follows in a later stream.
Decided by Rik: OS first, Telegram second, one shared list. No hard cap per room: faults first, the rest rotate.
v1 calls keep working; v1.1 only adds fields and two methods.

**Notice object, added fields** (A.5 fields stay; `expiresAt` = `endAt`):

| Field | Type | Meaning |
|---|---|---|
| `priority` | `fault` \| `high` \| `normal` | Display order. A fault shows always; `high` and `normal` rotate (8 s each) when there are several. |
| `startAt` | ISO 8601 UTC | When it appears. Default: now. At most 30 days ahead. |
| `endAt` | ISO 8601 UTC | When it disappears. Default: `startAt` + 48 h (`fault`: + 14 days). Longer is refused, not trimmed. |
| `source` | `os` \| `telegram` | Where it came from. |
| `updatedAt`, `updatedBy` | ISO / actor e-mail, or `null` | Last edit. |
| `status` | adds `scheduled` | `startAt` is in the future. `GET /notices?status=active` leaves scheduled ones out; `status=all` includes them. |

`postedBy` is `{ "email": "<actor>" }` for OS notices and `{ "telegramUserId", "name" }` for Telegram notices.

**`POST /notices`** (requires `Idempotency-Key`). Body:

```json
{ "text": "Architect: vandaag alleen NL-spellen.", "rooms": ["architect"], "priority": "high",
  "startAt": "2026-12-10T08:00:00.000Z", "endAt": "2026-12-10T22:00:00.000Z" }
```

- `text` required, 1 to 200 characters (whitespace collapsed). `rooms`: `[]` or omitted = all rooms; otherwise known room ids.
- `priority` default `normal`. `startAt`, `endAt` optional (defaults above). `source` is set to `os` by the cockpit.
- `201` with `{ "notice": { ... } }`. `422 validation_failed` with `details.errors[]` (same shape as A.4).

**`PATCH /notices/{id}`** (requires `Idempotency-Key`). Any subset of `text`, `rooms`, `priority`, `startAt`, `endAt`;
other fields are `422`. Missing fields keep their value. If a priority change makes the current end too far away
(fault to normal), the end moves to `startAt` + 48 h. `200` with `{ "notice": { ... } }`. `404 not_found` for an unknown id,
`409 not_editable` for a deleted notice.

**Content rules** stay with the poster: no customer data in notices. The cockpit escapes all text on screen.

### A.10 Settings: admin e-mails for the blocked page (v1.1 draft, 2026-12-09)

Status: **draft**, cockpit side built. Lets OS sync its admin list to the cockpit; OS login itself is unchanged.
Both fields are optional in `PUT /settings`: omitted = keep the current value. `GET /settings` always returns them.

| Field | Type | Meaning |
|---|---|---|
| `settings.adminEmails` | string[] | Lowercased e-mail addresses that get a one-time admin link from the blocked page. Empty = cockpit falls back to env `ADMIN_EMAILS`. |
| `settings.allowedMailDomains` | string[] | Mail from the blocked page only goes to these domains (exact match after lowercasing, no subdomains). Empty = cockpit default `["sherlocked.nl"]` (Rik, 2026-12-09). Applies to admins too. |

Validation: valid addresses/domains, no duplicate addresses; errors as in A.4 (`adminEmails[0]` etc.).

How the cockpit uses them (for reference): the blocked page asks "Ben je admin?". An address outside the allowed
domains gets no mail and a direct answer on screen ("Vul een @sherlocked.nl-adres in..."). Every allowed address
gets the same neutral answer. An admin address gets a single-use link (15 minutes) that gives that browser 12 hours of access and
never changes the whitelist; any other address gets a short "ask an admin" mail without links or names.
Rate limits: 3 per address per hour, 10 per IP per hour, 200 per day.

### A.11 Settings: Telegram contacts for host messages (v1.1 draft, 2026-12-09)

Status: **draft**, cockpit side built. Approved by Rik: on a room page, a host's name can be clicked to send them a
short message via the hostdesk bot.

| Field | Type | Meaning |
|---|---|---|
| `settings.hostContacts` | `{ l1ndaEmployeeId: int, telegramUserId: int, name: string }[]` | Links a L1nda employee to a Telegram account. Only hosts in this list get a clickable name. Omitted in PUT = keep current. |

Validation: positive integers, no duplicate employee, name 1 to 60 characters; errors as in A.4 (`hostContacts[0].telegramUserId`).
A host must open the bot once (Start); otherwise Telegram refuses and the cockpit says so on screen.
Messages carry the room computer they came from; limits 20 per IP per hour and 6 per host per 10 minutes; no phone numbers,
e-mail addresses or links. `GET /integrations` reports the bot as `telegram`.

### A.12 Settings: host shift roster from OS (v1.1 draft, 2026-12-09)

Status: **draft**, cockpit side built. Sherlocked OS is the source of truth for the shift profiles (Settings,
Beurs & hosts, namespace `venue`). Rik: the Turbo days change on 1 January, so the cockpit must follow OS.
The cockpit does not call OS; OS pushes the roster with `PUT /settings` whenever it changes (and once now).

| Field | Type | Meaning |
|---|---|---|
| `settings.venue` | `{ shiftProfiles: [{ id, name, starts: ["HH:MM", ...] }], roster: { "<iEvent>": { name, days: [7 profile ids, Monday first] } } }` | Same shape as OS's `VenueSettings` (`src/lib/shifts.ts`). Omitted in PUT = keep current; `null` = use the cockpit default. |

Validation: unique profile ids, `starts` strictly ascending `HH:MM`, roster keys are Quinbook event ids, seven known
profile ids per room. Until OS pushes, the cockpit uses OS's default (Turbo on Saturday and Sunday for Vault,
Architect and Alchemist; Brain Fog single). On a Turbo day the room page shows a Turbo label, "Turbo host now",
and for Vault and Architect the resetter from the L1nda "Reset Shifts" layer.

---

## Part B. OS-side plan

### B.1 Access matrix

New module in `src/lib/access-model.ts`:

| Field | Value |
|---|---|
| `id` | `host_cockpit` |
| `label` | `Host Cockpit` |
| `href` | `/host-cockpit` |
| `canEdit` | `true` |
| `risky` | `true` (a whitelist change can lock out the room computers, so granting Change needs the explicit tick) |
| View | Sees the live notices on the cockpit and the status of its integrations. |
| Change | Deletes notices and edits the IP whitelist and who may post. A wrong IP locks the room computers out. |

- Admins (Marcello, Victor, Ella, Rik) have everything, as for every module (`FULL_ACCESS`).
- Users without a stored matrix (legacy members) get `none` for this module, not `view`: the cockpit shows
  staff names and Telegram ids, so it is opt-in per person. Existing modules keep their legacy behaviour.
- The nav item stops being admin-only; it follows the matrix like the other modules.

### B.2 Page `/host-cockpit`

- Access `none` (or no session rights): the existing "Coming soon" placeholder, unchanged. (The nav hides the
  item for them, as before.)
- Access `view` or `edit`, but `HOST_COCKPIT_BASE_URL` or `HOST_COCKPIT_ADMIN_SECRET` not set: a short
  "Not connected yet" card.
- Otherwise four sections, loaded server-side in parallel; each section shows its own error card if its call fails:
  1. **Live notices**: table with posted time (Amsterdam), rooms, poster, text, expiry. `edit`: a Delete button
     per row with a confirm step.
  2. **Integrations**: five status cards: name, ok / failing / unknown badge, last success, last error time and text.
  3. **Who may post**: table of posters (name, Telegram user id, role, rooms). `edit`: add, edit, remove rows,
     one Save button.
  4. **IP whitelist**: table (IP, label), the admin's own current IP is marked "your IP". `edit`: add, edit,
     remove rows, one Save button. Removing the admin's own IP shows a warning and needs an explicit tick.
- `view` users see the same data without controls, plus the "View only" badge used elsewhere.

### B.3 Server actions (`src/app/(portal)/host-cockpit/actions.ts`)

All three: `requireSession()`, then `can(email, "host_cockpit", "edit")`; otherwise return
`{ ok: false, error: "View only: you cannot change the Host Cockpit." }` and call nothing.

| Action | Input | Does |
|---|---|---|
| `deleteCockpitNotice` | `id` | `DELETE /notices/{id}` |
| `saveCockpitWhitelist` | `version`, `entries[]`, `confirmOwnIpRemoval` | Validate, own-IP check, `PUT /settings` with the loaded version, posters taken from the same loaded version |
| `saveCockpitPosters` | `version`, `posters[]` | Validate, `PUT /settings` with the loaded version, whitelist from the same loaded version |

For the two saves, the form posts the `version` and the untouched other half it loaded, as JSON. A
`409 version_conflict` returns "Someone else changed the cockpit settings. Reload the page and try again."
and writes nothing.

### B.4 Validation in OS (before the cockpit validates again)

- IP: `node:net` `isIP()` must return 4 or 6; stored in canonical form (lowercase IPv6). Duplicates rejected.
- Whitelist can never be empty.
- Own IP: the admin's IP comes from `x-forwarded-for` (first entry) on Vercel. If it is in the current whitelist
  and not in the new one, the save is refused unless `confirmOwnIpRemoval` is ticked. Note: this is the IP the
  admin uses for OS right now. If the admin is at the Beurs, that is usually the room computers' IP too.
- Posters: Telegram user id a positive integer, unique; name 1 to 60 characters; captain needs at least one
  room from the catalog; other roles get `rooms: []`.
- Label max 60 characters.

### B.5 Audit log

New `AuditAction` values (the column is plain `text`, so no migration):

| Action | Detail |
|---|---|
| `cockpit.notice.delete` | `{ id, text, rooms, postedBy }` (snapshot of what was removed) |
| `cockpit.whitelist.update` | `{ fromVersion, toVersion, added: [ip], removed: [ip], relabeled: [ip], ownIpRemoved: boolean }` |
| `cockpit.posters.update` | `{ fromVersion, toVersion, added: [id], removed: [id], changed: [id] }` |

Only successful changes are logged, with the OS user as actor. Reading is not logged.

### B.6 Environment variables in OS

| Name | Where | Notes |
|---|---|---|
| `HOST_COCKPIT_BASE_URL` | OS Vercel (Production, Preview) | e.g. `https://cockpit.sherlocked.nl`, no trailing slash |
| `HOST_COCKPIT_ADMIN_SECRET` | OS Vercel and cockpit Vercel, same value | 64 hex chars; generate with `openssl rand -hex 32` |
| `HOST_COCKPIT_MOCK` | local dev only | `1` = use the in-memory mock cockpit when the two above are missing; ignored in production |

### B.7 Code layout

- `src/lib/host-cockpit/types.ts`: the JSON types of Part A.
- `src/lib/host-cockpit/sign.ts`: canonical string, sign, verify (shared reference for the cockpit).
- `src/lib/host-cockpit/validate.ts`: IP and poster validation, whitelist diff, own-IP check.
- `src/lib/host-cockpit/client.ts`: `CockpitClient` interface, HTTP implementation, `getCockpitClient()`.
- `src/lib/host-cockpit/mock.ts`: in-memory implementation of the same interface (tests, local dev).
- `src/app/(portal)/host-cockpit/{page.tsx,actions.ts}` and client components for the editors.

---

## Part C. Database migration

None. OS stores nothing about the cockpit: notices, settings and status live in the cockpit, the access level
goes into the existing `user_access:<email>` rows in `app_settings` (JSON, a new key is just a new property),
and the new audit actions go into the existing `text` column of `audit_log`.

---

## Needs from Rik

1. **Shared secret**: generate one (`openssl rand -hex 32`) and set it as `HOST_COCKPIT_ADMIN_SECRET` in both
   Vercel projects (OS and `sherlocked-hostcockpit`). Not via chat or git.
2. **Cockpit URL**: the production domain of the cockpit, to set as `HOST_COCKPIT_BASE_URL` in OS.
3. **Room ids**: confirm the four room ids (`vault`, `architect`, `alchemist`, `brain-fog`) or give the cockpit's own.
4. **Rights per person**: who besides the admins gets View or Change on Host Cockpit (set in Admin, Users once deployed).
5. **Deploy**: after the cockpit side implements Part A, merge and deploy OS via the manual workflow
   (no migration needed, so `migrated=true` is fine).

### A.13 Settings: official game length per room (v1.1 draft, 2026-12-09)

Status: **draft**. Unknown keys inside `settings` are ignored (dropped, not stored); the PUT still answers 200. `settings.gameMinutes` is an object of room id to whole minutes (15 to 240), for example
`{ "vault": 80, "architect": 60, "alchemist": 90, "brain-fog": 75 }`. Rooms left out keep the cockpit default
(the values above). `null` clears the setting; omitted in PUT keeps the current value. The cockpit uses it for
"now", the end time, the reset and the "(80)" in "1 h 12 left (80)". Source of truth later: Ms Adler (customer
SSoT), pushed through OS; no cockpit code change needed. Errors as in A.4, e.g. `gameMinutes.vault`.

### A.14 Settings: fixed texts from OS, house rules for notices (implemented 2026-12-09, from OS PR #30)

`PUT /settings` accepts `settings.staticTexts`, merged per key into the stored texts: keys sent replace, keys left
out keep their value, an omitted `staticTexts` keeps everything. Known keys: `noticeRules` `{ version: int >= 1,
text: 1..4000 chars }` (owned by OS), and the cockpit's own `openingMessage` `{ nl?, en? }` (max 600 each),
`language` (`nl` | `en` | null), `onCall` (max 500 or null), `captains` (room id to name, max 60). Any other key
inside `staticTexts`: 422 with path `staticTexts.<key>`; field errors e.g. `staticTexts.noticeRules.text`.
`GET /settings` and the PUT response return `settings.staticTexts` (all stored keys, `{}` when empty), so OS can
check that `noticeRules` came back as sent. The bot's `/help` (and `/regels`) send `noticeRules.text` when present,
else the built-in `HELP_TEXT`. Nothing is pinned.

**Clearing values (for the OS tab that edits `onCall` and `captains`, decision 24).** The merge is per top-level key
only; nothing is merged inside a key.

- `captains` is replaced as a whole object by whatever is sent. To clear one room's captain, send the full object
  without that room (e.g. `{ "vault": "Anna" }` removes the Architect captain). `{}` clears all captains. A `null`
  name is refused (422, path `staticTexts.captains`); so is a room key that is not a cockpit room id (`vault`,
  `architect`, `alchemist`, `brain-fog`) or a name over 60 characters. Leaving `captains` out keeps it as stored.
- `onCall`: `null` clears it (the card then shows "Not filled in yet. Managed in Sherlocked OS."); a string up to
  500 characters sets it; newlines in the string are shown as line breaks. An empty string also shows the
  placeholder. Over 500 characters or any other type: 422, path `staticTexts.onCall`.

### A.15 Game messages from OS (v1.2 draft, 2026-12-15, decision 22)

Status: **draft, cockpit side built on `stream/mvp`**. The texts on the contact modal's "Game" tab come from OS. One document
with its own integer `version`, separate from `/settings` (own Edge Config key `game_messages`, so the settings
document does not grow). The cockpit reads its stored copy at render time and never calls OS. If the document is
missing or invalid, the cockpit shows its built-in texts (the ones live today).

**Message object**

```json
{
  "id": "invite",
  "label": "Invite",
  "text": "Team, ... at {start_time} precisely and await further instructions.\nPlease confirm this message.",
  "whenText": "",
  "timing": { "type": "before_start", "minutes": 60 },
  "requires": []
}
```

| Field | Rules |
|---|---|
| `id` | 1 to 40 characters `a-z 0-9 _ -`, unique within the room. |
| `label` | 1 to 20 characters. Caption under the numbered button. |
| `text` | 1 to 1200 characters. Newlines allowed. Placeholders: `{start_time}` (booked start, HH:MM, filled in by the cockpit), `{meet_time}` (decision 35, 2026-12-16: booked start plus the offset of that room's first `after_start` message, i.e. its `minutes`, or `turboMinutes` on a Turbo day per the OS shift profile; equals `{start_time}` when the room has no `after_start` message; for the Vault 14:00 gives 14:03 on a normal day and 14:00 on a Turbo day; wraps past midnight, 23:58 + 3 gives 00:01) and `{team_codename}` (typed by the host). Any other `{...}` is left as typed (not an error). |
| `whenText` | 0 to 120 characters. The "when to send" line. Empty: the cockpit writes it from `timing` ("Send 1 hour before the start (18:00)"). When set, the cockpit shows it as is and adds the clock time for timed messages. |
| `timing.type` | `before_start` \| `after_start` \| `manual`. `manual` = reply-driven, no clock time, never marked "due". |
| `timing.minutes` | integer 0 to 600; required for `before_start` and `after_start`. |
| `timing.turboMinutes` | optional integer 0 to 600; replaces `minutes` on Turbo days (Vault: start + 3, Turbo at the start = `minutes: 3, turboMinutes: 0`). |
| `requires` | subset of `["team_codename"]`. While a required placeholder is empty the QR stays disabled. |

**`GET /game-messages`**

```json
{
  "version": 3,
  "updatedAt": "2026-12-15T10:00:00.000Z",
  "updatedBy": "rik@sherlocked.nl",
  "gameMessages": { "rooms": { "vault": [ /* messages */ ], "architect": [], "alchemist": [ /* ... */ ], "brain-fog": [] } },
  "source": "stored",
  "placeholders": ["start_time", "meet_time", "team_codename"],
  "limits": { "messagesPerRoom": 6, "textMax": 1200, "labelMax": 20, "whenTextMax": 120, "documentMaxBytes": 24000 }
}
```

- `source`: `stored` (the OS document) or `builtin` (nothing stored yet; `version` is then 0 and `gameMessages` holds the
  built-in texts, so OS can show and edit them as a starting point).
- Room keys are the cockpit room ids from A.6 (`brain-fog` with a dash). Unknown room keys are refused.

**`PUT /game-messages`** (requires `Idempotency-Key`), optimistic locking like A.6:

```json
{ "version": 3, "gameMessages": { "rooms": { "vault": [ ... ], "architect": [], "alchemist": [ ... ], "brain-fog": [] } } }
```

- Full replacement of all rooms. A room left out is stored as `[]`.
- `version` differs: `409 version_conflict` with `details.current` = the `GET` body.
- Invalid: `422 validation_failed`, `details.errors[]` with `path` like `rooms.vault[2].text`. Max 6 messages per room;
  serialized document at most 24 000 bytes.
- Success: `200` with the new `GET` body (`version` + 1). Edge Config write failure (for example the store is full):
  `503 settings_write_failed` with a plain message; the previous document stays live and is never wiped
  (retry later; nothing changed).

**Edge Config size.** The store holds one item today (`cockpit_settings`, about 2.6 KB). Vercel caps the whole store
by plan (from Vercel's limits page as known to us, not re-checked on 2026-12-15: Hobby 8 KB, Pro 64 KB,
Enterprise 512 KB). Realistic game texts are 2 to 5 KB. The 24 000 byte cap fits Pro; on Hobby a large document
would be refused by Vercel and the PUT returns 503.

### A.16 Notice detail (v1.2 draft, 2026-12-15, decision 23)

Status: **draft, cockpit side built on `stream/mvp`**. A notice may carry a detail the host sees after tapping the
notice in the yellow bar (a small modal with Close at the bottom). Text and link only; no image in this version.

**Notice object, added field** (A.5 / A.9 fields stay):

```json
"detail": { "body": "Spare key is in the red box behind the desk.", "url": "https://example.com/manual.pdf" }
```

| Field | Rules |
|---|---|
| `detail` | optional object or `null`. |
| `detail.body` | 1 to 600 characters, newlines allowed, shown as plain text. |
| `detail.url` | optional, `https://` only, at most 500 characters. Shown as its domain; opens in a new tab with `rel="noopener noreferrer"`. |

- `POST /notices` and `PATCH /notices/{id}` accept `detail`. `PATCH` with `"detail": null` removes it.
- Retention is unchanged (48 h, faults up to 14 days). Content rule unchanged: no customer data.
- Notices from Telegram have no detail.

### A.17 Who to contact (v1.2 draft, 2026-12-15, decision 25)

Status: **contract; cockpit build follows on `stream/mvp`**. Replaces the "On call" block on the room page with a
list of who is reachable for what, how and when (the "Who to contact for what" poster at the host desks).

**Where it lives.** A new key in the existing settings route: `PUT /settings` with `settings.staticTexts.contacts`.
Same merge rule as A.14: per top-level key, so `contacts` is replaced as a whole list by what is sent; leaving it out
keeps the stored list. `GET /settings` and the PUT response return it under `settings.staticTexts.contacts`
(absent when never set). `staticTexts.onCall` and `staticTexts.captains` are unchanged; `onCall` stays as an
optional free-text note under the list.

**Clearing.** `"contacts": []` clears the list (the room page then falls back to the `onCall` text, as today).
`"contacts": null` is accepted and stored as `[]`.

**Row object**

```json
{
  "topic": "Sick in the weekend",
  "name": "Alex",
  "channel": { "type": "call", "value": "+31 6 0000 0001" },
  "when": { "days": [5, 6], "from": "09:00", "to": "18:00" },
  "note": "Always call, never Telegram",
  "urgent": true,
  "url": "https://trello.com/c/example",
  "rooms": ["vault", "architect"]
}
```

| Field | Required | Rule |
|---|---|---|
| `topic` | yes | 1 to 40 characters. What it is for. |
| `name` | yes | 1 to 40 characters. Who. |
| `channel.type` | yes | `call`, `telegram` or `group`. |
| `channel.value` | yes | `call`: a phone number, 6 to 20 characters of digits, spaces, `+`, `(`, `)`, `-`, with at least 6 digits. `telegram`: a handle, `@` optional, 5 to 32 letters, digits or `_`. `group`: a group name, 1 to 60 characters. |
| `when` | no | Absent or `null` = always. Otherwise `{ days, from, to }`: `days` a non-empty list of distinct integers 0 to 6, Monday = 0 (same convention as the roster in A.12); `from` and `to` as `HH:MM` (24 h), Europe/Amsterdam time. `to` may be `24:00` (end of day). `from` equal to `to` is refused. |
| `note` | no | Up to 120 characters. |
| `urgent` | no | Boolean, default `false`. Urgent rows are listed first. |
| `url` | no | `https://` only, up to 500 characters. Opens in a new tab. |
| `rooms` | no | Distinct cockpit room ids (`vault`, `architect`, `alchemist`, `brain-fog`). Absent, `null` or `[]` = all rooms. |

Unknown fields inside a row: 422.

**Windows past midnight.** When `to` is earlier than `from` (e.g. `from: "22:00", to: "02:00"`), the window starts on
each listed day and runs into the next calendar day. Example: `days: [4]` (Friday) 22:00 to 02:00 covers Friday
22:00 until Saturday 02:00, and not Saturday 22:00. A person with two windows gets two rows.

**Limits.** At most 12 rows, and the `contacts` list at most 6000 bytes as JSON (UTF-8). Over either: 422 with path
`staticTexts.contacts`.

**Errors.** 422 `validation_failed` like the rest of `/settings`, one entry per problem, paths like
`staticTexts.contacts[2].channel.value`, `staticTexts.contacts[0].when.from`, `staticTexts.contacts` (cap or not a
list). Nothing is stored when any row fails.

**What the cockpit shows** (for OS to preview against; not part of the contract):

- Room page, block "Who to contact": only rows that apply now (weekday and time in Europe/Amsterdam, and this room),
  urgent first, then in list order, at most 4. Each line: topic, name, channel. If none applies now, one line
  saying so plus the "All contacts" link. If the list is empty, the `onCall` text as today.
- "All contacts" opens a modal with every row for this room, grouped by `name` (in order of first appearance), with
  when and note per row.
- A `call` number opens the existing contact modal (QR to call from a phone). A `telegram` handle and a `group` name
  are shown as text, no link: the room PCs have no Telegram. `url` opens in a new tab.
- The "now" filter is recomputed on every page refresh (about 5 minutes) and every minute in the browser, without
  a reload.
- Data is read from the cached settings store, never from OS at render time; if the store read fails, the last
  known list is shown.

**Trello link (decision 27).** `settings.staticTexts.contactsUrl`: a string or `null`. Must be `https://` with host
`trello.com` (so the fixed label "Open in Trello" stays true), at most 500 characters. Omitted keeps the stored value;
`null` or `""` clears it (stored as `null`). Anything else: 422 with path `staticTexts.contactsUrl`. When set, the
cockpit shows a button "Open in Trello" (new tab) next to the block title, also when the list is empty and the old
On call card is shown, and on the narrow layout. Not set: no button. The per-row `url` is unchanged.

**Privacy.** Staff names, numbers and handles are entered in OS only. Never in git, fixtures, tests, docs or demo
data (those use obviously fake values such as `+31 6 0000 0001` and "Alex"). No PIN codes in any field.
