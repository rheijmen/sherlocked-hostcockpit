# Spike findings

Read-only calls only. Run 2026-12-07 against the live Quinbook 26 API (api3.quinbook.com), using the service credentials from environment variables. No customer data is recorded here.

## Test 1: Quinbook 26, bookings per room per day

**Result: PASS.** Two independent routes work and agree with each other. Open points are listed below.

| Question | What was tried | Result | Evidence |
|---|---|---|---|
| Can we auth? | `POST /v1/auth/token`, client_credentials | Yes. Token valid 1800 s (30 min), so cache and refresh. | HTTP 200 |
| How do we list the rooms? | `GET /v1/event` | 6 events: Brain Fog (21097), Parlay-1 (21022), Time Crimes (21010), The Alchemist (14287), The Architect (12943), The Vault (12770). Note `/v1/events` is 404; the singular path is the working one. | 200, array of 6 |
| Route A: slots for a day | `GET /v1/slots/calendar/{date}?iEvent={id}` (one call per room) | Works. Returns `slots[]` with `type` = booking, mask (empty slot template) or block (manual block). A booking carries start/end, order id, seats taken, language (in the `attributes` JSON), paid/total, customer first name and a slot-level `internalInfo`. Customer phone is null here. | 6 calls, about 1.2 s each, 1.8 s in parallel |
| Route B: orders by play date | `GET /v2/order?datefield=serviceAt&datefrom=D&dateto=D&sort=service_at&direction=asc&limit=100` | Works. **The plan said the orders list has no play-date filter; the Swagger spec and the live call show it does** (`datefield=serviceAt`). Each order has `orderItems` with `iEvent`/`eventName`, so rows map to rooms. Customer phone (`phone1`) is present. | 1 call, about 4.5 to 5 s, up to 100 per page |
| Do the routes agree? | Compared 7 Dec per room | Yes. 12 orders = 11 booking orders in the slot route + 1 shop-type order. Rooms with no bookings (Time Crimes, Parlay-1, Brain Fog on 7 Dec) are empty on both routes. | counts matched |
| Correct room and order? | Looked at 8 days (7 to 14 Dec) | Per-room counts are consistent between routes; slot times come out in order from `sort=service_at`. | 113 orders, all status 9 |
| Next day's first games? | Slot route for 8 Dec, orders route for 8 Dec | Works; one call per day. | |
| Cost of one refresh | Timed | Slot route: 6 calls, about 1.8 s in parallel (about 7 s sequential). Orders route: 1 call, about 5 s for two days. Both are far inside a 5-minute poll and the 10 req/s limit. | |

### Things the plan did not expect
1. **One order can hold games in two rooms.** One order on 7 Dec has items in both The Alchemist (6 players) and The Vault (7 players) at the same time. The cockpit must make one row per order item, not per order, and show the same name and phone in both rooms.
2. **Saturday has more than 6 games per room.** On 12 Dec: Architect 8, Vault 7, Alchemist 7, Brain Fog 3. The plan assumed up to 4 (6 on turbo days). The layout must handle at least 8.
3. **Orders without a room.** Some orders have an item with no event (shop or voucher items, 1 seat). These must be skipped or shown separately, not as a booking.
4. **Block slots exist** (type `block`, for example The Alchemist at 20:00 and 22:00, language de, with an internal note). They are not orders, so only the slot route shows them. Ask Marcello whether hosts need to see them.
5. **Language and internal note live in different places.** Language is in the slot `attributes` JSON (slot route); the note shows up as `internalInfo` on slot and customer. The orders list does not show the note. Test 2 must settle which call gives the note (probably `GET /v2/order/{id}`).

### Not proven yet
- Cancelled orders: only status 9 (completed) appeared in 8 days. Not known whether cancelled orders are excluded by default or there were none. Check with an explicit `status` filter before relying on it.
- An order whose items are on different days or times: `serviceAt` is one value per order. Not seen in this data.
- Day boundary and time zone: slot times are local Amsterdam time without offset; the date I passed was Amsterdam local. Check a booking after 22:00.
- More than 100 orders in one day: `limit` max is 100, so paginate with `offset` (Saturday was 25).
- Re-run after any Quinbook update (as the plan says).

### Recommendation
Use the **orders route as the main source** (one call per refresh, includes phone, whole order, links to the order). Use the **slot route only if** we also want empty slots or block slots. Keep both inside the single Quinbook client module. Next: test 2 (row contents, note, payment state).

## Test 2: Quinbook row contents

**Result: NOT RUN (blocked).** Second session, 2026-12-07 about 22:45 UTC.

| Question | What was tried | Result | Evidence |
|---|---|---|---|
| Can we reach the API? | GET/POST to `api3.quinbook.com` | First blocked by the cloud environment's network policy (only `quinbook.com` was allowed, not the `api3` subdomain). `api3.quinbook.com` is now added to the environment. | proxy 403, then reachable |
| Can we auth? | `POST /v1/auth/token`, client_credentials, form body; also JSON body and HTTP basic | Rejected on all three. The same call worked at 21:18 UTC the same day. Values in the environment have no stray characters. | HTTP 400 `"Invalid Credentials / Inactive user"` |

Likely cause: the service account was deactivated or its secret rotated after test 1, or the environment holds a different secret than the one used for test 1. Needs Rik or the Quinbook admin to check the service account. No other call was made.

## Test 3: L1nda API with key "hostdeskcockpit"

**Result: PASS for "who hosts which room when". Open shift requests: not available.** Run 2026-12-07, GET only, key injected by the environment's proxy (never seen or stored). Spec: `docs/vendor/l1nda-public-api.yaml` (L1NDA Public API 1.0.0, supplied by Rik).

| Question | What was tried | Result | Evidence |
|---|---|---|---|
| Does the key authenticate? | GET on `sherlocked.l1nda.nl`, header `Authorization: ApiKey <key>` | Yes. Docs and schema paths (`/docs/`, `/swagger/`, `/openapi.json`) refuse API-key auth; not needed now that we have the spec. | 200 on API paths, 401 on docs |
| How do rooms map? | `GET /api/layers/` and `/api/teams/` | Rooms are **layers**: Alchemist, Architect, Vault, Parlay, Reset Shifts, Sherlock's Brain Fog (plus Agenda, Beschikbaar, Onbeschikbaar, Holidays, which are not rooms). Teams exist too but are groups of people, not rooms. | 10 layers, 5 teams |
| Who hosts which room when? | `GET /api/metrics/layers/{layer_id}/employees/?from=D&to=D&include_shifts=true` per room layer | **Works.** Each shift has `date`, `datetime_from`, `datetime_to` (local time, no offset), `layer`, `remarks`, `confirmed`, plus the employee's first, middle and last name. 7 days: 45 shifts, all unique, none from another layer. About 0.5 to 2 s per call; 6 calls per refresh. Max range 31 days. | 200 x6 |
| Team route instead? | `GET /api/metrics/teams/{team_id}/employees/?include_shifts=true` | **Do not use for rooms.** It returns all shifts of the team's members, including other layers (e.g. Reset Shifts), and 3 of 51 shifts appeared under two teams. | 51 rows, 45 unique |
| Open shift requests? | Read the spec | **Not in the public API.** No endpoint for shift requests, swaps or open shifts. Moves to phase 2 or stays out. | spec has 27 GET paths, none for requests |
| Is the key read-only? | Read the spec (no write calls made, by rule) | **Probably not.** The spec has write endpoints: `POST /api/clockings/`, `POST/PUT /api/employees/`, `PUT/DELETE /api/contract/{id}/`, `POST /api/revenues/` and more. Whether this key is allowed to use them is unknown. Ask L1nda for a read-only key or a scope limited to metrics and layers. | 9 write operations in spec |

### Things the plan did not expect
1. Shift times can run past midnight (`datetime_to` next day 00:00). The cockpit must group by `date`, not by the end time.
2. All 45 shifts this week have `confirmed: false` and type "Productief / Geen diensttype". Ask Marcello whether "confirmed" means anything in their workflow; do not filter on it.
3. The shift rows also carry cost fields (`realized_cost`, `planned_cost`). The cockpit must drop them (no revenue or cost on screen).

### Privacy flag
`/api/employees/` returns the full staff record for 79 people: home address, private phone and email, place of birth, gender and contract details. The cockpit does not need that endpoint at all: the layer-metrics call already gives the first name per shift. The server must keep only first name, room, start and end, and drop the rest before caching or showing. Combined with the write endpoints above, this key is far more powerful than the cockpit needs; ask L1nda to narrow it.

### Recommendation
Roster source (decision 2): **L1nda API**, via the layer-metrics call, one call per room per refresh (or once every 15 to 30 minutes; rosters change less often than bookings). No calendar feed needed. Shift requests are not available by API.

### Extra notes from a second run (2026-12-07)
- A second check of the six room layers for 7 and 8 Dec found Alchemist 4, Architect 3 and Vault 4 shifts; Parlay, Brain Fog and Reset Shifts had none on those days. Six calls took about 3.9 s in total, sequentially.
- **Shifts overlap within a room** (for example 13:15 to 16:00 then 15:45 to 22:00 in The Vault). "Host now" needs a rule for the handover overlap.
- The `platform` query parameter defaults to l1nda, youngones and temper together. Confirm with Marcello whether Temper shifts should show; set `platform=l1nda` if not.
- Not tested: a day with Reset Shifts, Parlay or Brain Fog shifts, and behaviour around midnight.

### Design note: restricting the L1nda key ourselves
L1nda keys have no scopes, so the restriction has to be ours. Plan for the build phase: one server-side module with a hard allowlist of GET calls (`/api/layers/` and the layer-metrics call for the room layers only); no POST, PUT or DELETE possible in code; the key lives only as a secret in the cockpit's own Vercel project; the page never talks to L1nda, only to our server (behind the IP whitelist and admin login); the server keeps only first name, room, start and end in memory and drops everything else, never logging raw responses. This protects against mistakes and misuse through the cockpit; it does not protect if the key itself leaks, so ask L1nda for a GET-only or narrower key as well.

