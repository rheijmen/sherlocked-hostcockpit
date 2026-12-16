# Introduction video: the host desk cockpit

Status: outline, waiting for Rik's approval (2026-12-16). Owner: the `video` stream (branch `stream/video`, briefing decision 35).
Nothing is recorded and no credits are spent before Rik says yes.

## Goal
Hosts see in about three minutes what the cockpit does for them and want to use it:
1. It is one communication hub: bookings, roster, the host desk phone and team messages on one screen.
2. It helps in their own room, above all with the start messages of The Vault: faster, and the same quality from every host.
3. It is theirs to improve: the feedback button is an open invitation.

## Format (defaults, to confirm with Rik)
- Length: about 2.5 to 3 minutes. Short chapters, one idea each.
- Picture: the room computer screen, 1920x1080, the cockpit full screen as a host sees it, with a visible pointer (the gold circle from the sales shop video).
- Sound: calm voice-over, no music. Subtitles burned in.
- Language: English only, as in the sales shop video; the cockpit is recorded in English.
- Style: the cockpit's own black and gold; a title card and an end card; a short caption (3 to 5 words) per step.
- Data: made-up names, numbers, bookings, calls and voicemail only. See "How it is recorded".

## Chapters

| # | Time | What you see | Voice-over (gist) |
|---|------|--------------|-------------------|
| 0 | 0:00-0:08 | Title card, black and gold: "Your shift, on one screen." | "Everything you need for your shift, on one screen." |
| 1 | 0:08-0:30 | The room computer opens the cockpit: the friendly loading texts, then the Vault page. Four short highlights, one after the other: the booking cards, the host line, the Host desk hotline, the yellow bar | It opens by itself on your room computer. One page brings together what used to live in four places: the bookings from Quinbook, the roster, the calls and voicemails of the host desk phone, and the messages from the team. |
| 2 | 0:30-0:55 | The room at a glance: the game now playing with its time bar, the reset row with its countdown, the next game with players, language and the note in plain sight, a free slot. The other rooms as small cards on the right; one click makes a room the main card. "Open in Quinbook" | Your room at a glance: who plays now, how long your reset is, who comes next, in which language and with which note. The other rooms are one click away. Need the booking itself? Open it in Quinbook. Nothing here changes a booking: the cockpit only reads. |
| 3 | 0:55-1:45 | The Vault start messages. Click the time or name on the next booking: the person card opens on "Game messages". Steps 1 to 4 (Invite, Start, Codename, Walkie). Invite: the text with the meeting time already filled in; the QR code; a caption "Scan with the host desk phone". Step 4: type the codename, the text and the QR follow | The best example is The Vault. The start messages are ready, in the right order, with the right time already filled in. Scan the QR code with the host desk phone and the message is ready to send. No copying, no typing, no wrong time. It saves time, but above all every team gets the same strong start, whoever is hosting. The cockpit sends nothing itself: you stay in control. |
| 4 | 1:45-2:10 | The Host desk hotline: an incoming call lights up the bar and the hotline card. Then the list: a missed call, an answered call, a voicemail with its two-line preview. Click the voicemail row: the person card with the voicemail text, this caller's booking, and the tabs "Send message" and "Call now" | The host desk phone is on your screen too. You see a call coming in, and what you missed. A voicemail is written out for you. One click shows who called, which booking it is about, and how to call or text back. |
| 5 | 2:10-2:35 | Team messages. The yellow bar at the top: click a notice, the detail opens. Then the envelope at "Tomorrow": write a short note for the next host. Cut to the next day: the envelope on the screen, opened, the note | The yellow bar at the top is for the whole host team: a fault, a message from a captain or from management. Click it for the details. And you can leave a note for the host after you: click the envelope at Tomorrow. They find it when they start. |
| 6 | 2:35-2:45 | "Who to contact": the rows that apply right now, "Open in Trello" | Something wrong and you need someone? Who to contact shows who to reach right now, and how. |
| 7 | 2:45-3:05 | The feedback button at the side opens. Three short lines appear as captions: "What do you repeat every shift?", "What goes wrong easily?", "What would make your work more fun?" | This is a start, and more is coming (wording: question 2 for Rik). What we most want to know is what you run into in your work as a host. What do you do again and again? What goes wrong easily? What would make your shift more fun? Tell us with the feedback button at the side. |
| 8 | 3:05-3:12 | End card: "cockpit.sherlocked.nl · Tell us what you run into" | "It is your cockpit. Help us make it better." |

## Features worth showing that hosts would not find by themselves
- The time, the name and the phone number on a booking card are clickable: they open the person card.
- The numbered game messages with the time filled in, and the QR code for the host desk phone.
- A voicemail row in the hotline list opens the full text, with the caller's booking next to it.
- The yellow bar is clickable: a notice can carry a detail and a link.
- The envelope at "Tomorrow" for a note to the next host.
- The small room cards on the right are clickable; the page returns to your own room by itself.
- "Open in Quinbook" and "Open in Trello".
- The feedback button at the side.

## Not shown
- Mrs. Hudson (parked, decision 34): not in the picture and not named.
- Admin screens in Sherlocked OS, the access page and the login.
- The phone layout, the shared desk page and the Dutch version (one sentence at most, see question 1).
- Anything that is not live in production today.

## How it is recorded (same method as the sales shop video)
1. A local render of the cockpit pages with made-up data only: the repo's own page renderer, fed by a recording-only fixture in `docs/video/src`. The few calls the page makes while open (refresh, person card, live call, handover note, feedback) are answered by the recording script in the browser. No call to Quinbook, L1nda, Voys, Telegram, Vercel or the mail service; no product code is changed; no feedback mail is really sent.
2. Playwright drives the page and records 1920x1080 at 30 fps; a shell page adds the pointer, the captions, the title and the end card.
3. First cut without voice (subtitles only), sent to Rik as an MP4 file. Not in git.
4. After Rik's OK on the cut and on the credits: voice-over with ElevenLabs, laid under the picture; second cut.
5. Sources and a README stay in `docs/video/src`, so the video can be recorded again when the cockpit changes.

Made-up data in the picture: host first names (for example Robin, Noor, Sam, Jesse), guest first names, phone numbers in the 06 00000000 style, a fake voicemail, a fake notice ("The Vault, lock 3 sticks today") and fake "Who to contact" rows.

## Questions for Rik
1. Language: English only, as in the sales shop video? (The cockpit is English by default.)
2. The outlook in chapter 7. Mrs. Hudson is parked, so it is not named. Proposed wording: "More is on the way: faster ways to stay up to date on your room and to report a problem." Is that right, or should the video only say "more is coming" without naming anything?
3. Rooms: The Vault is the lead example. Show a second room briefly? Proposal: ten seconds of The Alchemist (its own colour, its own invite text) to show every room has its own page. The Architect and Brain Fog have no game messages yet.
4. Voice: the same ElevenLabs voice as the sales shop video ("Harriet - British Actress")? Estimate: about 2,500 to 3,000 credits for the first full version; nothing is generated before the first cut is approved.
5. Title line: "Your shift, on one screen." or Rik's own line.
