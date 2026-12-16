# Introduction video: sources

Run `./run.sh` (optionally `OUT=... FONT_DIR=... ./run.sh`). It starts the recording server, records, and stops the server.

| File | What |
|---|---|
| `script.cjs` | The voice-over text, one cue per stretch of speech. Also the subtitles. |
| `fixture.mjs` | All data in the picture, made up: bookings, hosts, hotline calls, voicemail, notices, contacts. |
| `server.mjs` | Recording-only server. Renders the real cockpit pages with the repo's own renderer and view logic (`lib/render.js`, `lib/view.js`, unchanged) from the fixture, and answers the calls the page makes while open. |
| `shell.html` | The picture around the cockpit: pointer, highlight ring, chapter label, subtitles, title and end card. |
| `record.cjs` | Drives the page with Playwright, captures 1920x1080 at 30 fps (CDP screencast into ffmpeg) and, when `../audio/<cue id>.mp3` exists, lays the voice-over under it. |
| `run.sh` | Runs it all. Output goes to `OUT` (not in git). |

## What is recorded
The real page code, fed with made-up data. Nothing is read from or sent to Quinbook, L1nda, Voys, Telegram,
Edge Config, the store or the mail service; `run.sh` starts the server with an empty environment. No product code is changed.

| Call from the page | Answer in the recording | Effect on screen |
|---|---|---|
| `/vault` (and the other rooms) | the real page after 4.3 s | the staged loading texts, as when Quinbook answers |
| `/api/view` | main block, notices or hotline card from the fixture | refresh and hotline names work |
| `/api/person` | bookings and call history of that made-up number, 0.9 s late | the person card with its look-up line |
| `/api/live` | a ringing call while the recorder says so | the incoming call line and the ringing row |
| `/api/handover` | kept in memory; the product's own text check | writing a note, and the envelope the next morning |
| `/api/feedback` | "Thanks, your feedback has been sent." | no mail is sent |

Links to Quinbook and Trello are never followed (blocked in the recorder).

## Clock
The story runs on Thursday 17 December 2026 from 14:42 (not a Turbo day, so the Vault invite says start + 3 minutes)
and jumps to Friday 10:12 for the handover note. The server and the page share one fake clock: the server puts a
small script in the page head that shifts `Date`.

## Fonts
The cockpit loads Freight from a web-font kit (`use.typekit.net/xtx0tcx.css`). From the recording session that kit
answered 404, so the page fell back to Georgia and the system sans. Rik supplied Freight Big Pro files (2026-12-16);
pass their folder as `FONT_DIR` and the server serves Light, Book and Black as the heading font. The files are
licensed and are not in git. The body font stays the system sans (Freight Sans was not supplied).

## Known differences from the live cockpit
- All names, numbers, bookings, calls, voicemail, notices and contacts are made up. The hotline number shows as 020 000 0000.
- Headings in Freight Big Pro instead of Freight Display Pro; body text in the system sans.
- The page is recorded at 1536x864 CSS pixels, scaled 1.25x, so the text is readable in a video. The bottom 86 pixels are the subtitle band.
- The handover note is shown the next morning by switching the fake clock; the live page keeps it in the store for 48 hours.

## To change something
- A line: change it in `script.cjs`, then record again (`UNTIL=<cue id>` stops after that cue for a quick look).
- What is clicked or highlighted: the scenes in `record.cjs`, one block per chapter.
- After the cockpit changes: record again; selectors that no longer exist make the run stop with `fail.png` in `OUT`.
