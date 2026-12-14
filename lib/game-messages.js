// Game messages per room (Rik, 2026-12-14): texts the host sends from the desk phone around a game.
// Data-driven so rooms plug in: { id, label, when, text, needsInput? }. The cockpit sends nothing and stores
// nothing; the contact modal fills the text and the QR. Texts are Rik's, verbatim (English).
//
// when rules (easy to change):
//   { type: 'before', minutes }               send N minutes before the booked start
//   { type: 'start', offset, turboOffset }    send at start + offset minutes (Turbo shifts: start + turboOffset)
//   { type: 'after', key }                    reply-driven, no clock time (key names the i18n line)
//   { type: 'tbd' }                           not decided yet (see docs/OPEN-FOR-RIK.md)
// Placeholders: [insert time] / STARTTIME = booked start HH:MM; [Insert name] = the team's codename (needsInput).

export const GAME_MESSAGES = {
  vault: [
    { id: 'invite', label: 'Invite', when: { type: 'before', minutes: 60 },
      text: 'Team, you have been selected as an elite crew of professional thieves for a special assignment. Be at the 5th floor of the Bijenkorf Q-park parking lot at [insert time] precisely and await further instructions.\nPlease confirm this message.' },
    // Assumption pending Rik's confirmation: normal games start on the full hour, so :03 = start + 3; Turbo: at the start.
    { id: 'start', label: 'Start', when: { type: 'start', offset: 3, turboOffset: 0 },
      text: 'Are you in position?' },
    { id: 'codename', label: 'Codename', when: { type: 'after', key: 'gmAfterReply' },
      text: 'Good. what codename will you be using for this mission?' },
    { id: 'walkie', label: 'Walkie', when: { type: 'after', key: 'gmAfterCodename' }, needsInput: '[Insert name]',
      text: 'Alright, Team [Insert name] Call me Alpha. Go to the 4th floor. Find RLBJ65. Inside the trunk you will find a safer way to communicate. Contact me with it once you have found it. Be aware that the clock is ticking...' },
  ],
  alchemist: [
    { id: 'invite', label: 'Invite', when: { type: 'tbd' },
      text: "Dear Alchemists,\n\nVery soon, when the rare planetary alignment that's currently forming reaches its zenith, our lady Mary Sidney will at long last attempt the perilous ritual of Ascension.\n\nCareful divination has revealed that you and your companions appear to be the energetically ideal protectors to guard the centerpiece during this hazardous and volatile ceremony. A high honour, and not without risk.\n\nI'll share with you some background information. It's only fair that you know what you're getting yourselves into.\n\nPlease be at Beursplein 1 at STARTTIME and wait to be picked up.\n\nKind regards,\n\nM.C.\nAssistant to Lady Sidney\n\nPs it may be wise to visit the lavatory before the ritual, as any excess fluids present may disturb the delicate balance of waves, atoms and frequencies in Lady Sidney's lab." },
  ],
};

export const hasGameMessages = (room) => Boolean(GAME_MESSAGES[room]?.length);

// The functions below are also sent to the browser (Function.toString), so they stay self-contained.

// "2026-12-12T19:00:00" + minutes -> "HH:MM" (local wall-clock strings, no time zones).
export function gmClock(startIso, plusMin) {
  const [h, m] = String(startIso).slice(11, 16).split(':').map(Number);
  let t = ((h * 60 + m + plusMin) % 1440 + 1440) % 1440;
  return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

// Fill the start time; the codename only when given (else the placeholder stays, so the host sees it).
export function gmFill(msg, startIso, name) {
  let s = msg.text.split('[insert time]').join(gmClock(startIso, 0)).split('STARTTIME').join(gmClock(startIso, 0));
  if (msg.needsInput && name) s = s.split(msg.needsInput).join(name);
  return s;
}

// Minute offset from the start at which a message is due, or null when it is not clock-driven.
export function gmAt(msg, turbo) {
  const w = msg.when || {};
  if (w.type === 'before') return -w.minutes;
  if (w.type === 'start') return turbo ? (w.turboOffset || 0) : (w.offset || 0);
  return null;
}

// The message due now: the last clock-driven one whose time has come (or the first while it is still ahead),
// only from an hour before the first one until the game is over (gameMinutes after the start). Else null.
export function gmDue(list, startIso, nowIso, turbo, gameMinutes) {
  const mins = (iso) => { const d = String(iso); return (Date.parse(d.slice(0, 10) + 'T00:00:00Z') / 60000) + Number(d.slice(11, 13)) * 60 + Number(d.slice(14, 16)); };
  const diff = mins(nowIso) - mins(startIso);
  const timed = list.map((m, i) => ({ i, at: gmAt(m, turbo) })).filter((x) => x.at != null).sort((a, b) => a.at - b.at);
  if (!timed.length || diff < timed[0].at - 60 || diff > (gameMinutes || 90)) return null;
  let due = timed[0].i;
  for (const x of timed) if (diff >= x.at) due = x.i;
  return due;
}
