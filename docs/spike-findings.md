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

## Test 3: L1nda API (key "hostdeskcockpit")

Date: 2026-12-07. Status: **PASS for the roster (who hosts which room when). Shift requests: no endpoint exists. Read-only key: NOT guaranteed.**

Base URL: `https://sherlocked.l1nda.nl/api/` (Django-style; the root `/api/` itself is 404, and an unauthenticated call redirects to a login page).
Auth header: `Authorization: ApiKey <token>` (not Bearer). Source: L1nda's own partial API notes.

| Question | What was tried | Result | Evidence |
|---|---|---|---|
| Can we reach and auth? | GET with `ApiKey` header | Yes. With a Bearer header the same call returned 401 "Token is invalid". | 200 vs 401 |
| Which teams/rooms exist? | `GET /api/layers/` | 10 roster layers. Room-like layers: Alchemist (pk 12), Architect (47), Vault (48), Parlay (50), Sherlock's Brain Fog (52), Reset Shifts (51). Others: Agenda, Beschikbaar, Onbeschikbaar, Holidays. | 200, 10 items |
| Same via teams? | `GET /api/teams/` | Also lists Alchemist, Vault, Architect, Reset Shifts (different ids than layers). | 200 |
| Shift types | `GET /api/shift_types/` | Only 2 active types: "Geen diensttype" (PROD) and "Vakantie" (HOLIDAY). Wrapped as `{details,status,data}`. | 200 |
| Locations | `GET /api/affiliates/` | 1 affiliate: Sherlocked (id 1). | 200 |
| Employees | `GET /api/employees/` | 79 records. Fields include date and place of birth, home address, email, two phone numbers, gender, badge number, contract ids. | 200, 79 items |
| Who hosts which room when? | Guessed about 30 plausible GET paths (shifts, schedule, roster, planning, clock_times, events, agenda, calendar, open_shifts, shift_swaps and similar) | **None exist (all 404).** The real path is not known; guessing is not a method. | 404 each |
| Shift requests / open shifts | Same guessing | Not found. | 404 each |
| Is the key read-only? | `OPTIONS /api/layers/` | That endpoint allows only GET, HEAD, OPTIONS. **Not proven for the key.** L1nda's notes describe POST and PUT for employees and contracts, so the key may be able to write. No write call was tried (read-only rule). | Allow header |

### Things to know
1. **Privacy.** The employees endpoint returns far more personal data than the cockpit needs (birth data, home address, contact details). The cockpit must read only what it shows (name, team) and must never store or log the rest. Ask L1nda whether the key can be limited to fewer fields or to non-personal endpoints.
2. **Layers are the rooms.** If a roster endpoint takes a layer id (L1nda's notes say the layer id is needed for other calls such as clock times), the room mapping is already there.
3. Raw responses were kept out of git (scratchpad only).

### Not proven yet
- Which endpoint returns planned shifts per day and layer. Need the rest of L1nda's API documentation (the notes we have cover only shift_types, employees, layers, affiliates).
- Open shift requests.
- Whether the key is read-only.

### Next
Ask L1nda support (or Marcello) for the full endpoint list, specifically: planned shifts per day and layer, open shift requests or swaps, and whether the key can be restricted to GET only.

### Update: schema received (2026-12-07)

Marcello's admin login gave us the OpenAPI schema (`/public_api/schema/`; it refuses API-key auth, so only a logged-in admin can fetch it). The file is not committed. The schema lists 28 paths. My earlier guesses all failed because the roster lives under **metrics**, not under a shifts path.

| Question | What was tried | Result | Evidence |
|---|---|---|---|
| Who hosts which room when? | `GET /api/metrics/layers/{layer_id}/employees/?from=D&to=D&include_shifts=true` per room layer | **PASS.** Returns per employee the shifts with `datetime_from`, `datetime_to`, `layer.name`, `shift_type`, `confirmed`, `remarks`, plus the employee's first and last name. `from` and `to` are required, max range 31 days. Local time, no offset. | 200, about 1.2 s per call |
| Full refresh cost | 6 room layers, today and tomorrow | About 3.9 s in total, sequential. Fine for a 5-minute poll. | timed |
| Does it match rooms? | 7 and 8 Dec | Alchemist 4 shifts, Architect 3, Vault 4, Parlay, Brain Fog and Reset Shifts 0 (nothing planned in those layers on those days). Shifts overlap within a room (for example 13:15 to 16:00 then 15:45 to 22:00 in The Vault), so "host now" needs a rule for handover overlap. | counts |
| Open shift requests | Searched all 28 paths | **None.** No shift-request or open-shift endpoint exists in the public API. Phase 2 stays as planned unless L1nda adds one. | schema |
| Is the key read-only? | Read the schema | **No guarantee.** The schema has POST/PUT/DELETE on employees, contracts, clockings and revenues, and the notes say these exist. The key was only ever used with GET here. Ask L1nda whether the key can be restricted to GET. | schema |

### Things to know (update)
1. **The metrics response carries cost data** (planned and realized cost per shift and per employee, contract name). The cockpit must discard everything except first name, room and times. Never log or store the raw response.
2. **Surname and contract data arrive too.** Show first name only.
3. **`platform` filter** defaults to l1nda, youngones and temper together. Fine for now; set `platform=l1nda` if Temper shifts should not appear (to be confirmed with Marcello).
4. **Many shifts are not hosting.** Reset Shifts, Agenda and the availability layers are separate layers; only the room layers should drive the "who is hosting" element.
5. **Saturday turbo reset** comes from the Reset Shifts layer (pk 51); it was empty on the days tested.

### Decision input for Rik (decision 2, roster source)
L1nda API works for the roster. The calendar-feed fallback is not needed. Shift requests move to phase 2 because no endpoint exists.

### Still not proven
- Whether the key can be made read-only.
- A day with Reset Shifts, Parlay or Brain Fog shifts (all empty on the two days tested).
- Behaviour around midnight (a shift ending at 00:00 shows as the next day's date).
