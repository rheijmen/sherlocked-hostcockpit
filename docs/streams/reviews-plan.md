# Plan: Google reviews in the host cockpit (motivation, not pressure)

Status: proposal, 2026-12-20. **Rik chose option 1 (fixed chest budget) on 2026-12-20**; Victor and Gunnar still to agree. Not built. Needs Rik's (and Victor's/Gunnar's) decision on the fun chest rule, and Google API access (see `reviews.md`, parked since 2026-12-08).

Goal: hosts feel good about their work and keep asking every group for a review, while staying inside Google's rules and Dutch consumer law.

## 1. The rules that shape everything

Google policy text read in full on 2026-12-20 (support.google.com/contributionpolicy/answer/7400114). ACM from search results of acm.nl (guidelines date from 2016-2017; check they are still current).

| Source | What it says (in short) | What it means for us |
|---|---|---|
| Google Maps contributed content policy ([7400114](https://support.google.com/contributionpolicy/answer/7400114)) | Quoted: merchants may not "selectively solicit positive reviews from customers"; "should not require or pressure users to leave ratings or write reviews while on the premises"; this includes "Merchants requesting that staff solicit a certain number of reviews" and "reviews that include specific content, including content that identifies a staff member". No "payment, discounts, free goods and/or services" in exchange for a review. Allowed: soliciting "a genuine experience, without offering incentives to do so or attempting to influence the rating". | Points per star or a review quota for staff breaks this. Never ask guests to name a host. Ask every group. No pressure to write it on the spot. |
| ACM guidelines for online reviews ([acm.nl](https://www.acm.nl/nl/verkoop-aan-consumenten/reclame-en-verleiden/online-beinvloeden/reviews-en-beoordelingen-gebruiken)) | Do not ask selectively (only happy customers). Never steer tone or content. Do not pressure removal of negative reviews. | Same direction. |

Consequence for the proposal "4 stars = 1 point, 5 stars = 2 points": it rewards staff for the rating, which pushes hosts to ask only happy groups. That is exactly the "selective soliciting" Google and the ACM forbid, and a review-driven chest is close to "a set number of reviews". Risk: Google can remove reviews or put a warning on the profile. The EUR 2 per review jar (decision 6) has the same problem, in a milder form.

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
- **One team, one chest.** Everyone benefits from the same fun chest, so a host on quiet weekday shifts is not behind a host on busy Saturdays.
- **No leaderboard, no per-host score** (already decided in the briefing; it also keeps us out of the Google "staff quota" zone).
- Room shout-outs are kudos only, not points. Rooms with more games will get more shout-outs; that is fine because nothing is won with them.

### D. Overall progress
- **Team rating card:** this year's average rating and number of reviews, next to last year's (from the same API call: all reviews carry a date). This is public information on Google anyway.
- **Milestones without a target:** "Review number 1,000 just came in" as a celebration. No "we need 50 this month".

### E. Fun chest: three options (decision for Rik, Victor, Gunnar)

| Option | How the chest fills | Pro | Con |
|---|---|---|---|
| **1. Recommended: fixed chest + celebrations** | Fixed monthly or quarterly budget, not linked to reviews. Reviews only drive the celebrations on screen. | Fully within Google and ACM rules. Simple. Gunnar's separate base budget fits. | Less direct "earn it" feeling. |
| 2. Chest per game, not per review | E.g. EUR 0.50 per game played, spent on team fun. | Rewards being busy and doing the work, not ratings. Fair across rooms. | Shows activity level; keep the amount off the room screens (briefing: no counts across days). |
| 3. Per review, any rating, team-level | Every review counts the same (1 point), 1 to 5 stars. | Rewards asking everyone, not just happy groups. | Still a "set number of reviews" style incentive; grey zone under Google policy. |
| ~~4. 4 stars 1, 5 stars 2~~ | | | **Not advised**: rewards the rating, i.e. selective asking. |

My advice: Option 1. If the team wants the "earn it" feeling, Option 2. Avoid 3 and 4.

### F. Make asking easy and non-selective (where the review volume really comes from)
- **Ask every group, same words.** A short host script at debrief: "If you enjoyed it, or have tips for us, we'd love a Google review." Covers both happy and unhappy guests.
- **QR card / sign at the exit** with the Google review link (same for everyone). It is an invitation for later: Google forbids pressuring guests to write the review while still on the premises, so hosts must not stand by while guests type.
- **Post-game e-mail from Quinbook to every booking** with the review link, if Quinbook supports it. Every guest gets it, so no selection by hosts. Check with Marcello.

## 3. What it takes

| Step | Needs | Effort |
|---|---|---|
| 1. Google API access | Rik: steps 1-3 in `reviews.md` (Business Profile manager account, Cloud project, access form). Google: 2-4 weeks. | Rik 30 min |
| 2. Highlights wall + celebration banner | API access; done in the cockpit | 1-2 days |
| 3. Room text match | Alias list per room from Rik/Marcello | 0.5 day |
| 4. Booking match | Uses the Quinbook client we already have; privacy check (first name matching in memory only) | 1 day |
| 5. Team rating card this year vs last year | API access | 0.5 day |
| 6. Fun chest display | Decision on option 1-3 first | 0.5-1 day |
| 7. Asking routine (script, QR, Quinbook e-mail) | Victor and captains; Marcello for the e-mail | outside the cockpit |

Steps 3-6 are beyond the current MVP list (element 10 = highlights only; element 11 = on hold). Build them only after Rik says go.

## 4. Data and privacy
- Read reviews live every 30 minutes; store no review text in a database.
- Store only what we derive ourselves, if needed: review id, date, stars, guessed room. No names, no text. Check this against Google's API policy ("no storing Content beyond 30 days, not aggregated") before building the year-on-year card from a store; computing it live from the API avoids the question.
- Booking match uses first names only, in memory, never written down.

## 5. Open questions for Rik
1. ~~Fun chest: option 1, 2 or 3?~~ Rik: option 1, fixed budget (2026-12-20). Open: amount and period (Gunnar), and what the screen shows (suggest: next team outing and its date, no euro amount).
2. Room aliases: what do guests call each room?
3. Can Quinbook send a post-game e-mail with a review link to every booking?
4. Does Victor agree with "celebrate, don't count per host"?
5. Restart the Google access request now (lead time 2-4 weeks)?
