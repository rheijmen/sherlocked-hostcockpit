# Stream: Missed calls (spike test 4)

Branch: `stream/missed-calls`. Status (2026-12-11): **Spike test 4 PASS** (Rik agreed 2026-12-11). Voys notifications live on receiver v2 with the desk filter, missed-call rule confirmed on real calls, and Quinbook phone matching proven. Earlier status: **partly proven. The matching half passes; the Voys half waits on Rik** (an admin setting plus test calls). Run 2026-12-07.

## Goal
Pass if a missed call to the host desk number arrives at our endpoint with enough data to show it (caller number, name if known, reason, time), and we can match it to today's Quinbook bookings.

## Verdict so far
| Part | State |
|---|---|
| Match a caller number to today's bookings | **Proven** on live Quinbook data (read-only, one week) |
| Voys sends what we need | **Documented but not seen live.** Voys hosts are blocked from this session, so the docs were read only through search snippets. No payload has been received yet |
| Missed-call rule | Defined and unit-tested on fake events; needs live payloads to confirm the exact strings |

## Findings
| Question | What was tried | Result | Evidence | Conclusion |
|---|---|---|---|---|
| Can we read the Voys docs? | Fetch help.voys.nl, wiki.voipgrid.nl, openapi.eu-production.holodeck.voys.nl | **Blocked**: every Voys host fails to resolve from this environment | network errors | Blocker for verbatim docs. Every Voys fact below comes from search-engine snippets of the official pages and must be checked against the live page or a live payload |
| How is it switched on? | Docs (help.voys.nl/gespreksnotificaties) | Beheer > Integratie > Gespreksnotificaties > Toevoegen. Admin only. Package "Aangepast" (custom) plus a full https URL | snippet | Matches the briefing |
| Can it be limited to the host desk number? | Docs | **No.** It covers every call in the account. No filter by number, dial plan or user is documented | snippet | The receiver must filter on `destination.number` and drop all other calls at once, without storing them |
| Payload format | help.voys.nl/onze-apis, wiki CallNotification | POST, JSON body. Fields: `call_id`, `timestamp` (ISO 8601, UTC offset), `status`, `reason` (on ended), `direction`, `version` "v2", `caller{number,name,account_number,user_numbers}`, `destination{number,name,target(s)}` | snippet; the wiki example is reportedly not valid JSON (missing comma) | Enough for the card: number, name, reason, time |
| Status values | same | created (inbound only), ringing, in-progress, warm-transfer, cold-transfer, ended. Newer events also exist: transcription/summary ready (Jun 2026) and recording created (Aug 2026) | snippet; voys.nl/updates | Receiver must ignore unknown statuses |
| Reason codes on ended | same | completed, busy, no-answer, failed, cancelled, abandon(ed). **The spelling differs between pages** ("no answer" vs "no-answer", "abandon" vs "abandoned"). cancelled = caller hung up before anyone answered; abandon = hung up in the queue | snippet | Code normalises case, spaces and both spellings. A live test must confirm the exact strings |
| Caller number format | docs examples | Examples look like E.164 (`+31...`), but no page states the format | snippet | `normalise()` handles +31, 0031, 06 and plain digits either way |
| Withheld number | docs | **Not documented** | none | Test call needed |
| Who answered | docs | `destination.target` on in-progress/ended names the phone or user that took the call | snippet | Not needed for the card |
| Retries, timeout, expected response, ordering | docs | **Not documented** | none | Assume no retries and possibly out-of-order events. Reply 200 fast; key on `call_id` |
| Signing or auth | docs; a third-party integration (opendesk PR 297) | **Not documented.** A token field exists, but nothing says how it is sent. The third party states the notifications "are not signed" | snippet | Use a long random secret in the URL path. Voys source IPs (195.35.114.0/23, 185.103.76.0/22 per a network page) are unconfirmed as the notification senders |
| Voicemail transcript | help.voys.nl/voicemail, /voys-intelligence | No voicemail event in notifications. Voicemail goes **by email** (.wav plus transcript); Voys deletes it after sending. Voicemail transcription is a standard feature, **not** Voys Intelligence. Intelligence (call transcripts and summaries by notification) costs about EUR 9 per user per month or EUR 0.019 per minute, per the international page; no NL price found | snippet | A voicemail probably shows in notifications only as an ended call, not marked as voicemail. A transcript on the card would need the email route (or Intelligence, which transcribes calls, not voicemail). Test call needed |
| Polling instead of push | Voys REST API (api.voys.nl/api/v2, Call history, up to 5 weeks) | Exists per snippets. The personal token **can also change settings** (not read-only) | snippet | Keep as a fallback only; push is simpler and needs no token in our app |
| Does matching work on real data? | `quinbook-match.js`: GET orders by play date, 7 to 13 Dec, then match each booking's own phone back, as +31..., 0031... and 0... | 105 orders, 104 with a room, **104/104 have phone1, 0 unparseable**. 80 NL mobile, 24 foreign (13 countries), 0 NL fixed. **Self-match 104/104; caller-format variants 288/288** | console counts only; no output kept | **Pass** |
| How does Quinbook store phones? | Shape of `phone1` with digits masked | Always digits only with a `00` prefix (`0031...`, `0049...`). No spaces and no plus. No trunk-zero errors like `00310...` found | 13 to 15 digit shapes | Normalising to E.164 is enough; the last-9-digits fallback is a safety net |
| One number, several rooms | same run | 11 orders had two rooms each; one number booked two orders on the same day; 13 lookups returned more than one row | counts | The card lists every match (name plus room plus time), never just one room. Confirms element 14 |
| Missed-call rule works? | `missed.test.js` on fake event sequences | Passes, incl. answered-then-transferred, other numbers, outbound and spelling variants | 10 checks | Rule below |

### Missed-call definition (spike rule)
A call counts as **missed** when all of these hold:
1. `direction` is inbound.
2. `destination.number` (normalised) is the host desk number. Drop everything else unread.
3. It reached `status: ended` with reason no-answer, busy, cancelled or abandon(ed). `failed` is shown but flagged as uncertain.
4. No `in-progress` event was seen for the same `call_id`, so nobody picked up, not even before a transfer.

Open: whether a call picked up by voicemail counts as in-progress (then the rule would miss it) or ends as no-answer. The test-call script settles this.

Not built (later, optional): drop a missed call from the card once the same number calls in again and is answered, or the desk calls it back.

### Design consequences for the build
- **IP whitelist conflict.** Voys posts from its own servers, so the webhook route (`/api/voys/<secret>`) must be exempt from the Beurs-IP whitelist. It is protected by the secret instead, plus the Voys IP ranges once confirmed. The route only accepts POSTs and never returns data.
- **Storage.** This is the one feature that must keep state (up to 48 h). On Vercel that means a small store with a time-to-live (for example Upstash Redis/Vercel KV with TTL 48 h). Keep only missed desk calls: call id, time, number, name and reason. Drop every other call on arrival.
- **Matching happens at display time** against the live Quinbook orders list the cockpit already fetches, so we store no booking data.

## Live result (2026-12-10): Voys notifications PASS
The notification was switched on by Rik on 2026-12-09 (about 22:15 UTC). Real calls were logged, masked, until 2026-12-10 16:15 UTC: 10 calls, 28 events. No test calls were made.

| Question | Result | Evidence |
|---|---|---|
| Does Voys deliver to our URL? | **Yes.** POST, `application/json`, User-Agent `Voys Callstate-notifier` | 28 events in Vercel runtime logs |
| Sender IPs | Call events come from `195.35.114.x` / `195.35.115.x`, inside the documented range 195.35.114.0/23. `recording_created` comes from a different sender (`Python aiohttp`, an AWS IP) | `x-real-ip` header |
| Signing / auth | **None.** No auth or signature header. The Freedom form has no token field for "Aangepast" | header names, Rik's screenshot |
| Field names | As documented: `call_id`, `timestamp` (ISO 8601 with offset), `status`, `reason` (only on ended), `version`, `direction`, `caller{number,name,account_number,user_numbers,user_emails}`, `destination{number, targets[] (on ringing), target (on in-progress/ended)}` | masked bodies |
| Status strings | `created`, `ringing`, `in-progress` (hyphen), `ended`, plus `recording_created` (has only `call_id` and `recording_url`; **call recording is on** for at least some lines) | |
| Reason strings seen | `completed`, `cancelled` (others not yet seen) | |
| Number format | `caller.number` and `destination.number` arrive as `+` plus 11 digits (E.164); matches `normalise()` | masked shape `+99999999999` |
| Caller name | Sometimes filled (about 19 characters, probably a Voys contact or caller ID name), often `null` | |
| Answered call pattern | created, ringing, **in-progress**, ended `completed` with `target` set | 2 calls |
| **Not answered but "completed"** | created, (ringing), ended `completed` with `target: null` and **no in-progress**. Seen at 23:15 local time (desk closed) and at 10:06 and 14:15. This is almost certainly voicemail or a closed-hours message | 4 calls |
| Caller hung up while ringing | created, ended `cancelled` | 1 call |

**Correction to the rule:** reason `no-answer` is not the main signal. Calls that go to voicemail or a closed message end with reason `completed`. The rule is now: **inbound, to the desk number, ended, and no `in-progress` event for that `call_id`** = missed, whatever the reason. `completed` without pickup is flagged `likelyVoicemail`. Updated in `missed.js`, with tests.

**Not yet proven:** whether all these calls went to the desk number (masked; receiver v2 now logs `isDesk`), how a withheld caller looks, busy/no-answer/abandon strings, and retries and ordering (all events arrived in order, but that's a small sample).

**Privacy fix:** v1 logged staff e-mail addresses (`user_emails` on ring targets). v2 masks every string containing `@`. The v1 logs expire with Vercel log retention (well within 48 h).

**Receiver v2** (deployed 2026-12-10 20:05 UTC): same secret path, now on the stable alias `sherlocked-hostcockpit-voys-spike.vercel.app`, so later fixes keep the URL. Rik changed the URL in Freedom to the alias on 2026-12-10 (confirmed by Rik). It logs `info.isDesk`, `callerKind` and `hasTarget`.

## Voicemail route via Make (Rik, 2026-12-08)
Rik: voicemails matter most, and about 40% (his guess) are empty. Plan: Voys voicemail email goes to a Make mailhook; Make drops empty ones and sends the rest to the cockpit.

Checked in the Sherlocked Make account (eu2, team "Sherlocked"); these modules exist: **Webhooks > Custom mailhook** (trigger, gives a Make email address), **Make AI Toolkit > Categorize text** and **Simple Text Prompt**, and **Make AI Content Extractor > Transcribe an audio file** (fallback if the Voys email has no transcript).

Proposed scenario:
1. Custom mailhook receives the voicemail email (text, sender, .wav attachment).
2. Plain filter first, no AI: drop if the transcript is empty or under ~3 words, or the .wav is tiny. That probably catches most empty ones for free.
3. Only for what is left: Make AI "Categorize text" into `message` / `empty_or_noise`. Optional: a one-line summary.
4. HTTP POST to the cockpit (`/api/voicemail/<secret>`): time, caller number, transcript (or summary). Same pattern as the notices stream (Make to cockpit), so one inbound route design for both.
5. The cockpit shows it on the missed-calls card, matched to today's bookings by number. Kept 48 h max.

Privacy: voicemails hold customer voices and numbers. Turn on the Make scenario setting "Data is confidential" so Make keeps no run data, and do not store the .wav anywhere.

Unknowns (need one real voicemail email): where the transcript sits in the email (body text or HTML), whether the caller number is in the subject or body, and whether empty voicemails are sent at all.

## Live test setup (2026-12-08)
- **Docs check:** `help.voys.nl` is now reachable. `/onze-apis` read verbatim and confirms: POST with a JSON body; six moments per call (created (inbound only), ringing, in progress, warm transfer, cold transfer, ended); reasons on ended: completed, busy, no answer, failed, cancelled, abandoned. Its example says "Een ended-notificatie met reden no-answer", so the payload most likely uses `no-answer`. With Voys Intelligence on, two extra events follow (`call_transcription`, `summary`). `/gespreksnotificaties` returns a bot check (HTTP 403, a Vercel security checkpoint), so that page is still unread.
- **Receiver:** throwaway Vercel **preview** deployment in project `sherlocked-hostcockpit` (production left untouched), function `api/voys/<secret>.js`. It accepts POST only and logs one masked line per event (`VOYS {...}`, digits replaced by 9, names replaced by their length), plus the header names, to Vercel runtime logs. The URL is a secret and not stored in git. GET returns 405, which proves the deployment is live. A POST from this sandbox was not possible (vercel.app is blocked by the session proxy); the first Voys event proves the POST path.
- **Log retention:** Vercel runtime logs. On a Hobby plan they last about 1 hour, so read them right after the test calls. Either way, it is well under 48 h.
- **Host desk number** (business number, from Rik 2026-12-09): `+31202616433`. In the build this goes in an env var (`HOST_DESK_NUMBERS`), not in code. Receiver logs checked 2026-12-09: no Voys events yet.
- **Beurs phones in Voys** (Rik's screenshot, 2026-12-10): 202 "Beurs - VAULT/ARCH" and 203 "Beurs - ALCHEMIST", both Yealink W70B, both registered from public IP `146.85.188.9`. Candidate fixed Beurs IP, to be added by Rik to the cockpit whitelist in OS (steps from the orchestrator, 2026-12-11; not yet confirmed saved). Still to confirm with the ISP that it is fixed. Both accounts show "Geen gebruikers" (no users), so `destination.target` will likely name the phone account, not a person.
- **Check 2026-12-11 10:07 UTC:** no events on v1 or v2 since 2026-12-10 16:15 UTC, so the switch to v2 is **not yet confirmed**. It could be a quiet morning or a URL that was not saved. Re-check scheduled for 15:07 UTC.
- **v2 confirmed 2026-12-11 10:21 UTC:** one real call to the desk arrived on the alias URL: created, ringing, in-progress, ended `completed` with target set, plus `recording_created`. `isDesk: true` (destination matches +31202616433), caller NL. So the Freedom URL switch works and the desk-number filter matches real data. The earlier quiet period was simply no calls. v1 had no traffic after the switch. Rik approved deleting it on 2026-12-11, but the Vercel connector has no delete-deployment tool, so Rik deletes it in the Vercel dashboard (deployment `dpl_8TDXygKymUnYvQWP2SixshZgm3Up`, URL starting `sherlocked-hostcockpit-om225h9s6`).
- **Rik's call 2026-12-11 10:31 UTC:** created, then **two** `ringing` events (one per ring round), then `in-progress` after about 67 s, then ended `completed` with target set. The rule says not missed, which is correct. A slow pickup with several ring rounds is handled because the tracker keys on `call_id` and only looks for `in-progress`.
- **Production route live 2026-12-11** (orchestrator: missed call logged 14:56:51 UTC on cockpit.sherlocked.nl). The spike receiver v2's last event was 13:15 UTC, so Freedom most likely no longer points to it. Cleanup goes through Rik and the orchestrator (the deploy owner); this stream deletes nothing.
- **Cleanup after the test:** delete the preview deployment and switch off the Voys notification.

## Voicemail to cockpit via Make: draft design (2026-12-11, not built)
Decision (Rik, 2026-12-11): voicemail transcripts go into the cockpit, kept 48 h. The MVP stream builds the cockpit endpoint: a secret-path POST taking `{at, number|null, transcript}`. This stream designs the Make route. Nothing gets built in Make until we have one real sample mail and Rik's go.

Draft scenario (module names checked earlier in the Sherlocked Make account, eu2):
1. **Webhooks > Custom mailhook** (trigger). Voys voicemail mails go to its address: set in Freedom on the voicemail box, or via a mail-client forward rule.
2. **Text parser > Match pattern** (regex) on the mail text:
   - caller number: first `\+?\d[\d\s-]{7,}` in subject or body (exact pattern from the sample)
   - transcript: the text between the sample's markers (to be confirmed)
   - time: mail `Date` header, or a time in the body if Voys includes one
3. **Filter:** continue only if the transcript has 3 or more words. This drops empty voicemails (Rik estimates about 40%) without AI cost. Optional later: Make AI Toolkit "Categorize text" for borderline cases.
4. **HTTP > Make a request:** POST JSON `{at, number, transcript}` to the cockpit voicemail endpoint (secret path from the MVP stream, stored as a Make variable/connection, not in plain text in docs).
5. **Error handling:** "Break" with retries on HTTP failure, so a cockpit outage doesn't lose a voicemail.

Scenario settings: **Data is confidential: on** (no run data kept in Make). The .wav attachment is never read or stored. Number formatting is left to the cockpit's `normalise()`.

To learn from the sample: where the transcript sits (body text or HTML), where the caller number is (subject or body, which format), whether "anonymous" is shown, whether Voys sends a mail for empty or very short voicemails, and the mail sender address (for the forward rule).

### Voicemail mail format (from Rik's screenshot of a real mail, 2026-12-11; no customer content recorded here)
- **Route today:** Voys sends to the Google Group `keys@sherlocked.nl`. The sender shows as "'Voys' via Keys" and the subject gets a `[keys]` prefix.
- **Voicemail box:** `205/Helpline Outside Beurs opening hours/...`. So these are voicemails left **outside opening hours**, and the cockpit shows them the next morning, within the 48 h window.
- **Subject:** `[keys] [Voys] Nieuw voicemailbericht van <+316...> via 205/Helpline Outside Beurs opening hours/...`
- **Body (plain lines):**
  - `Er is een nieuw voicemailbericht voor: <box name>`
  - `Beller: <+31...>` (E.164 with plus)
  - `Datum: 21 november 2026 09:54` (Dutch month name, local time)
  - `Tijdsduur: 00:33` (mm:ss)
  - `Omgezet naar tekst:`, then the transcript, ending with `***`
  - a fixed disclaimer starting `Ons systeem zet de spraak automatisch om...`
  - the .wav attachment, named `YYYY-MM-DD_HH-MM...`
- **Parse rules for Make:**
  - number: `Beller:\s*(\+?[\d ]+)`; withheld format still unknown, so send null if absent
  - transcript: text between `Omgezet naar tekst:` and `***` (fallback: up to `Ons systeem zet`)
  - time: the mail's received date from the mailhook (simplest); `Datum:` is the fallback
  - duration: `Tijdsduur:\s*(\d{2}):(\d{2})`
- **Empty-voicemail filter, no AI:** drop if duration is under 4 s OR the transcript has fewer than 3 words.
- **Getting mail into Make (revised 2026-12-11):** do NOT add the mailhook to the keys@ group: every group mail would flow through Make (orchestrator's point). Instead, Voys voicemail modules accept **several e-mail addresses, comma-separated** (help.voys.nl/voicemail, read verbatim). Add the mailhook address next to keys@sherlocked.nl on voicemail module "205/Helpline Outside Beurs opening hours". Only voicemail mails reach Make, and keys@ keeps getting them as now. Fallbacks, if ever needed: a Gmail filter forward, or a Workspace routing rule.
- **Cockpit endpoint (from the orchestrator):** POST `https://cockpit.sherlocked.nl/api/voicemail/<VOICEMAIL_WEBHOOK_SECRET>`, body `{at?, number?, transcript}`, max 20 kB, transcript capped at 2000 chars. Rik sets the secret in Vercel and pastes the same value into the Make HTTP module himself; it never goes in chat or git.
- **Not yet known:** how an empty, very short or anonymous voicemail mail looks.

### Built in Make (2026-12-11, after Rik's go): inactive until Rik pastes the secret
- Scenario **"Host cockpit - voicemail naar cockpit"** (id 10330695, team Sherlocked, eu2). It is **inactive**, and "Data is confidential" is on, with incomplete executions stored for retries.
- Flow: Custom mailhook (hook 4583135, "Host cockpit - Voys voicemail"; the address is kept out of git), then Text parser regex (number / min / sec / transcript), then filter (duration 4 s or more AND 3 or more words), then Create JSON (data structure 674224: at, number, transcript), then HTTP "Make a request" (http:MakeRequest v4, swapped in on Rik's advice; JSON string body) POST to `https://cockpit.sherlocked.nl/api/voicemail/<secret>`, with a Break error handler (3 retries, 15 min apart).
- The HTTP URL holds the placeholder `PLAK_HIER_DE_GEHEIME_CODE`. Rik replaces it with VOICEMAIL_WEBHOOK_SECRET himself (never in chat or git), then switches the scenario on.
- Regex tested locally on a synthetic mail: it extracts number, duration and a multi-line transcript, and gives an empty number for "anoniem" and an empty transcript for an empty voicemail. Leading/trailing `*` (bold in the plain-text version) are stripped.
- Not yet tested: a real mail through the mailhook (needs Rik's Freedom change plus one test voicemail outside opening hours).

### First live run (2026-12-12)
- Rik's voicemail at 09:04 local went through Make at 08:23 UTC, and the cockpit answered 200. The transcript showed, but the number was **unknown**. The old pattern `Beller:[ \t]*(\+?[\d ]{8,})?` cannot skip a newline or markup between `Beller:` and the number, and the real mail text evidently has some.
- Fix (08:31 UTC): `Beller:[^\d+]{0,40}(?<number>\+?\d[\d \-]{7,}\d)?`, tested locally on plain, newline, `<...>`, markdown-link, `tel:`, spaced and `06` variants, and on "anoniem" (gives empty).
- Also restored: scheduling "immediately" (a UI save had set it to on-demand), storing of incomplete executions, and Break retry (3x, 15 min).
- **Verified 2026-12-12 08:34 UTC:** Rik's second test voicemail triggered the scenario automatically (instant, 4 ops), the cockpit answered 200, and Rik confirmed the number and transcript display correctly. **Voicemail route: PASS.**

### Host desk dial plan (Rik's screenshot, 2026-12-11)
- Opening hours "BEURS Game Master aanwezig". **During hours:** IVR "BEURS Menu".
  - Options 1 and 2: announcement, call recording (starts on pickup), VoIP 202 for 20 s, then VoIP 203 for 20 s (option 2 the reverse), then **voicemail 205**. So daytime voicemail already exists, after about 40 s.
  - Options 3, 4, 5 and "Overig/Mislukt": an announcement, then "Nog in te vullen stap" (no destination).
- **Outside hours:** two announcements, then no destination. **No voicemail outside hours.** Holidays: empty.
- **Consequence for the missed-call rule:** calls that only hear announcements (outside hours, options 3-5) end without `in-progress` and without any ring to a phone, so the current rule counts them as missed (e.g. the 2026-12-09 22:15 call: created then ended). **Proposed rule:** missed = at least one `ringing` event with targets for that call_id AND no `in-progress`. Sent to the orchestrator and the MVP stream.
- Advice to Rik: add voicemail 205 at step 1.4 (outside hours) and possibly at options 3-5; rename 205.

## Spike code (`spikes/missed-calls/`, throwaway)
- `phone.js`: `normalise()` to E.164, last-9 fallback, `buildIndex()` (one row per room item, voucher items skipped), `match()`.
- `missed.js`: `classify()` per payload; `createTracker()` holds events per `call_id` in memory, applies the rule and prunes after 48 h.
- `receiver.js`: logs the payload shape with every digit and name masked, plus the verdict; returns 200. Ran it locally with `sample-payload.json` (fake): verdict `missed:no-answer`.
- `quinbook-match.js`: the read-only match test (prints counts only).
- Tests: `node phone.test.js`, `node missed.test.js` (fake numbers).

## Needs from Rik
1. **Network (optional, helps me):** allow `help.voys.nl` (and `openapi.eu-production.holodeck.voys.nl`) in this environment, so I can check the docs verbatim instead of through snippets.
2. **A public receiver URL.** The receiver must be reachable from Voys. Simplest option: I deploy `receiver.js` as a throwaway Vercel function in the cockpit's own Vercel project, at a path with a long random secret, logging masked shapes only. Rik, say yes and I'll prepare it. Alternative: a free request-inspector service, but then real caller numbers land with a third party, so not recommended.
3. **Freedom admin step** (someone with the Voys admin role, e.g. Marcello). This changes a Voys setting, so Rik decides; it adds a notification and changes nothing in call routing:
   1. Log in to the Voys Freedom portal as an admin.
   2. Go to **Beheer**, then under **Integratie** to **Gespreksnotificaties**.
   3. Click **Toevoegen**.
   4. Description: `Host cockpit spike`.
   5. Package/service: **Aangepast** (custom).
   6. URL: the receiver URL from step 2 (full `https://...`).
   7. If there is a token field, leave it empty for now (note whether it exists).
   8. Leave transcription/summary boxes off (they need Voys Intelligence, which is paid).
   9. Save. Note the host desk number exactly as Freedom shows it and send it to me (it is a business number, fine in chat).
   10. After the test, switch the notification off or delete it until the build is live.
4. **Test calls** to the host desk number, about 15 minutes. Use a mobile that is **not** a customer's (your own). Write down the clock time of each:
   | # | Case | How | Expect |
   |---|---|---|---|
   | 1 | Answered | Call, the host picks up, talk 10 s, hang up | ringing, in-progress, ended/completed. **Not missed** |
   | 2 | No answer | Call, let it ring until it stops or goes to voicemail; hang up before leaving a message | ended/no-answer (or voicemail, see 5). **Missed** |
   | 3 | Busy | Host is on call 1 (or rejects the call); call from a second phone | ended/busy. **Missed** |
   | 4 | Caller hangs up | Call and hang up after 2 rings | ended/cancelled. **Missed** |
   | 5 | Voicemail | Call, let it go to voicemail, leave a 5-second message | Tells us whether voicemail shows as in-progress or as no-answer, and whether the voicemail email has a transcript. **Should count as missed** |
   | 6 | Withheld | Call with caller ID hidden (`#31#` before the number), do not answer | Shows how a withheld number arrives |
   | 7 | Queue abandon | Only if the desk number sits in a queue: call and hang up while waiting | ended/abandon. **Missed** |
   | 8 | Other number | Call another Sherlocked number on the same account | Must be ignored by the filter |
5. Afterwards I read the masked log, fix the reason strings and the voicemail rule, report pass/fail, and delete the log (48 h max).

## Not proven yet
- Any live Voys payload: field names, exact reason strings, number format, withheld caller, voicemail behaviour, retries, ordering, signing, source IPs.
- Whether a voicemail transcript can reach the card at all (only by email per the docs; that would be a separate route and is not in this spike).
- Behaviour when the number is in a queue or a hunt group with several phones (several ringing targets).
