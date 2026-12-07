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
- ~~Cancelled orders~~ Settled in test 2: the default query leaves out status 8 (refunded/cancelled); see below.
- An order whose items are on different days or times: `serviceAt` is one value per order. Not seen in this data.
- Day boundary and time zone: slot times are local Amsterdam time without offset; the date I passed was Amsterdam local. Check a booking after 22:00.
- More than 100 orders in one day: `limit` max is 100, so paginate with `offset` (Saturday was 25).
- Re-run after any Quinbook update (as the plan says).

### Recommendation
Use the **orders route as the main source** (one call per refresh, includes phone, whole order, links to the order). Use the **slot route only if** we also want empty slots or block slots. Keep both inside the single Quinbook client module. Next: test 2 (row contents, note, payment state).

## Test 2: Quinbook 26, row contents

**Result: PARTIAL PASS.** Name, phone, players, language, note and payment state can all be read. The order link cannot be derived from the API and needs one example from Marcello.

Run 2026-12-07, read-only: 24 order details (7 and 8 Dec) plus 30 days of order lists (288 orders).

| Field | Where it comes from | Result |
|---|---|---|
| Name | Order list or detail, `customer.firstName` | Yes |
| Phone | `customer.phone1` | Yes, present on all 24 detail orders and in the list |
| Players | Order item `quantity` (the room item only) | Yes, matches seats in the slot route |
| Language of the game | Order item `attributes` JSON, key `language` | Yes. Do **not** use `customer.language`: it differs (for example nl customer, en game) |
| Internal note | `GET /v2/order/{id}` field `internalInfo` (order level) | Yes, but **not in the list**, so one detail call per order is needed |
| Payment state | Detail `total`, `totalPayed`, `unpaid`, `payments[]` | Yes, see below |
| Order link | Not in the API | **Not proven.** Need the URL pattern of an order in the Quinbook backend |

### Internal note: what it looks like in real data
- Only 3 of 24 orders had a note. **All three were written by the booking portal, not by hand**, for example "Players added by the customer (...), EUR 10 paid extra", "Booking rescheduled by the customer (...)" and a per-room line like "The Alchemist: Please use <number>. The Vault: Please use <number>." ending in a timestamp and "via booking.sherlocked.nl".
- No handwritten host note appeared in this sample, so the format of hand-typed notes (and whether the SMS automation adds structure) is **not seen yet**. Show the raw note, as the rules say.
- A note belongs to the **order**, not to a room. For a two-room order it can contain a line per room, so show the whole note in each room or split on the room name (only if the format is reliable).
- Notes contain HTML entities (for example `&#183;`), so decode before display.

### Payment state
- **Use the detail, not the list.** The list always shows `totalPayed` = 0 (278 of 288 orders look "deviating" if you trust it). The detail has the right value (0 of 24 mismatch).
- The one real deviation in 30 days: status 4, `unpaid` = true, total 249, totalPayed 229, so 20 left to pay. The remainder is `total - totalPayed`, and the list's `unpaid` flag and `status` 4 flag it in one list call.
- `payments[]` is noisy (failed attempts such as `requires_payment_method` next to the `succeeded` one); do not sum it. Extra payments show up as `transfer` or `sumup` entries and are included in `totalPayed`.
- An order with `serviceAt` = null in the detail still appears in the date-filtered list. Take the time from the item `slotStart` in the detail.

### Closes the open point from test 1: cancelled orders
The default list query returns status 9 plus unpaid orders only. Status 8 (refunded/cancelled, 26 orders in 30 days, `cancelled` = true) is **not** in it, so cancelled bookings do not show up. Still check once after a cancel-and-credit case, because a credit voucher might use a different status.

### Cost
One list call per refresh (about 5 s) plus one detail call per order (about 0.2 s each, so about 3 s for a 15-order day when run in parallel, within 10 req/s). Fine for polling every 5 minutes.

### Open after test 2
- Order link pattern (ask Marcello for an example URL).
- A handwritten note sample (ask the hosts for two or three real ones).
- Whether a note on an order that has items on several days is shown per day.
