# Spike plan: do the basics work?

Goal: prove the data connections and access before building anything. 1-2 days. Each test is pass or fail. Spike code is throwaway. Record results in `docs/spike-findings.md` (create it when the first test finishes). Output files with real customer data go in `spike-output/` (gitignored) and are deleted afterwards.

Guardrails: read-only calls only; keys only in env vars; no real customer data committed.

## Tests

### 1. Quinbook 26: bookings per room per day
Pass if we can list today's bookings for each room reliably.
- Orders list has no play-date filter. Try both routes: slots for a given day, and orders sorted by service time.
- Check: up to 4 games per room (6 on turbo days), correct room, correct order, next day's first games.
- Measure the call count and time of one full refresh (target: polling about every 5 minutes is comfortable).
- Re-run after any Quinbook update.

### 2. Quinbook: row contents
Pass if one booking gives us name, phone, players, language, internal note, payment state and the order link.
- Check what the internal note looks like in real data; confirm we can always fall back to showing the raw note.
- Check payment deviation (unpaid, small amount to pay on site) can be derived.

### 3. L1nda API with key "hostdeskcockpit"
Pass if the API exposes who hosts which room when (and ideally open shift requests).
- Authenticate; list what endpoints exist for hosts, shifts, shift requests.
- Confirm the key is read-only; if not, flag it.
- If hosts are not exposed: record whether a calendar feed exists at all (unverified) and decide the fallback. Shift requests then move to phase 2.
- Needs the key from Marcello (via Telegram). Run from a machine that can reach L1nda.

### 4. Voys call notifications
Pass if a missed call to the host desk number arrives at our endpoint with enough data to show it.
- Set up a throwaway test endpoint (for example a Make webhook) and a Voys custom notification URL. Needs a Freedom admin.
- Place test calls: answered, no answer, busy, abandoned, voicemail.
- Check: which events arrive, the reason codes, caller number and name, timing, and whether a failed delivery is retried.
- Check whether a voicemail transcript is available and whether it needs Voys Intelligence (cost).
- Check matching a caller number to a Quinbook booking, including one number matching several rooms.

### 5. Access: Beurs IPs
Pass if the two fixed Beurs IPs are Sherlocked's alone and an IP check on a Vercel deployment works.
- Get the two IPs from Marcello; confirm with the building that no other tenant shares them.
- Deploy a minimal page behind an IP check; test from the Beurs network and from outside; confirm the admin login path.
- Test the connection monitor idea (hostname for the fixed IP plus uptime ping); note that office routers often ignore pings.

### 6. Notices pipeline (Telegram to Make to page)
Pass if a Telegram message from a test bot shows up in a test endpoint tagged "one room" or "all rooms" within about a minute.
- Create a test bot and Make scenario; no real team chats yet.
- Check retention: message is dropped after about 48 hours.
- Confirm with the team captains that they agree to post there (not a technical test, but a gate).

### 7. Google reviews: positive highlights (PARKED 2026-12-08)
Parked by Rik. Desk research is in `docs/streams/reviews.md`; pick up from there.

Pass if we can fetch new Google reviews for the Sherlocked location(s), with star rating, first name of the reviewer, text and date, on a schedule.
- Route: Google Business Profile API, `accounts.locations.reviews.list` (legacy v4). Access is not public: request it per Google Cloud project. A developer report from August 2026 says reviews need a separate allowlist on top of basic access; not confirmed by Google. Start the request early, it can take 10 business days or more.
- Needs: a Google Cloud project, and a Google account that manages the Sherlocked Business Profile.
- Highlights rule (to agree with Rik): for example 5 stars only, or 4 and 5 stars with text. Show first name only.
- Fallback if access is refused: Places API (returns only a few reviews per place, no full history) or a review widget service. Note what each costs.
- Out of scope: Tripadvisor, the review jar (on hold).

## Decision after the spike

- Roster source: L1nda API, or calendar feed, or manual (decision 2).
- Access method (decision 1).
- Missed calls: stay phase 2, or join the MVP (depends on test 4).
- Quinbook 27: ask Quinbook now for the API docs and a sandbox, so the January switch does not break the cockpit.
