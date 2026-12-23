# Stream: Google review highlights (spike test 7)

Branch: `stream/reviews`. Status: **Google approved the access request (Rik, 2026-12-23).** Approval seen by Rik, not checked by us: confirm that the project quota shows 300 QPM. First live reviews read passed on 2026-12-23 (see "First live calls"). Not proven yet: reading on a schedule with a refresh token, step 4F below, then the first live read. Integration design: `reviews-plan.md`, section 3. Fun chest / review jar out of scope.

## Goal
Pass if we can fetch new Google reviews for the Sherlocked location(s) with rating, reviewer first name, text and date on a schedule, and know the access route and its lead time.

Scope (Rik, 2026-12-08): highlights only, positive Google reviews, newest first, reviewer first name. Tripadvisor and the EUR 2 jar are out.

## How this was checked
`developers.google.com` is blocked by this session's network (DNS fails), so the doc pages could not be opened directly. Sources used instead:
- Google's doc text via Context7 (index of developers.google.com/my-business and /maps/documentation/places). Each fact below names the page it came from.
- Google's machine-readable API schemas, fetched live from the API hosts: `places.googleapis.com/$discovery/rest?version=v1` (revision 20261206) and `mybusinessnotifications.googleapis.com/$discovery/rest?version=v1`.
- The API hosts themselves answer: `mybusiness.googleapis.com` gives 401 (needs auth), `places.googleapis.com` gives 403 (needs key). So nothing blocks the real calls once we have credentials.
- Forum and vendor claims via web search snippets only (full pages blocked). Marked as such.

## Findings
| Question | What was tried | Result | Evidence | Conclusion |
|---|---|---|---|---|
| Which call lists all our reviews? | Doc text | `GET https://mybusiness.googleapis.com/v4/accounts/{a}/locations/{l}/reviews`. `pageSize` max 50, `pageToken`, `orderBy` = `updateTime desc` (default), `rating`, `rating desc`. Response: `reviews[]`, `averageRating`, `totalReviewCount`, `nextPageToken`. Only for verified locations. `batchGetReviews` does up to 50 locations in one call. | /my-business/reference/rest/v4/accounts.locations.reviews/list, .../accounts.locations/batchGetReviews | **Documented.** One call per poll is enough (pageSize 10, newest first). |
| Which fields come back? | Doc text | `reviewId`, `reviewer.displayName`, `reviewer.isAnonymous`, `reviewer.profilePhotoUrl`, `starRating` (`ONE`..`FIVE`), `comment`, `createTime`, `updateTime`, `reviewReply`, `reviewMediaItems`, `reviewReplyUrl`. `displayName` holds the real name only if `isAnonymous` is false. No separate first-name field. | /my-business/reference/rest/v4/accounts.locations.reviews | **Documented.** All four fields we need exist. First name = first word of `displayName` (our own rule). |
| Is v4 reviews deprecated? | Doc text, search | The reference is live and has no deprecation notice in the text we saw. 2026 guides say reviews still live on v4; Q&A API was the one shut down (2025-11-03). Google change log not readable here. | as above; web snippets | **Likely live, not deprecated.** Medium-high confidence. |
| What access is needed? | Doc text | Per Google Cloud project. Apply with the "GBP API contact form", option "Application for Basic API Access", giving the project number. Requirements: you manage a Business Profile that is verified and active for 60+ days, with a website listed on it. Apply from an email address that is owner/manager on the profile. Status: quota 0 QPM = not approved, 300 QPM = approved. Do not use the quota-increase form. | /my-business/content/prereqs, /my-business/content/limits | **Documented.** One approval for the project. |
| Do reviews need a separate allowlist? | Search | Google's FAQ (snippet only) says an approved application gets "a standard default quota for all eight APIs", v4 with Reviews among them. The Aug 2026 forum thread (discuss.google.dev/t/.../389462) is mainly a still-pending applicant who cannot enable v4 at all; one reply says v4 gave 404 "Method not found" even after approval. No Google answer. | FAQ snippet; forum snippet | **Not confirmed, probably not.** v4 seems hidden until approval. We will only know after approval: first call is the test. |
| Is the reviews API visible before approval? | Rik searched "my business" in the Cloud Console API library (2026-12-07, new project, no access request yet) | 7 APIs listed: Q&A, Lodging, Verifications, Notifications, Place Actions, Account Management, Business Information. **No "Google My Business API" (v4, the one with reviews).** Same 7 as Google's public API directory. | Rik's screenshot; googleapis.com/discovery/v1/apis | **Confirmed: v4 is hidden until approval.** Nothing to enable for reviews yet. |
| Lead time? | Doc text, search | Google says a follow-up email comes after review; guides quote about 14 days; forum user still waiting after 10+ business days, told 7-10 more. One guide claims slower reviews since Sep 2026 (unverified). | /prereqs; web snippets | **Plan for 2-4 weeks.** Apply now. |
| Quota? | Doc text | Business Profile APIs default 300 QPM per project. The limits table does not list v4 separately. | /my-business/content/limits | Far above our need (2 calls per hour). |
| OAuth model? | Doc text | Only OAuth user consent with scope `https://www.googleapis.com/auth/business.manage` (or legacy `plus.business.manage`). Docs show offline access: a profile owner/manager signs in once, we keep the refresh token server side. Docs show no service-account route; service accounts are not managers of a profile. | /my-business/content/implement-oauth; reviews.list scopes | **Refresh token of a profile manager.** Use a dedicated Google account added as manager, not someone's personal account. |
| Read-only possible? | Doc text | There is **no read-only scope**. `business.manage` also allows replying to and deleting replies on reviews (`updateReply`, `deleteReply`). | reviews reference | Risk against the read-only rule. Mitigation: our code only ever calls `GET .../reviews`; a dedicated manager account limits damage; never call any other method. Flag to Rik. |
| Can we be pushed instead of polling? | Live schema | Notifications API can post `NEW_REVIEW` / `UPDATED_REVIEW` (not deprecated) to a Google Pub/Sub topic. | mybusinessnotifications discovery doc | Possible, but needs Pub/Sub plus a push endpoint. **Not worth it**: polling is 1 cheap call. |
| Storing review data? | Doc text | GBP policy: no caching except limited amounts "only to improve the performance", "no more than 30 calendar days", stored securely, not manipulated or aggregated. | /my-business/content/policies | We can hold the last response briefly. Our own rule (48 h, CLAUDE.md) is stricter, keep that. |
| Fallback: Places API (New) | Live schema + doc text | `GET places.googleapis.com/v1/places/{placeId}` with field mask `reviews`. **Max 5 reviews, "sorted by relevance"**; the live schema has no sort parameter on `places.get`. Fields: `rating`, `text`, `originalText`, `authorAttribution.displayName`, `publishTime`, `relativePublishTimeDescription`, `googleMapsUri`. Billed as **Place Details Enterprise + Atmosphere** SKU (price not verifiable here, pricing page blocked). Terms: no caching except place ID; must show author attribution (at minimum avatar) and the Google logo when shown without a map. API key, no Google approval needed. | places discovery (GoogleMapsPlacesV1Place.reviews); /places/web-service/place-details; /places/web-service/policies | **Weak fallback.** Not "newest first", may miss new reviews, cannot be cached, and needs attribution UI. OK only as a stopgap. |
| Fallback: widget service | Search (vendor pages not readable) | Featurable: free plan, JSON endpoint per widget, React lib; claims more than 5 reviews (probably via owner's Business Profile connection, unconfirmed). EmbedSocial: owner connection, free plan syncs every 24 h, no documented reviews JSON endpoint found. Trustindex, Elfsight: no JSON API found. | featurable.com/docs, embedsocial.com/gbp/api (snippets) | **Possible stopgap**, but adds a third party that holds a Google grant on our profile and review data. Check its terms before use. Not recommended unless Google access stalls past January. |
| Highlight logic works on the documented shape | Spike `spikes/reviews/highlights.mjs` on a synthetic sample in the v4 shape (invented names) | Filters, first name, anonymous handling, translated-comment cleanup, sort by `createTime` all behave as intended. An old review edited yesterday is correctly left out. | `node highlights.mjs sample-v4.json --now=2026-12-07T12:00:00Z` | **Proven on synthetic data only.** Real response not seen yet. |

## Proposal
- **Highlight rule: 5 stars with text.** The 4-star case in the sample ("fun, but it was very hot in the room") shows why 4-star is risky on a staff screen: they are often mixed. Rating-only reviews have nothing to show. Easy to switch to 4-5 later (one setting).
- **Show:** up to 5 highlights from the last 30 days, newest first by `createTime` (not `updateTime`, which the API sorts by, so edited old reviews do not jump to the top). First name only; anonymous reviewer shows no name. If a comment has Google's "(Original)" marker, show the original text.
- **Polling: every 30 minutes**, separate from the 5-minute booking loop. One call (`pageSize=10`, newest first). New reviews arrive a few a day; 5 minutes adds nothing.
- **Retention:** store nothing in a database. Keep the last good response only as the "last known data" fallback, max 48 h (our rule; Google allows 30 days). If the call fails, show the last highlights with a timestamp, or hide the block. Never a blank page.
- **Locations:** if Sherlocked has more than one Business Profile location, use `batchGetReviews` (one call) or one call per location. Rik to confirm how many.

## Needs from Rik
Do these in order. Nothing is submitted on your behalf. No keys in chat.

**1. Pick the Google account (5 min)**
- Best: a dedicated account, for example a new Google account or a Workspace address like `cockpit@...`, used only for this. Reason: the access we get also allows replying to reviews, so it should not be someone's personal account.
- In Business Profile (search "Sherlocked" on Google while logged in as the owner, then the three dots, "Business Profile settings", "Managers"), add that account as **Manager** (not Owner).
- Check while you are there: the profile is **verified**, has the **website** filled in, and has existed 60+ days. Tell us how many locations (Beurs only, or more).

**2. Create the Google Cloud project (10 min)**
- Go to console.cloud.google.com, logged in as that same account.
- Top bar, project picker, "New project". Name: `sherlocked-hostcockpit`. No organisation needed. Create.
- On the project dashboard, copy the **Project number** (digits, not the project ID). You need it in step 3.
- Billing: the docs we read do not mention a charge for the Business Profile API; if the console asks for billing, stop and tell us.

- Expected: you will **not** find a "Reviews" or "Business Profile" API to switch on yet. The Business Profile APIs live under "APIs & Services" > "Library" (search "My Business"), not under "Google Maps Platform", which only lists Maps APIs such as Places. The v4 API that holds reviews ("Google My Business API") is reported to stay hidden until Google approves the request in step 3. Do not enable Places API or add billing for this.

**3. Apply for API access (10 min)**
- Search "GBP API contact form" or go via developers.google.com/my-business/content/prereqs, link "GBP API contact form".
- Choose **"Application for Basic API Access"** (not "quota increase").
- Use the email address that is manager on the profile (step 1).
- Text you can paste where it asks for the use case (adjust if a field asks something else):

  > We are Sherlocked, an escape room company in Amsterdam (website: [your website]). We are building an internal, read-only dashboard for our own staff that runs on our own room computers. It shows the most recent positive Google reviews of our own Business Profile location so hosts see guest feedback. We only call accounts.locations.reviews.list for our own verified location, about twice per hour. We do not manage profiles of other businesses, do not post or reply via the API, and do not store review data beyond a short cache. Google Cloud project number: [number]. Business Profile: [name and address as on Google].

- Submit. Expect an email; Google says check the quota: 0 QPM = waiting, 300 QPM = approved. Plan 2-4 weeks.

**4. After approval: connect Google (started by Rik, 2026-12-23)**
Checked against Google's pages on 2026-12-23 (/my-business/content/basic-setup, support.google.com/cloud/answer/15549945).
- A. In the approved project, enable: Google My Business API, My Business Account Management API, My Business Business Information API. The first one showing up in the library is itself a sign of approval.
- B. OAuth audience: **Internal** if offered (project belongs to the Workspace organisation, sign in with an account of that organisation). Otherwise **Personal**: only the Google account that created it can sign in, no 7-day expiry, no verification, and it cannot be changed later. Not External/Testing (refresh token expires in 7 days).
- C. OAuth client, type Web application, redirect URI `https://developers.google.com/oauthplayground`. The client secret is shown once: password manager only.
- D. First call in the OAuth Playground, flow "Client-side" (needs the client ID only), scope `https://www.googleapis.com/auth/business.manage`: GET `https://mybusinessaccountmanagement.googleapis.com/v1/accounts`.
- E. Then: locations (`mybusinessbusinessinformation.googleapis.com/v1/accounts/{id}/locations?readMask=name,title`), then one page of reviews (the pass/fail). No review text or names in chat.
- F. Last: server-side flow for the refresh token; Rik enters client ID, secret and refresh token in Vercel himself.

**Decision for you:** OK with the 5-stars-with-text rule and 30-minute polling? OK that the granted access technically allows replying to reviews (our code will never do it)?

## Update 2026-12-23: Google's pages read directly
`developers.google.com` is now allowed, so the pages were read in full instead of through Context7.

| Point | What Google's page says | Consequence |
|---|---|---|
| New Reviews API | `businessprofilereviews.googleapis.com`, `v1alpha`, announced 2026-12-08. Same scope and approval, no account id in the path, `starRating` as a number, separate summary call (/content/reviews-api, /content/reviews-migration) | Newer, but alpha |
| Is alpha usable? | "Don't use alpha features in production integrations"; can change or stop with 30 days' notice (/content/api-versions) | **Build on v4.9.** "No deprecation of these methods is announced at this time" (/content/reviews-migration) |
| Separate allowlist for reviews? | Approval gives the default quota for all seven APIs, Google My Business API included (/content/faq, /content/basic-setup) | The forum claim looks wrong; the first call settles it |
| Workspace accounts | 403 PERMISSION DENIED if Google Business Profile is turned off for the account in the Workspace admin (/content/support) | Check this first if the call fails |
| Refresh token | Expires in 7 days while the consent screen is External and in "Testing" (/identity/protocols/oauth2) | Use Internal, or publish the app |
| Push notifications | Work through Pub/Sub, ownership rule tightened per 2027-01-31 (/content/latest-updates) | Not needed; we poll |
| Storage | At most 30 days, secure, "cannot be manipulated or aggregated in any way" (/content/policies) | Short cache only; no own statistics from stored reviews |

## First live calls (Rik in the OAuth Playground, 2026-12-23)
| Call | Result | Conclusion |
|---|---|---|
| Account Management, `GET /v1/accounts` | 200, one account of type PERSONAL (Rik's own login) | Login, scope and project work |
| Business Information, `GET /v1/accounts/-/locations` | 200, `totalSize` 1: "Sherlocked \| Escape Room Amsterdam", `locations/12652808585838163393` | One profile for this login. No separate Brain Fog profile visible to it, so the room cannot come from the location |
| Reviews v4, `GET .../reviews?pageSize=1`, first try | 403 `SERVICE_DISABLED` | Google My Business API was not enabled yet; Rik enabled it |
| Same call, second try | **200.** One review of the evening before, `starRating` "FIVE", `comment`, `reviewer.displayName`, `createTime`, `updateTime`, `nextPageToken`; `totalReviewCount` 1548, `averageRating` 4.8 (sent as 4.800000190734863, so round it) | **Spike test 7: the read passes.** All needed fields are there. No separate reviews allowlist needed: the forum claim is refuted for our project |

Seen in that one review (no guest data recorded here): the text names the room, and the guest names a host unprompted. So the room match on text works in at least one real case. `isAnonymous` was absent, so treat absent as not anonymous.

## Not proven yet
- Reading on a schedule: needs the refresh token (step 4F).
- Exact format of translated comments ("(Translated by Google)" / "(Original)"): from memory and forum reports, not in the docs we could read. Code handles both cases and falls back to the raw text.
- Places API price per 1,000 calls and free cap: pricing page blocked here.
- Widget services' terms and whether they really return more than 5 reviews.

## Blockers recorded
- Network: `developers.google.com` and `discuss.google.dev` are not reachable from this session (DNS). Worked around with Context7 and live discovery docs. If you want the pages checked directly, allow those hosts in the environment's network settings.
