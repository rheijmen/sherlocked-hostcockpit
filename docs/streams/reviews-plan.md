# Plan: Google reviews in the host cockpit (motivation, not pressure)

Status: 2026-12-23. **LIVE** on cockpit.sherlocked.nl as e3cb492 (dpl_CdAo6C5g1gPCgfxaeYK56hqt4aA2; Rik to the orchestrator: "Reviewkaart live zetten"). Rollback: dpl_3Qaw37U6uwZ9CvsSrJhHRXDbYVgt. Switch off: `REVIEWS_ENABLED` to 0 in Production and redeploy. Base new work on `stream/mvp`. Scope: reviews only; the fun chest is out of scope (Rik, 2026-12-20).

Goal: hosts feel good about their work and keep asking every group for a review, while staying inside Google's rules and Dutch consumer law.

## 1. The rules that shape everything

Google policy text read in full on 2026-12-20 (support.google.com/contributionpolicy/answer/7400114). ACM from search results of acm.nl (guidelines date from 2016-2017; check they are still current).

| Source | What it says (in short) | What it means for us |
|---|---|---|
| Google Maps contributed content policy ([7400114](https://support.google.com/contributionpolicy/answer/7400114)) | Quoted: merchants may not "selectively solicit positive reviews from customers"; "should not require or pressure users to leave ratings or write reviews while on the premises"; this includes "Merchants requesting that staff solicit a certain number of reviews" and "reviews that include specific content, including content that identifies a staff member". No "payment, discounts, free goods and/or services" in exchange for a review. Allowed: soliciting "a genuine experience, without offering incentives to do so or attempting to influence the rating". | Points per star or a review quota for staff breaks this. Never ask guests to name a host. Ask every group. No pressure to write it on the spot. |
| ACM guidelines for online reviews ([acm.nl](https://www.acm.nl/nl/verkoop-aan-consumenten/reclame-en-verleiden/online-beinvloeden/reviews-en-beoordelingen-gebruiken)) | Do not ask selectively (only happy customers). Never steer tone or content. Do not pressure removal of negative reviews. | Same direction. |

Consequence for the proposal "4 stars = 1 point, 5 stars = 2 points": it rewards staff for the rating, which pushes hosts to ask only happy groups. That is exactly the "selective soliciting" Google and the ACM forbid, and any reward tied to review numbers is close to "a certain number of reviews". Risk: Google can remove reviews or put a warning on the profile.

## 2. Recommended design

Principle: **celebrate reviews, reward the asking.** Keep money and points away from the star rating.

### A. Highlights wall (every host, every room)
- Show the newest 5-star reviews with text, first name only, newest first (as already proposed in `reviews.md`).
- A new 5-star review gets a short celebration on all screens for one poll cycle: a banner "New 5-star review!" with the text. No sound (games may be running).
- Lower ratings are not shown on the room screens. Managers read them in Google as today.

### B. Room shout-outs ("which room was it?")
Work out the room per review, best guess first, with a confidence level:
1. **Text match (high confidence):** the review names a room (The Vault, The Alchemist, The Architect, Time Crimes, Brain Fog, Parlay) or an alias list per room ("vault", "alchemist", "bank", ...). Rik/Marcello to supply aliases.
2. **Booking match (medium):** the reviewer's first name matches a booking's first name in Quinbook within 0-3 days before the review. Done in memory at poll time; nothing stored except the room.
3. **No match:** shown as "Sherlocked", counts for the whole team.

Show "Shout-out for The Vault" on the review card. When a guest spontaneously names a host ("Tom was great"), show it as written. We never ask guests to name hosts (Google rule).

### C. Fair share
- **One team.** Reviews are celebrated for the whole team, so a host on quiet weekday shifts is not behind a host on busy Saturdays.
- **No leaderboard, no per-host score** (already decided in the briefing; it also keeps us out of the Google "staff quota" zone).
- Room shout-outs are kudos only, not points. Rooms with more games will get more shout-outs; that is fine because nothing is won with them.

### D. Overall progress
- **Rating line:** the average rating and total number of reviews as Google returns them in the same call.
- **This year next to last year: not now.** It needs our own statistics over all reviews, and Google's policy says stored content "cannot be manipulated or aggregated in any way". Ask Google support first. (Corrects the 2026-12-20 version, which assumed computing it live settled this.)

### E. Make asking easy and non-selective (where the review volume really comes from)
- **Ask every group, same words.** A short host script at debrief: "If you enjoyed it, or have tips for us, we'd love a Google review." Covers both happy and unhappy guests.
- **QR card / sign at the exit** with the Google review link (same for everyone). It is an invitation for later: Google forbids pressuring guests to write the review while still on the premises, so hosts must not stand by while guests type.
- **Post-game e-mail from Quinbook to every booking** with the review link, if Quinbook supports it. Every guest gets it, so no selection by hosts. Check with Marcello.

## 3. Integration in the live cockpit (design, 2026-12-23)

Based on the code on `stream/mvp` (cec37e1). Same patterns as the hotline card and the handover note.

| Part | Where | How |
|---|---|---|
| Google client | new `lib/google-reviews.js` | The only file that talks to Google. GET only, on v4.9 (`mybusiness.googleapis.com`), because Google advises against alpha in production. Moving to the new Reviews API later touches this file only. |
| Highlight rules | new `lib/reviews.js` | From the spike: 5 stars with text, last 30 days, newest first by `createTime`, first name only, max 5. |
| Cache | existing `lib/kv.js` | Last good answer, refreshed at most every 30 minutes, gone after 48 hours. No other storage. |
| Loading | `/api/view?part=reviews` | Loaded after the page, like the hotline names, so Google can never slow down the bookings. |
| Card "Guests about us" | middle column in `lib/render.js`, under the small room cards (moved there so a busy hotline cannot push it off the screen); not on phones | One review at a time, this room's reviews first, then the rest. Rating line below. On error: last known with time; nothing cached: card hidden. |
| New 5-star review | notices bar | One quiet line for 24 hours (a review written late in the evening is still seen the next day), last in the bar, below faults and normal notices, derived like the handover note (not stored as a notice). No sound, no overlay. |
| Switch | `REVIEWS_ENABLED`, off by default; `?demo=reviews` on previews | Rik sees it with invented reviews before hosts do. |

### Which room
1. **Location: not usable.** Rik's login sees one Business Profile, so Brain Fog has no separate one there (checked 2026-12-23).
2. **Text:** room name or alias in the review.
3. **Booking match (later, only on Rik's yes):** reviewer name against the past days' bookings. It links a named guest to a public review, so it is a privacy decision, and it costs extra Quinbook list calls.
4. Otherwise "Sherlocked". Never guess on screen.

### Order of work
1. ~~Live read: account, locations, one page of reviews.~~ Passed 2026-12-23.
2. Client, rules, cache and card, on a preview with `?demo=reviews`.
3. Rik approves the preview; the orchestrator puts it in production with real data.
4. Room from text; line in the notices bar.
5. Optional: booking match.

## 4. Rules to keep
- Google content: at most 30 days, secure, not aggregated. We keep 48 hours. CLAUDE.md allows storing customer data only for notices and missed calls, so this cache (first name and review text) is an exception, approved by Rik on 2026-12-23 ("Bouwen met 48 uur"). CLAUDE.md still has to say so (orchestrator).
- The Google permission also allows replying to reviews. The code only reads.
- **No public statement or press release about our use of the API that suggests partnership with, sponsorship by or endorsement by Google, without its prior written approval** (Rik, 2026-12-23). Applies to the cockpit, videos and any other publication.
- No review targets for staff, no points per star (section 1).

## 5. What was built (2026-12-23)
- `lib/google-reviews.js` (GET only), `lib/reviews.js`, `/api/view?part=reviews`, the card, the notices line, `?demo=reviews`, English and Dutch texts, `test/reviews.test.js`. Full test run: 299 pass.
- Env (all empty = off): `REVIEWS_ENABLED`, `GOOGLE_REVIEWS_CLIENT_ID`, `GOOGLE_REVIEWS_CLIENT_SECRET`, `GOOGLE_REVIEWS_REFRESH_TOKEN`, `GOOGLE_REVIEWS_LOCATION`. The demo needs none of them.
- Seen in a browser with invented data at 1920, 1440, 1100 and 390 px wide: no script errors, no sideways scroll. At 1100 px the columns stack and the card is far down the page.
- Not proven: the refresh token login against Google, the card with real reviews, a room computer.
- Not in the OS integration status list yet (would need a change to the OS contract). Failures show in the Vercel log as `google-reviews`.

### Permanent login: PASS (2026-12-23)
Preview dpl_2rEgQWssMpcZEu5cp5RpeujVSKqF, log at 12:14:35Z after Rik opened it: `google-reviews ok:true, 518 ms, count 30`.

### Translate button (Rik, 2026-12-23: "een klein knopje [translate to English] when other than English language")
- Uses only the translation Google already puts in the review text. No translation service, no text sent anywhere new. The v4.9 call has no language parameter (checked in Google's reference), so we cannot ask for a language.
- The guest's own words show first; the button switches to the translation and back, on the card and in the dialog. It says "Translate to English" only when the translation is English, else "Show translation". No button on English reviews or when Google sent no translation.
- The language is guessed from common words in five languages, in our own code. Very short reviews can stay "cannot tell".
- **PASS on real reviews** (dpl_BWHK3LTnz6JguoDAVKTdAUKRn7Y4, 12:23Z): of 30 highlights 11 have a translation, 10 of them recognised as English; no foreign review without one. No translation service needed.
- The stored copy holds the translation next to the original: still one copy, at most 48 hours.

### Host names in bold gold (Rik, 2026-12-23: "de genoemde hostnamen te highlighten met bold en in geel")
- Names come from the L1nda roster: first names on the room layers from 90 days back to 30 days ahead (first 45 days back; widened after Rik saw "Felix en Julie" with only Julie marked, because the other host's last shift was 53 days ago), read when the reviews are fetched. A name is marked inside the stored review text; no list of names is stored and nothing is counted per host.
- Whole words only, accents ignored. A name in small letters counts from five letters. Names that are ordinary words (Will, Mark, Max) count only with a capital inside a sentence.
- Misspelled names count too (Rik, 2026-12-23: "een beetje 'fuzzy logic'"; Julie as Julia, Ibrahim as Ebrahim): same sound, or one letter off (two from eight letters). Only for words written like a name, or right after "host", "thanks to" and the like; short names of four letters not at the start of a sentence; a list of ordinary words is left out. The text stays as the guest wrote it.
- Limits: a nickname is not marked; a guest or another person with a host's name, or nearly that name, is. Because only the text is coloured and nothing is counted or attributed, such a miss does no harm.
- L1nda down: the reviews show without marked names until the next fetch.
- L1nda refuses more than 31 days per request (403; found by the orchestrator on the live API, 2026-12-23, and in docs/vendor/l1nda-public-api.yaml). The roster is read in four periods; one failing keeps the rest. The log has `roster` with `rosterError`, `hostNames` and `withHostName`; a copy made without the roster is replaced after 5 minutes.
- **Roster read PASS** on the live API (2026-12-23, read only, count only): both periods, 22 first names, 2.3 s.
- **Names on real reviews: PASS** (dpl_75u9hQKurRtBiDwHijUJhUwzy8Ap, 12:32Z): 17 of 30 highlights name a host. The wider roster is not seen on a preview yet.

## 6. Open questions for Rik
1. Does the card feel right (place, one review at a time, browse by hand)?
2. ~~Which Google account gets the permanent login?~~ Rik's own (2026-12-23). If Rik withdraws the access or loses the manager role on the profile, the card stops.
3. What do guests call each room (extra names)?
4. Can Quinbook send a post-game e-mail with a review link to every booking?
5. Does Victor agree with "celebrate, don't count per host"?
