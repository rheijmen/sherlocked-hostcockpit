// Voice-over script for the host cockpit introduction video. One cue = one stretch of speech.
// The recorder (record.cjs) shows each cue as subtitles and holds the picture for its length;
// when ../audio/<id>.mp3 exists, that file's length is used instead of the estimate.
const C1 = "1 · One page for your shift", C2 = "2 · Your room at a glance", C3 = "3 · The Vault start messages",
  C4 = "4 · The host desk phone", C5 = "5 · Messages for the team", C6 = "6 · Who to contact", C7 = "7 · Your turn";
module.exports = [
  { id: "c0-a", chapter: "", text: "A busy afternoon. Your team is still in the room." },
  { id: "c0-b", chapter: "", text: "The next group needs its start message." },
  { id: "c0-c", chapter: "", text: "The desk phone rings. Who is it?" },
  { id: "c0-d", chapter: "", text: "And lock three is stuck." },
  { id: "c0-e", chapter: "", text: "What if all of that was on one screen?" },
  { id: "c0-title", chapter: "", text: "This is the host desk cockpit." },

  { id: "c1-open", chapter: C1, text: "It opens by itself on your room computer." },
  { id: "c1-hub", chapter: C1, text: "One page brings together what used to live in four places." },
  { id: "c1-book", chapter: C1, text: "Your bookings from Quinbook." },
  { id: "c1-roster", chapter: C1, text: "The roster: who is hosting now, and who comes next." },
  { id: "c1-phone", chapter: C1, text: "The calls and voicemails of the host desk phone." },
  { id: "c1-team", chapter: C1, text: "And the messages from the team." },

  { id: "c2-now", chapter: C2, text: "Your room at a glance. Who is playing now, and how much time is left." },
  { id: "c2-next", chapter: C2, text: "How long your reset is. And who comes next: players, language, and the booking note in plain sight." },
  { id: "c2-rooms", chapter: C2, text: "The other rooms are one click away. Every room has its own page, in its own colour." },
  { id: "c2-qb", chapter: C2, text: "Need the booking itself? Open it in Quinbook. The cockpit only reads: it never changes a booking." },

  { id: "c3-click", chapter: C3, text: "The best example is The Vault. Click the time or the name on your next booking." },
  { id: "c3-steps", chapter: C3, text: "The start messages are ready, in the right order." },
  { id: "c3-time", chapter: C3, text: "The invite already carries the right meeting time, also on a Turbo day." },
  { id: "c3-qr", chapter: C3, text: "Scan the QR code with the host desk phone." },
  { id: "c3-tap", chapter: C3, text: "Tap the link, and the text message opens: the right number, the right text, the right time." },
  { id: "c3-safe", chapter: C3, text: "It is the most secure way to start the conversation. It saves a little time, but above all it takes away two small points of failure: a wrong number, and a wrong time." },
  { id: "c3-walkie", chapter: C3, text: "For the last message, type the team's codename once." },
  { id: "c3-why", chapter: C3, text: "And every team gets the same strong start, whoever is hosting." },
  { id: "c3-control", chapter: C3, text: "The cockpit sends nothing by itself. You stay in control." },
  { id: "c3-alch", chapter: C3, text: "The Alchemist has its invite ready in the same way." },

  { id: "c4-ring", chapter: C4, text: "Remember the phone? It is on your screen too. You see the call coming in, and who it is." },
  { id: "c4-list", chapter: C4, text: "You see what was missed or answered. A voicemail is written out for you." },
  { id: "c4-person", chapter: C4, text: "One click shows the full message, the booking it is about, and how to call or text back." },

  { id: "c5-bar", chapter: C5, text: "The yellow bar at the top is for the whole host team. Click a notice for the details." },
  { id: "c5-env", chapter: C5, text: "You can also leave a note for the host after you. Click the envelope next to Tomorrow." },
  { id: "c5-write", chapter: C5, text: "Write it, and save." },
  { id: "c5-next", chapter: C5, text: "The next morning, your colleague finds the note waiting." },

  { id: "c6-who", chapter: C6, text: "Need someone? Who to contact shows who you can reach right now, and how." },

  { id: "c7-os", chapter: "Sherlocked OS", text: "The cockpit is part of Sherlocked OS, our operating system." },

  { id: "c7-more", chapter: C7, text: "This is a start. More is on the way: faster ways to stay up to date on your room, and to report a problem." },
  { id: "c7-ask", chapter: C7, text: "What we most want to know is what you run into in your work as a host." },
  { id: "c7-q1", chapter: C7, text: "What do you do again and again?" },
  { id: "c7-q2", chapter: C7, text: "What goes wrong easily?" },
  { id: "c7-q3", chapter: C7, text: "And what would make your shift more fun?" },
  { id: "c7-send", chapter: C7, text: "Tell us with the Feedback button at the side." },

  { id: "c8-end", chapter: "", text: "Sherlocked OS Cockpit. Your command center for magical moments." },
];
