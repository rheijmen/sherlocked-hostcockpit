// All screen texts in one place. Default English (Rik, 2026-12-09); Dutch selectable with ?lang=nl,
// settings staticTexts.language, or env COCKPIT_LANG. No toggle on screen yet.
// Out of scope here on purpose: the blocked page and admin mails (Dutch by Rik's spec), bot replies,
// messages to hosts on Telegram, and the opening message to guests (chosen by booking language).
export const LANGS = ['en', 'nl'];

export const STRINGS = {
  en: {
    goodMorning: 'Good morning', goodAfternoon: 'Good afternoon', goodEvening: 'Good evening', goodNight: 'Good night', and: 'and',
    updated: 'updated', today: 'today', tomorrow: 'Tomorrow', tomorrowShort: 'tomorrow ',
    qbError: 'Could not load bookings. Open Quinbook:', staleBanner: 'Refresh failed. You are seeing the data from', openQuinbook: 'Open Quinbook:',
    hostNow: 'Host now:', turboHostNow: 'Turbo host now:', resetter: 'Resetter:', turbo: 'Turbo', until: 'until', later: 'Next:', captain: 'Captain:', nobodyRostered: 'Nobody rostered now', rosterDown: 'Roster not available',
    nowPlaying: 'Now playing', next: 'Next', afterThat: 'After that', tomorrowFirst: 'First tomorrow', moreGames: 'More games', fewer: 'Fewer',
    bookingsDown: 'Bookings not available.', noMoreToday: 'No more games today.', noBookingsToday: 'No bookings today.',
    backHome: 'Back to my room', view: 'view', nowShort: 'Now:', thenShort: 'then', nextShort: 'Next:', playersShort: 'pl.',
    noHostRostered: 'No host rostered', noHost: 'no host', hostsNow: 'Hosts now', host: 'Host:',
    players: 'players', noNumber: 'no number', noName: '(no name)', openInQuinbook: 'Open in Quinbook', contactPerson: 'Contact this person', allNotes: 'All notes',
    payOnArrival: 'To pay on arrival', possibleDuplicate: 'Possible duplicate: {n} orders, same number and time',
    rvTitle: 'Guests about us', rvGuest: 'A guest', rvStars: '5 out of 5 stars', rvOpen: 'Read the whole review', rvSum: 'Average {avg} from {n} Google reviews', rvAsOf: 'as of {t}', rvToEnglish: 'Translate to English', rvTranslation: 'Show translation', rvOriginal: 'Show original', rvNotice: 'New 5-star review for Sherlocked', rvNoticeRoom: 'New 5-star review for {room}',
    hotline: 'Host desk hotline', todayShort: 'today', searchingDates: 'Searching other dates...', refresh: 'Refresh', version: 'version', prevPage: 'Previous page', incomingCall: 'Incoming call', ringNowShort: 'now', ringingNow: 'Ringing now', nextPage: 'Next page', telTabHistory: 'Call history', lbMissed: 'Missed call', cwMissed: 'MISSED', cwAnswered: 'ANSWERED', cwVoicemail: 'VOICEMAIL', cwCalledBack: 'CALLED BACK', cwOutgoing: 'OUTGOING', lbAnswered: 'Answered', lbVoicemail: 'Voicemail', lbOutgoing: 'Called back', tipVoicemail: 'Read voicemail', tipMissed: 'We missed this call', tipAnswered: 'We answered', tipOutgoing: 'We called back', tipCalledBack: 'we called back',
    stMissed: 'Missed', stAnswered: 'Answered', stVoicemail: 'Voicemail', stCalledBack: 'called back', openPerson: 'Open person card',
    knownQb: 'Known in Quinbook', unknownQb: 'Not in Quinbook', noQbBookings: 'No bookings connected to this phone number.', personBookings: 'Bookings', personHistory: 'Hotline, last 48 hours', personHistoryNone: 'No calls or voicemails stored.', qbLookupFailed: 'Could not check Quinbook right now.', pastBooking: 'past', loading: 'Loading...', missedCalls: 'Missed calls', missedNone: 'No calls in the last 24 hours.', missedDown: 'Hotline not available right now.', unknownNumber: 'Unknown number', yesterdayShort: 'yesterday', missedMore: '+{n} more',
    turboReset: 'Turbo reset', whoToContact: 'Who to contact', allContacts: 'All contacts', tmShow: 'Show tomorrow ({n})', tmHide: 'Hide tomorrow', tmNone: 'No bookings tomorrow.', tmLoading: 'Looking up free slots...', phoneHidden: '(number hidden)', staleAuth: 'Access check failed: logged out, or this computer is on another network.', hoNotice: 'Note from yesterday', hoNoticeFrom: 'Note from {name}', hoHost: 'Host:', hoWrite: "Leave a note for tomorrow's host", hoWriteNext: 'Leave a note for the next host', hoPrompt: "Leave a note for tomorrow's host?", hoRule: 'Everyone at this computer can read this note. You can address a colleague by name, but keep it about the work: nothing personal or sensitive, no guest names, phone numbers, e-mail addresses or links. Max 300 characters.', hoSave: 'Save note', hoCloseNote: 'Close note', hoCloseDelete: 'Close and delete note', hoDeleteConfirm: 'Delete for everyone?', hoSavedName: 'Saved. {name} sees it tomorrow.', hoSaved: 'Saved. The next host sees it.', hoDeleted: 'Note removed.', hoFrom: 'A note from {name}', hoFromAnon: 'A note for you', hoTapOpen: 'Tap to open', hoErrEmpty: 'Write something first.', hoErrLong: 'Too long: at most 300 characters.', hoErrNotAllowed: 'No phone numbers, e-mail addresses or links in a note.', hoErr: 'Could not save. Try again.', hoPlaceholder: 'e.g. Everything ready for the Dutch reset. Nothing special. Have a good day!', hoWrittenAt: 'written {when}', hoYesterday: 'yesterday', ldBookings: 'Looking up your bookings...', ldPerson: 'Looking up this number in Quinbook...', ldDates: 'Looking up other dates...', ldHistory: 'Looking up the call history...', ldSlow: 'Hmm, this is taking a little longer.', ldAlmost: 'Almost there, should be here any moment.', openTrello: 'Open in Trello', ctNobodyNow: 'Nobody listed for right now.', ctAlways: 'Always', ctUrgent: 'Urgent', ctDays: 'Mon,Tue,Wed,Thu,Fri,Sat,Sun', ctEveryDay: 'Every day', ctTelegram: 'Telegram', ctGroup: 'Group', ctLink: 'Open link', onCall: 'On call', onCallEmpty: 'Not filled in yet. Managed in Sherlocked OS.', nhOne: 'No host in the roster for the {t} game.', nhFew: 'No host in the roster for the {t} games.', nhMany: 'No host in the roster for {n} games between {a} and {b}.', nhAnd: 'and', nhCheck: 'Check L1nda', nhHint: ': a shift with a warning triangle does not show up here.', nhSide: 'Roster gap {t}', nhSideMany: 'Roster gap: {n} games',
    fault: 'Fault', ntcHigh: 'Important', ntcInfo: 'Info', prevNotice: 'Previous notice', nextNotice: 'Next notice',
    notLinked: 'Not linked to Telegram yet',
    gmTab: 'Game', gmCodename: 'Team codename', gmBefore: 'Send {n} before the start ({t})', gmHour: '1 hour', gmHours: '{h} hours', gmMins: '{m} minutes', gmAfterStart: 'Send {m} minutes after the start ({t})', gmAtStart: 'Send at the start ({t})', gmAfterReply: 'Send after the team replies', gmAfterCodename: 'Send after they give their codename: the last message before walkie-talkie contact', gmTbd: 'When to send: [to decide]', gmManual: 'Send when the moment is right', gmNeedName: 'Type the team codename first', sendEmail: 'Send an email', noticeMore: 'More', telTabMessage: 'Send message', telTabCall: 'Call now', telContactWays: 'Contact options', telCallScan: 'Scan with the desk phone: the call screen opens with {name}\'s number.', telCallScanAnon: 'Scan with the desk phone: the call screen opens with this number.',
    telCopy: 'Copy to clipboard', telCopyTitle: 'Copy number', telOpening: 'Prefill start text message', telClear: 'Clear text message',
    telPlaceholder: 'Type your message', telScan: 'Scan with the desk phone:', telScanEnd: 'opens with number and text filled in.',
    telCall: 'Call', telOpenHere: 'Open on this computer', telOpenSms: 'Open SMS', telOpenWa: 'Open WhatsApp', close: 'Close',
    telCopied: 'Number copied.', telSelected: 'Number selected: press Ctrl+C.', telTooLong: 'Text too long for a QR code.', guest: 'Guest',
    linkTitle: 'link to Telegram', linkBody: 'Is this you? Scan the code with your own phone; Telegram opens the host desk bot. Tap <b>Start</b> and you are linked. Colleagues can then message you from the cockpit.',
    linkNote: 'The code works for 15 minutes and only once. To unlink, send /unlink to the bot.', linkOpen: 'Open Telegram',
    linkMaking: 'Creating code...', linkFailed: 'Could not create a code.',
    msgTo: 'Message to', msgVia: 'Sent by the host desk bot on Telegram, with the name of this room.',
    quickCome: 'Can you come to the {room}?', quickCall: 'Can you call the desk?', quickNoRush: 'No rush, have a look when you have time.',
    msgPlaceholder: 'Or type a short message yourself (no customer data)', cancel: 'Cancel', send: 'Send',
    msgPick: 'Pick or type a message first.', sending: 'Sending...', sendFailed: 'Sending failed.',
    inMin: '{m} minutes left', inHours: '{h} h {mm} left', startsNow: 'starting now',
    relIn: 'in {h} h {mm}', chooseRoom: 'Choose a room', otherRooms: 'Other rooms', timeLeft: '{h} h {mm} left ({len})', startsAt: 'starts {t}', resetTitle: 'Reset', turboReset: 'Turbo reset', resetterIs: 'Resetter: {name}', resetPlanned: '{m} min planned', resetOverlap: 'No reset time: {m} min overlap', available: 'Available', openCalendar: "Open today's calendar in Quinbook",
    // server answers
    fbUnknownRoom: 'Unknown room.', fbLength: 'Write between 3 and 1000 characters.', fbNoPersonal: 'No phone numbers or e-mail addresses in feedback (privacy). Remove them and try again.',
    fbRate: 'Please wait: at most 5 messages per hour.', fbNotSet: 'Feedback is not set up yet. Please tell Marcello.', fbFailed: 'Sending failed. Try again later.', fbThanks: 'Thanks, your feedback has been sent.',
    mLength: 'Write a short message (max 300 characters).', mNoPersonal: 'No phone numbers, e-mail addresses or links in the message.', mUnknownRoom: 'Unknown room.',
    mNotLinked: 'This host is not linked to Telegram yet. Tap the name to link.', mRate: 'Please wait: too many messages in a row.', mSent: 'Sent to {name}.', theHost: 'the host',
    mNotStarted: 'This host has not started the bot yet. Ask them to open the host desk bot in Telegram and tap Start.', mBotNotSet: 'The bot is not set up yet.', mFailed: 'Sending failed. Try again in a moment.',
    lUnknown: 'Unknown host.', lRate: 'Please wait: too many link codes.',
    feedback: 'Feedback', feedbackTitle: 'Feedback on the cockpit', feedbackHint: 'What is missing, what is wrong? Goes to management by e-mail. No customer data, nothing personal or sensitive.', fbName: 'Please fill in your first name.', fbNameLabel: 'Your first name', fbWantsReply: 'I would like a reply', fbTextLabel: 'Your feedback', yourName: 'Your name (optional)',
  },
  nl: {
    goodMorning: 'Goedemorgen', goodAfternoon: 'Goedemiddag', goodEvening: 'Goedenavond', goodNight: 'Goedenacht', and: 'en',
    updated: 'bijgewerkt', today: 'vandaag', tomorrow: 'Morgen', tomorrowShort: 'morgen ',
    qbError: 'Boekingen konden niet worden opgehaald. Open Quinbook:', staleBanner: 'Verversen mislukt. Je ziet de gegevens van', openQuinbook: 'Open Quinbook:',
    hostNow: 'Host nu:', turboHostNow: 'Turbo-host nu:', resetter: 'Resetter:', turbo: 'Turbo', until: 'tot', later: 'Volgende:', captain: 'Captain:', nobodyRostered: 'Nu niemand ingeroosterd', rosterDown: 'Rooster niet beschikbaar',
    nowPlaying: 'Nu bezig', next: 'Volgende', afterThat: 'Daarna', tomorrowFirst: 'Morgen eerst', moreGames: 'Meer spellen', fewer: 'Minder',
    bookingsDown: 'Boekingen niet beschikbaar.', noMoreToday: 'Geen spellen meer vandaag.', noBookingsToday: 'Vandaag geen boekingen.',
    backHome: 'Terug naar eigen kamer', view: 'bekijken', nowShort: 'Nu:', thenShort: 'daarna', nextShort: 'Volgende:', playersShort: 'sp.',
    noHostRostered: 'Geen host ingeroosterd', noHost: 'geen host', hostsNow: 'Hosts nu', host: 'Host:',
    players: 'spelers', noNumber: 'geen nummer', noName: '(geen naam)', openInQuinbook: 'Open in Quinbook', contactPerson: 'Neem contact op met deze persoon', allNotes: 'Alle notities',
    payOnArrival: 'Nog afrekenen bij binnenkomst', possibleDuplicate: 'Mogelijk dubbel: {n} orders, zelfde nummer en tijd',
    rvTitle: 'Gasten over ons', rvGuest: 'Een gast', rvStars: '5 van de 5 sterren', rvOpen: 'Lees de hele review', rvSum: 'Gemiddeld {avg} uit {n} Google-reviews', rvAsOf: 'stand van {t}', rvToEnglish: 'Vertaal naar Engels', rvTranslation: 'Toon vertaling', rvOriginal: 'Toon origineel', rvNotice: 'Nieuwe 5-sterrenreview voor Sherlocked', rvNoticeRoom: 'Nieuwe 5-sterrenreview voor {room}',
    hotline: 'Hostdesk-hotline', todayShort: 'vandaag', searchingDates: 'Andere datums worden gezocht...', refresh: 'Vernieuwen', version: 'versie', prevPage: 'Vorige pagina', incomingCall: 'Inkomend gesprek', ringNowShort: 'nu', ringingNow: 'Gaat nu over', nextPage: 'Volgende pagina', telTabHistory: 'Belgeschiedenis', lbMissed: 'Gemiste oproep', cwMissed: 'GEMIST', cwAnswered: 'OPGENOMEN', cwVoicemail: 'VOICEMAIL', cwCalledBack: 'TERUGGEBELD', cwOutgoing: 'UITGAAND', lbAnswered: 'Opgenomen', lbVoicemail: 'Voicemail', lbOutgoing: 'Teruggebeld', tipVoicemail: 'Lees voicemail', tipMissed: 'Deze oproep hebben we gemist', tipAnswered: 'We hebben opgenomen', tipOutgoing: 'We hebben teruggebeld', tipCalledBack: 'we hebben teruggebeld',
    stMissed: 'Gemist', stAnswered: 'Opgenomen', stVoicemail: 'Voicemail', stCalledBack: 'teruggebeld', openPerson: 'Open persoonskaart',
    knownQb: 'Bekend in Quinbook', unknownQb: 'Niet in Quinbook', noQbBookings: 'Geen boekingen gekoppeld aan dit telefoonnummer.', personBookings: 'Boekingen', personHistory: 'Hotline, afgelopen 48 uur', personHistoryNone: 'Geen gesprekken of voicemails bewaard.', qbLookupFailed: 'Quinbook kon nu niet worden gecontroleerd.', pastBooking: 'voorbij', loading: 'Laden...', missedCalls: 'Gemiste oproepen', missedNone: 'Geen gesprekken in de afgelopen 24 uur.', missedDown: 'Hotline nu niet beschikbaar.', unknownNumber: 'Onbekend nummer', yesterdayShort: 'gisteren', missedMore: '+{n} meer',
    turboReset: 'Turbo reset', whoToContact: 'Wie bel je', allContacts: 'Alle contacten', tmShow: 'Toon morgen ({n})', tmHide: 'Verberg morgen', tmNone: 'Morgen geen boekingen.', tmLoading: 'Vrije slots opzoeken...', phoneHidden: '(nummer verborgen)', staleAuth: 'Toegangscontrole mislukt: uitgelogd, of deze computer zit op een ander netwerk.', hoNotice: 'Briefje van gisteren', hoNoticeFrom: 'Briefje van {name}', hoHost: 'Host:', hoWrite: 'Laat een briefje achter voor de host van morgen', hoWriteNext: 'Laat een briefje achter voor de volgende host', hoPrompt: 'Briefje achterlaten voor de host van morgen?', hoRule: 'Iedereen bij deze computer kan dit briefje lezen. Je mag een collega bij naam noemen, maar houd het bij het werk: niets persoonlijks of gevoeligs, geen gastnamen, telefoonnummers, e-mailadressen of links. Max 300 tekens.', hoSave: 'Briefje opslaan', hoCloseNote: 'Briefje sluiten', hoCloseDelete: 'Sluiten en verwijderen', hoDeleteConfirm: 'Voor iedereen verwijderen?', hoSavedName: 'Opgeslagen. {name} ziet het morgen.', hoSaved: 'Opgeslagen. De volgende host ziet het.', hoDeleted: 'Briefje verwijderd.', hoFrom: 'Een briefje van {name}', hoFromAnon: 'Een briefje voor jou', hoTapOpen: 'Tik om te openen', hoErrEmpty: 'Schrijf eerst iets.', hoErrLong: 'Te lang: maximaal 300 tekens.', hoErrNotAllowed: 'Geen telefoonnummers, e-mailadressen of links in een briefje.', hoErr: 'Opslaan lukte niet. Probeer het opnieuw.', hoPlaceholder: 'bijv. Alles gereed voor de Nederlandse reset. Geen bijzonderheden. Werkze vandaag!', hoWrittenAt: 'geschreven {when}', hoYesterday: 'gisteren', ldBookings: 'Even je boekingen opzoeken...', ldPerson: 'Even dit nummer opzoeken in Quinbook...', ldDates: 'Even andere datums opzoeken...', ldHistory: 'Even de belgeschiedenis opzoeken...', ldSlow: 'Hmm, dit duurt iets langer.', ldAlmost: 'Bijna klaar, het kan elk moment komen.', openTrello: 'Open in Trello', ctNobodyNow: 'Nu staat er niemand op de lijst.', ctAlways: 'Altijd', ctUrgent: 'Spoed', ctDays: 'ma,di,wo,do,vr,za,zo', ctEveryDay: 'Elke dag', ctTelegram: 'Telegram', ctGroup: 'Groep', ctLink: 'Link openen', onCall: 'Bereikbaarheid', onCallEmpty: 'Nog niet ingevuld. Wordt beheerd in Sherlocked OS.', nhOne: 'Geen host in het rooster voor de game van {t}.', nhFew: 'Geen host in het rooster voor de games van {t}.', nhMany: 'Geen host in het rooster voor {n} games tussen {a} en {b}.', nhAnd: 'en', nhCheck: 'Controleer L1nda', nhHint: ': een dienst met een waarschuwingsdriehoekje komt hier niet door.', nhSide: 'Gat in rooster {t}', nhSideMany: 'Gat in rooster: {n} games',
    fault: 'Storing', ntcHigh: 'Belangrijk', ntcInfo: 'Info', prevNotice: 'Vorige melding', nextNotice: 'Volgende melding',
    notLinked: 'Nog niet gekoppeld aan Telegram',
    gmTab: 'Spel', gmCodename: 'Codenaam team', gmBefore: 'Stuur {n} voor de start ({t})', gmHour: '1 uur', gmHours: '{h} uur', gmMins: '{m} minuten', gmAfterStart: 'Stuur {m} minuten na de start ({t})', gmAtStart: 'Stuur bij de start ({t})', gmAfterReply: 'Stuur zodra het team antwoordt', gmAfterCodename: 'Stuur nadat ze hun codenaam geven: het laatste bericht voor portofooncontact', gmTbd: 'Wanneer sturen: [nog te bepalen]', gmManual: 'Stuur op het juiste moment', gmNeedName: 'Vul eerst de codenaam van het team in', sendEmail: 'E-mail sturen', noticeMore: 'Meer', telTabMessage: 'Bericht sturen', telTabCall: 'Nu bellen', telContactWays: 'Contactopties', telCallScan: 'Scan met de desktelefoon: het belscherm opent met het nummer van {name}.', telCallScanAnon: 'Scan met de desktelefoon: het belscherm opent met dit nummer.',
    telCopy: 'Kopieer naar klembord', telCopyTitle: 'Kopieer nummer', telOpening: 'Startbericht invullen', telClear: 'Tekst wissen',
    telPlaceholder: 'Typ je bericht', telScan: 'Scan met de baliegsm:', telScanEnd: 'opent met nummer en tekst ingevuld.',
    telCall: 'Bellen', telOpenHere: 'Op deze computer openen', telOpenSms: 'SMS openen', telOpenWa: 'WhatsApp openen', close: 'Sluiten',
    telCopied: 'Nummer gekopieerd.', telSelected: 'Nummer geselecteerd: druk Ctrl+C.', telTooLong: 'Tekst te lang voor een QR-code.', guest: 'Gast',
    linkTitle: 'koppelen aan Telegram', linkBody: "Ben jij dit? Scan de code met je eigen telefoon, Telegram opent de hostdesk-bot. Tik op <b>Start</b> en je bent gekoppeld. Daarna kunnen collega's je vanuit de cockpit een bericht sturen.",
    linkNote: 'De code werkt 15 minuten en maar één keer. Ontkoppelen: stuur /unlink naar de bot.', linkOpen: 'Telegram openen',
    linkMaking: 'Code maken...', linkFailed: 'Code maken mislukt.',
    msgTo: 'Bericht aan', msgVia: 'Gaat via de hostdesk-bot op Telegram, met de naam van deze kamer erbij.',
    quickCome: 'Kun je even naar de {room} komen?', quickCall: 'Kun je de balie even bellen?', quickNoRush: 'Geen haast, kijk even als je tijd hebt.',
    msgPlaceholder: 'Of typ zelf een kort bericht (geen klantgegevens)', cancel: 'Annuleren', send: 'Versturen',
    msgPick: 'Kies of typ eerst een bericht.', sending: 'Versturen...', sendFailed: 'Versturen mislukt.',
    inMin: 'nog {m} minuten', inHours: 'nog {h} u {mm}', startsNow: 'begint nu',
    relIn: 'over {h} u {mm}', chooseRoom: 'Kies een kamer', otherRooms: 'Andere kamers', timeLeft: 'nog {h} u {mm} ({len})', startsAt: 'begint {t}', resetTitle: 'Reset', turboReset: 'Turbo-reset', resetterIs: 'Resetter: {name}', resetPlanned: '{m} min gepland', resetOverlap: 'Geen resettijd: {m} min overlap', available: 'Vrij', openCalendar: 'Open de agenda van vandaag in Quinbook',
    fbUnknownRoom: 'Onbekende kamer.', fbLength: 'Schrijf tussen 3 en 1000 tekens.', fbNoPersonal: 'Geen telefoonnummers of e-mailadressen in feedback (privacy). Haal ze weg en probeer opnieuw.',
    fbRate: 'Even wachten: maximaal 5 berichten per uur.', fbNotSet: 'Feedback is nog niet ingesteld. Geef het even door aan Marcello.', fbFailed: 'Versturen mislukt. Probeer het later opnieuw.', fbThanks: 'Bedankt, je feedback is verstuurd.',
    mLength: 'Schrijf een kort bericht (max 300 tekens).', mNoPersonal: 'Geen telefoonnummers, e-mailadressen of links in het bericht.', mUnknownRoom: 'Onbekende kamer.',
    mNotLinked: 'Deze host is nog niet gekoppeld aan Telegram. Tik op de naam om te koppelen.', mRate: 'Even wachten: te veel berichten achter elkaar.', mSent: 'Verstuurd naar {name}.', theHost: 'de host',
    mNotStarted: 'Deze host heeft de bot nog niet gestart. Vraag ze om de hostdesk-bot op Telegram te openen en op Start te tikken.', mBotNotSet: 'De bot is nog niet ingesteld.', mFailed: 'Versturen mislukt. Probeer het zo opnieuw.',
    lUnknown: 'Onbekende host.', lRate: 'Even wachten: te veel koppelcodes.',
    feedback: 'Feedback', feedbackTitle: 'Feedback over de cockpit', feedbackHint: 'Wat mist er, wat klopt niet? Gaat per mail naar het management. Geen klantgegevens, niets persoonlijks of gevoeligs.', fbName: 'Vul je voornaam in.', fbNameLabel: 'Je voornaam', fbWantsReply: 'Ik wil graag een reactie', fbTextLabel: 'Je feedback', yourName: 'Je naam (mag leeg)',
  },
};

// Keys the browser script needs (refresh, dialogs, countdown).
export const CLIENT_KEYS = ['rvOriginal', 'tmShow', 'tmHide', 'tmLoading', 'close', 'hoCloseNote', 'hoCloseDelete', 'hoDeleteConfirm', 'hoSavedName', 'hoSaved', 'hoDeleted', 'hoFrom', 'hoFromAnon', 'hoErrEmpty', 'hoErrLong', 'hoErrNotAllowed', 'hoErr', 'hoYesterday', 'hoWrittenAt', 'ldBookings', 'ldPerson', 'ldDates', 'ldHistory', 'ldSlow', 'ldAlmost', 'moreGames', 'fewer', 'linkMaking', 'linkFailed', 'msgPick', 'sending', 'sendFailed', 'inMin', 'inHours', 'startsNow', 'relIn', 'timeLeft', 'startsAt', 'resetOverlap',
  'telOpenHere', 'telCallScan', 'telCallScanAnon', 'loading', 'qbLookupFailed', 'prevPage', 'nextPage', 'ringingNow', 'ringNowShort', 'telTabHistory', 'gmCodename', 'gmBefore', 'gmHour', 'gmHours', 'gmMins', 'gmAfterStart', 'gmAtStart', 'gmAfterReply', 'gmAfterCodename', 'gmTbd', 'gmManual', 'gmNeedName', 'incomingCall', 'personHistoryNone', 'unknownNumber', 'telOpenSms', 'telOpenWa', 'telTooLong', 'guest', 'telCopied', 'telSelected'];

let current = 'en';

export function pickLang(...candidates) {
  for (const c of candidates) {
    const v = String(c || '').toLowerCase();
    if (LANGS.includes(v)) return v;
  }
  return 'en';
}

// Rendering is synchronous, so setting the language for the duration of one render call is safe.
export function withLang(lang, fn) {
  const prev = current;
  current = pickLang(lang);
  try { return fn(); } finally { current = prev; }
}

export function t(key, vars = {}, lang = current) {
  const s = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
}

export function clientStrings(lang = current) {
  return Object.fromEntries(CLIENT_KEYS.map((k) => [k, t(k, {}, lang)]));
}

export function greetingKey(hour) {
  if (hour >= 6 && hour < 12) return 'goodMorning';
  if (hour >= 12 && hour < 18) return 'goodAfternoon';
  if (hour >= 18) return 'goodEvening';
  return 'goodNight';
}
