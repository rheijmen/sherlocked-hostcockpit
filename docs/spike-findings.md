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
- ~~Cancelled orders~~ Settled in test 2: excluded by default.
- An order whose items are on different days or times: `serviceAt` is one value per order. Not seen in this data.
- Day boundary and time zone: slot times are local Amsterdam time without offset; the date I passed was Amsterdam local. Check a booking after 22:00.
- More than 100 orders in one day: `limit` max is 100, so paginate with `offset` (Saturday was 25).
- Re-run after any Quinbook update (as the plan says).

### Recommendation
Use the **orders route as the main source** (one call per refresh, includes phone, whole order, links to the order). Use the **slot route only if** we also want empty slots or block slots. Keep both inside the single Quinbook client module. Next: test 2 (row contents, note, payment state).

## Test 2: Quinbook row contents

**Result: PASS.** (The order link gap was closed the same night, see below.) Run 2026-12-07 about 23:10 UTC, GET only. An earlier attempt the same evening failed on auth (HTTP 400 "Invalid Credentials / Inactive user"); on this run the same credentials authenticated fine (HTTP 200), so that was temporary. Sample: the 25 orders for 7 and 8 Dec in detail, plus 200 orders (Nov and Dec) from the list call for payment state. Raw responses stayed in `spike-output/` (gitignored) and were deleted afterwards.

| Field | Where it is | Result | Evidence |
|---|---|---|---|
| First name | list and detail: `customer.firstName` | Present on 25 of 25 | |
| Phone | list and detail: `customer.phone1` | Present on 25 of 25 | |
| Players | `orderItems[].quantity` (list) / `items[].quantity` (detail), per room item | Works; per item, so a two-room order gives each room its own count | |
| Game language | detail: `items[].attributes` (a JSON string) key `language`; also in the slot route | Present on every room item. `customer.language` is a different thing (the customer's site language, 23 en / 2 nl) | 28 of 28 items |
| Internal note | detail: `internalInfo`; the same text is on the slot as `internalInfo` | Not in the list call. 3 of 25 orders had one | `GET /v2/order/{id}`, about 0.5 s each |
| Payment state | list: `unpaid` flag; detail: `total` minus `totalPayed` | Works, see below | |
| Order link | built from `iOrder` | Works. Backoffice URL `https://quinbook.com/seller/bookings/order/{iOrder}` (pattern from Rik; the number in his example is the `iOrder`, not the `orderNumber`, which has the form `99999999.99999999`). A link straight to the booking in the day calendar is also possible: `https://quinbook.com/seller/bookings/{DD-MM-YYYY}?slot={iEventSlot}`. `iEventSlot` is in the order detail (`items[].iEventSlot`) and the slot route. | `GET /v2/order/{id}` 200; slot number in Rik's example matched a booking slot's `iEventSlot` |

### What the internal note looks like
All 3 notes in the sample are lines written by the booking site, not by staff: "players added by the customer", "booking rescheduled by the customer", and a per-room message. Each ends with a timestamp and "via booking.sherlocked.nl". On the order the text is HTML-encoded (for example `&#183;` instead of a middle dot); on the slot it is already decoded. So the cockpit must decode HTML entities before showing, and should show the note as plain text, not parse it. Showing the raw note always works as the fallback. Not seen yet: a note typed by staff; ask Marcello whether hosts write notes there and what they look like.

### Payment deviation
- **Do not use `totalPayed` from the list call.** It is 0 on all 200 orders, paid or not. The detail call gives the real amount (24 of 25 differed from the list).
- The `unpaid` flag in the list is reliable and cheap. In 200 orders exactly one had `unpaid: true` (status 4). Its detail showed total 458.00, paid 448.00: EUR 10 still open, which is exactly the "small amount to pay on site" case (most likely players added after booking).
- The `payments[]` array is noisy: abandoned attempts (`requires_payment_method`, `created`) sit next to the successful ones. Do not derive the state from it.
- Rule for the cockpit: if `unpaid` is true, fetch the detail and show "to pay: total minus totalPayed". Only the amount, no revenue.

### Cost of a refresh
List call: 1 call (about 5 s). Detail calls: one per order to get the note and language, about 0.5 s each, so about 13 calls for a normal day and 25 for a Saturday. Spread out or run in parallel (rate limit 10 req/s) that is well inside a 5-minute poll. Option: fetch detail only for new or changed orders (`modifiedAt`), but keep no copy longer than needed.

### Not proven yet
- Staff-written notes (none in the sample).
- ~~Cancelled orders~~ Settled 2026-12-08: the swagger says the list leaves out cancelled orders unless you ask for them (status 8 REFUNDED, 99 CANCELD). Checked on 1 Nov to 31 Dec by play date: no filter gives 893 orders = 888 status 9 + 5 status 4 (unpaid). Status 8 gives 56 more orders, all `cancelled: true`, none of them in the default list. Status 99: none. So the default call is the right one; a cancelled booking drops off the screen at the next refresh.
- Slots carry `startUtc`/`endUtc` next to local time, which helps with the time zone point from test 1.

### Recommendation
Main source stays the orders route. Per refresh: one list call, then a detail call per order for the note and language (or take language from the slot route if we use it anyway). Payment: `unpaid` flag plus the amount from the detail. Link per row: the order screen (`/seller/bookings/order/{iOrder}`); the calendar link with `?slot=` is a nice extra for the room view. Confirmed by Rik on 2026-12-08: the links open with the Quinbook login on the room computers.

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


## Test 5: Access by IP whitelist

**Result: PARTIAL (outside block proven; Beurs networks identified; inside test and fixed-IP check pending).** Run 2026-12-08 about 00:30 UTC, whitelist extended 10:30 UTC.

Setup: own Vercel project `sherlocked-hostcockpit` in the Sherlocked team (separate from OS), Vercel Authentication off so only our check guards the page. Routing Middleware (`spikes/access/middleware.js`) compares the request IP (`ipAddress()` from `@vercel/functions`) with `ALLOWED_IPS` (env var, not in git) and returns 403 otherwise. `ALLOWED_IPS` now holds five addresses (values only in Vercel): the two Beurs wifi networks "Sherlocked" and "Hennes Gallery" (Rik confirmed both are Beurs wifi, 2026-12-08), the office network at Handboogstraat (added 2026-12-08 on Rik's request), plus Rik's hotspot and his mobile 5G for testing. The two mobile entries are temporary: mobile IPs change and may be shared by other customers of the carrier. Remove them once the admin login exists.

| Question | What was tried | Result | Evidence |
|---|---|---|---|
| Does the page deploy? | Deploy of 3 files, target production | Yes | deployment READY, alias `sherlocked-hostcockpit.vercel.app` |
| Is an outside visitor blocked? | Fetch from Vercel's own network (not whitelisted) | Blocked, page shows the visitor's IP | HTTP 403 |
| Can the check be bypassed via the file path? | `/index.html` directly | Blocked | HTTP 403 |
| Via the deployment's own URL? | `*-mazf43cjs-sherlocked.vercel.app` | Blocked | HTTP 403 |
| Does a whitelisted visitor get in? | Rik opens the URL on his hotspot | Pending | |

### Not proven yet
- Whitelisted access: Rik opens the URL on one of the listed networks.
- Whether the two Beurs wifi IPs are fixed (static at the provider) and Sherlocked's alone. "Hennes Gallery" sounds like a shared or neighbouring network: check that no other tenant uses it. Ask Marcello.
- Redeploys must start from the live deployment, not from `spikes/access` alone: the missed-calls test receiver lives in the same project.
- Admin login from elsewhere: not built yet.
- Webhook routes for Telegram and Voys must be exempt from the whitelist and protected by a secret instead (streams notices and missed-calls).
- Connection monitor idea (hostname plus uptime ping).

## Known limitations (MVP, accepted)

- Slot captains from the Internal Note (lib/slot-captains.js, 2026-12-12) are matched by start time only. If one order has two rooms starting at the same time, both rooms get the same captain from a line like "18:00 game: <Name> <phone>". Accepted by the orchestrator for now. Fix when it happens: let a captain line name the room ("18:00 Vault: ...") and match room plus time.

## WhatsApp links and images for the Architect messages (2026-12-14, desk research, not tested on a phone)

| Question | Finding | Source |
|---|---|---|
| Can a QR / click-to-chat link prefill text? | Yes: `https://wa.me/<number>?text=<url-encoded text>`; number in international format. The host still presses send. | WhatsApp FAQ "How to use click to chat" |
| Can the same link attach an image? | No. Click-to-chat prefills text only. An image has to be attached by hand, or sent through the WhatsApp Business API. | WhatsApp FAQ, developer forums (third party) |
| Can an image link show a picture in the chat? | Probably: a public https link to a page with `og:image` (absolute URL, under about 600 KB, at least 300 px wide) gets a link preview. Not guaranteed; previews are cached by WhatsApp. | Meta developer docs "link previews" |
| Consequence | Put each Architect image on a PUBLIC url (not behind the IP whitelist), put that link in the prefilled text, and test on a real phone. A Business API route would send real attachments but needs setup, a business number and approval; not needed for a first version. | n.a. |

Open: where the public images live (cockpit domain path exempt from the whitelist, Vercel Blob, or the Sherlocked site) and whether a link preview is good enough for the hosts and guests. Needs a test with Rik's desk phone.

## L1nda roster feed: why the cockpit sometimes shows no host (2026-12-20, read-only check)

Trigger: a host reported "when there is a conflict (overlapping, or the changes we sometimes make) no host is shown", and Rik saw "Nobody rostered now" in The Vault while L1nda showed a host. Checked: the layer-metrics call for all five layers from 2026-12-06 to 2026-12-31 (GET only, first names and times only), replayed through `hostsFor`, plus the production logs of 2026-12-20.

| Question | What was tried | Result | Evidence | Conclusion |
|---|---|---|---|---|
| What do the times in the feed mean? | Read `docs/vendor/l1nda-public-api.yaml` and compared fields | Top-level `datetime_from`/`datetime_to` are the worked (realized) hours; `planned` holds the roster values; `confirmed` means approved | 92 of 108 shifts have a `planned` block, 16 have `planned: null`; 46 of 46 future shifts have one | The cockpit shows worked hours as someone edits them, not the plan |
| Does every shift reach the feed before it starts? | Counted shifts per fresh fetch in the production logs of 2026-12-20 | No. The feed had 9 shifts (today plus tomorrow) from at least 11:54 until 16:56 local, 10 at 17:00 and 11 at 17:04 | Exactly two of that day's shifts have `planned: null`: the day shifts in The Vault and The Architect, both ending 16:45 | Strong indication: a shift without a planned block is not in the feed while it is worked and only appears once hours are entered. Not proven on the L1nda side; how such shifts are entered in L1nda is unknown |
| How often? | Counted `planned: null` shifts in the three Beurs rooms, 2026-12-06 to 2026-12-20 | 10 shifts on 7 of 15 days, day and evening shifts | Includes the Architect evening of 2026-12-16 (Rik reported a missing host that day) and a 16:00-18:00 Vault shift on 2026-12-15 (the day of the host's report) | About 1 shift in 9 |
| Does the host stay visible after midnight? | Asked for one date and looked for the shift that started the day before | No. A shift is returned under its start date only; the cockpit asks from today | 9 room-days with 15 to 120 minutes of "nobody" after 00:00 in the replay (shifts until 00:15 to 02:00) | Cockpit bug: ask from yesterday |
| Do screens agree with each other? | Compared counts across server instances | No, for up to 10 minutes after a roster change | 17:04 to 17:07 local: answers alternate between 9 and 11 shifts | The roster cache is 10 minutes per server instance; shorten it |
| How long do two or more hosts overlap? | Replay in 5-minute steps | Usually 30 minutes (handover). Longer on 4 room-days: 2 h, 2.5 h, 4 h 15 and 6 h 45; three at once twice (15 and 30 minutes) | Training days and shifts added next to an existing one | Showing every current host is intended; marking the earlier one as "leaving" is wrong for long overlaps |

Fixed in the cockpit, live as 1f6f3ce on 2026-12-20 (236 tests): the roster is read from yesterday to tomorrow, the roster cache is 2 minutes, and each fresh fetch logs the shift count per room plus a `no-host` line per Beurs room without a current host (no names). First fresh line in production: vault 2, architect 2, alchemist 2, reset 1. Open: how shifts without a planned block are entered in L1nda (question with Marcello), and how long overlaps are drawn (question with Rik).

Limits: past days show the roster as it is now, after edits; what the feed returned at the time is only known for 2026-12-20 (from the logs). Whether a game was running during a gap was not checked.

### Follow-up, same day: a shift with a conflict is left out of the feed

Evidence from the L1nda screen (screenshot from Marcello, 2026-12-20, evening): Tuesday 2026-12-22, Architect, a day shift 09:15-18:00 with a warning triangle, plus the evening shift from 17:30.

| Question | What was tried | Result | Conclusion |
|---|---|---|---|
| Was that day shift in the feed? | Layer 47 for 2026-12-22, fetched about 17:50 local | No: only the evening shift | The screen showed a shift the feed did not |
| Why the triangle? | `GET /api/layers/` (10 layers, among them "Holidays", "Onbeschikbaar", "Beschikbaar", "Agenda"), then the Holidays layer for that day | The person on that day shift has an all-day holiday entry on 2026-12-22 | The triangle marks a shift that clashes with the person's holiday |
| Is the shift in the feed now? | Layer 47 again, about 18:45 local | Yes, 09:15-18:00 under another person, with a planned block | The shift came back once it was given to someone without a clash |
| Does the feed ever return a clashing shift? | All room and reset shifts from 2026-12-06 to 2027-01-05 against the Holidays and Onbeschikbaar layers, same person, overlapping times | 0 of 170 shifts overlap with any of 107 holiday or 13 unavailable entries | Consistent with: a clashing shift is never in the feed. Not proof on its own (planners seldom roster on a holiday), but it fits the one observed case |

Working conclusion: a shift with a warning triangle in L1nda does not reach the cockpit until the clash is solved (another person, or the holiday entry removed). The late day shifts of 2026-12-20 did not clash with a holiday entry of the people who worked them; whether the originally rostered people had a clash cannot be seen afterwards.
