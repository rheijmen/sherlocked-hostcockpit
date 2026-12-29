# Introduction video: the host desk cockpit

Status: finished. Rik approved the seventh cut with voice on 2026-12-18 ("Video is klaar"). Owner: the `video` stream (branch `stream/video`, briefing decision 35).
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

## Rik's answers (2026-12-16)
- Outline and the five proposals: approved ("Akkoord met voorstellen"). So: English only; the outlook line "More is on the way: faster ways to stay up to date on your room, and to report a problem"; ten seconds of The Alchemist as second room; the voice "Harriet - British Actress" after the first cut is approved; the title "Your shift, on one screen."
- Added by Rik: explain Sherlocked OS. It is an operating system in the real sense: the base layer that is taken care of, with the creative delivery running on top like apps, and a different face for each group of users. Line chosen by Rik ("the 14 second is great"): see cue `c0-os` in `VOICEOVER.md`.
- Fonts: Rik supplied Freight Big Pro files for the recording (not in git).

## First cut v1 (2026-12-16, no voice)
3 min 37 s, 1920x1080, English subtitles in a band under the picture, no audio. Sources in `src` (see its README), script in `VOICEOVER.md`, subtitles in `subtitles-v1.srt`. The MP4 (17.6 MB) is sent to Rik as a file, not in git.

What changed against the chapter table above:
- Length 3:37 instead of about 3:05. A first take with the full outline text ran 3:51; the script was shortened, and the Sherlocked OS line added about 20 seconds. The timing is an estimate (15 characters per second) until the voice exists.
- New cue after the title: Sherlocked OS, on the title card with "Part of Sherlocked OS".
- Chapter 1 shows the four sources one by one with a gold ring and a label (Quinbook, Roster, Host desk phone, Team messages).
- Chapter 2 also clicks The Architect, and shows "To pay on arrival" on a card without naming it.
- Chapter 3: the tab is called "Game", not "Game messages". Shown: the four steps, the invite with 15:33 for a 15:30 start, the QR code, the SMS/WhatsApp switch, the codename typed into step 4, then The Alchemist's invite.
- Chapter 4: the incoming call shows the booker's first name because the number matches a booking of today. "Send message" is not opened; "Call now" is.
- Chapter 5: the notice detail and the handover note use made-up staff text; the next morning is a cut with a title card "The next morning".
- Chapter 6: one sentence; the full contact list is not opened, "Open in Trello" is highlighted and not clicked.
- Chapter 7: the three questions appear as large lines over the page, then a short feedback is typed and sent (no mail leaves the recording).
- The picture is the page at 1.25x so the text can be read; the subtitles sit in a band below it, not over the page.

Not proven or still open:
- The pace of the real voice; the length will move with it.
- The hotline number in the picture is made up (020 000 0000). The real desk number could be shown if Rik wants it.
- Body text is not Freight Sans (not supplied).

## Second cut v2 (2026-12-16, no voice)
3 min 54 s, subtitles only. Subtitles in `subtitles-v2.srt`. Rik's feedback on v1 and what was done:
- "The intro is not good, there is no energy ... maybe a cliff hanger?": a cold open of five short lines on black (a busy afternoon, the next group needs its start message, the desk phone rings "Who is it?", lock 3 is stuck, "What if all of that was on one screen?"), then the title, then the cockpit opens at once. The phone question is answered in chapter 4 ("Remember the phone?").
- The Sherlocked OS line moved from the opening to its own card just before the feedback invitation, with three lines that come in one by one.
- The questions in the feedback part were hard to read: the backdrop behind them is now almost black.
- "Freight is not good ... I think it is freight-display-pro in the cockpit": correct, the cockpit asks for freight-display-pro and freight-sans-pro. Freight Big is no longer used. Those two families are not available to the recording (the web-font kit answers 404, no files supplied), so v2 shows the container's fallback fonts (Liberation Serif, Inter). To fix with the real font files.

## Third cut v3 (2026-12-16, no voice)
3 min 55 s, subtitles only, recorded on the cockpit at 6b53e0e: Playfair Display (titles) and Lato (text), which replaced the dead Adobe kit that day (Rik: "ik kies dan voor Playfair vanaf nu", via the orchestrator). The cards and subtitles use the same two families from `public/brand/fonts`. Subtitles in `subtitles-v3.srt`.
- Rik's pay-off (2026-12-16): "Sherlocked OS Cockpit. Your command center for magical moments." It is the end card and the last spoken line; the title card carries "Sherlocked OS Cockpit" under "Your shift, on one screen."
- Rik on the rest of v2: "Verder: Gaan". The cold open, the OS card and the feedback part are unchanged.
- Still open: Rik's explicit OK to spend ElevenLabs credits on the voice-over; the length (target was 2 to 3 minutes).

## Fourth cut v4 (2026-12-17, with voice)
3 min 50 s, 1920x1080, English voice-over and subtitles. The MP4 (23 MB) is sent to Rik as a file, not in git. Audio per cue in `audio/`, subtitles in `subtitles-v4.srt`.
- Rik's OK for the credits: "Stem inspreken" (2026-12-17).
- Voice: ElevenLabs "Harriet - British Actress" (aAsWcN5jdLdiYG7Hq0YL), model eleven_v4, generated in ten blocks (one per chapter, so the intonation carries through) and cut into one file per cue on ElevenLabs' word timestamps. 1,335 credits.
- The picture is the v3 picture with shorter silent stretches (typing the note and the feedback, the Alchemist detour); the OS card lines follow the voice.
- Not proven: nobody has listened to it yet. Checked by machine only: every cue file has sound, the longest stretch without voice is 5 s (typing the handover note), loudness about -16 LUFS. Cut points between cues sit in pauses of 0.04 to 0.5 s, so a clipped word edge is possible.

## Fifth cut v5 (2026-12-17, with voice)
3 min 44 s. Subtitles in `subtitles-v5.srt`. Rik's feedback on v4 and what was done:
- "Animate a generic Android smartphone that reads the QR code, and a simple tap on the link that appears opens up the SMS chat, with the correct text and recipient phone number filled in": at the Vault invite a phone slides in next to the QR code: camera with the code and a scan line, the link "Send SMS to +31 6 00000002", a tap, then the messages screen with the number and the invite text. The QR code, number and text on the phone are read from the cockpit page at that moment. The phone is a drawing in `src/shell.html`, not a real device; real phones word the link differently per brand.
- New voice lines there (Rik: the most secure way to start the conversation, the right number and the right time; a little time saved, but above all two small points of failure gone): cues `c3-qr`, `c3-tap`, `c3-safe`; `c3-why` shortened to "And every team gets the same strong start, whoever is hosting."
- "The cockpit is part of Sherlocked OS. Our operating system, then move on to 'This is a start'": cue `c7-os` is now that one sentence; the OS card shows "Sherlocked OS" and "Our operating system."
- Credits: 212 for the four changed cues (three generations), 1,547 in total.
- Not proven: nobody has listened to the voice yet; checked by machine only (every cue file has sound, longest stretch without voice 4.7 s).

## Sixth cut v6 (2026-12-18, with voice)
3 min 45 s. Subtitles in `subtitles-v6.srt`. Rik on v5: the top of the phone with its camera sat over crucial elements, "haal de camera gewoon weg"; the rest "Top". Done: the camera hole is gone from the phone drawing. Same voice files, no credits.

## Seventh cut v7 (2026-12-18, with voice)
3 min 45 s. Subtitles in `subtitles-v7.srt`. Rik on v6, with a screenshot: the top edge of the phone showed in the subtitle band during the whole video. Cause: the phone waits below the picture until its scene, and after it was enlarged its top edge reached into the band. Fixed: it waits further down and is invisible until it slides in. This was also what Rik meant on v5 (I had removed the camera dot instead; that stays removed). Checked on eleven frames across the video: the band is clear. Same voice files, no credits.

## Approved (2026-12-18)
Rik approved the seventh cut ("Video is klaar"): 3 min 45 s, 1920x1080, voice-over and subtitles. The MP4 was sent to him as a file and is not in git; `src/run.sh` records it again from these sources and the audio in `audio/`. ElevenLabs credits used in total: 1,547.
