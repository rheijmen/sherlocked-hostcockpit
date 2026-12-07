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

**Result: PARTIAL.** The key works and teams map to rooms, but the endpoint for shifts (who works when) was not found. Run 2026-12-07, GET only, key injected by the environment's proxy (never seen or stored).

| Question | What was tried | Result | Evidence |
|---|---|---|---|
| Does the key authenticate? | GET on `sherlocked.l1nda.nl` | Yes, on some endpoints. Docs and schema paths (`/openapi.json`, `/swagger/`, `/docs/`, `/redoc/`) and `/api` refuse API-key auth. | 401 `"API key authentication not allowed for this endpoint"` |
| Which endpoints answer? | Probed about 60 likely paths under `/api/` | `employees/`, `teams/`, `functions/`, `affiliates/`, `shift_types/` return 200. Paths without a trailing slash, and every shift, schedule, roster, event or request path tried, return 404. | 200 / 404 |
| Do teams map to rooms? | `GET /api/teams/` | Yes: Alchemist, Vault, Architect, Sherlock's Brain Fog, plus Reset Shifts. Good basis for "who hosts which room". | 5 teams |
| Who hosts which room when? | Shift and roster paths, with and without date params | **Not found.** `shift_types/` lists only the types ("Geen diensttype", "Vakantie"), not planned shifts. | 404 on all |
| Open shift requests? | `shift_requests`, `open_shifts`, `requests` and variants | Not found. | 404 |
| Is the key read-only? | Not tested (no write calls, by rule) | Unknown. | |

### Privacy flag
`/api/employees/` returns the full staff record for 79 people: home address, private phone and email, place of birth, gender and contract details. The cockpit needs only a first name per shift. Ask L1nda whether the key can be limited to roster data; if not, the cockpit server must drop everything but first name and team before anything is cached or shown. No employee data was written to disk beyond a temporary file that was deleted straight away.

### Next step
Ask Marcello or L1nda support for the API documentation, or the exact path for planned shifts by date (and shift requests). The docs path exists on the instance but needs a logged-in session, so someone with an L1nda admin login can open `https://sherlocked.l1nda.nl/docs/` or `/swagger/` in a browser and share the shifts endpoint.
