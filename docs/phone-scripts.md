# Phone panel: call scripts (draft v1, for Rik's review)

Source: Miss Adler knowledge base, public build v71 (2026-12-09), https://sherlocked-adler-kb.vercel.app/sherlocked_adler_kb.html.
Every guest sentence below rests on a KB section, shown in square brackets. Nothing is added from memory. Gaps are marked [to decide] and listed in `docs/OPEN-FOR-RIK.md`.

Format per card:
- **Ask**: what the host asks first.
- **Say this**: short international English (A2-B1, active voice, present simple). Dutch version for the host toggle.
- **Do not say**: what hosts have said wrongly, or what the KB forbids.
- **Actions**: buttons on the card.

General rule for every card [COMPANY]: hosts do not decide on refunds, vouchers, price corrections, changes within 48 hours, language changes, or changes of booker name or email. Never say "probably" or "you will hear from them".

Customer-service sentence (used on several cards) [COMPANY]:
- EN: "That is handled by customer service. Please email hello@sherlocked.nl with your booking number. You get a reply within one working day, not on weekends."
- NL: "Dat regelt customer service. Mail naar hello@sherlocked.nl met je boekingsnummer. Je krijgt binnen één werkdag antwoord, niet in het weekend."

---

## 1. At the door, cannot get in

**Ask**: "Which game do you play, and where are you standing now?"

**Say this** (pick the game):
- The Alchemist [ROOM-ALCHEMIST]
  - EN: "The entrance is at Beursplein 1, on the left of Bistro Berlage. Please come 5 minutes before your start time. In the evening the gate is closed: please wait outside, the host comes down at your start time and opens the gate."
  - NL: "De ingang is Beursplein 1, links van Bistro Berlage. Kom 5 minuten voor je starttijd. 's Avonds is het hek dicht: wacht buiten, de host komt op je starttijd naar beneden en doet open."
- The Vault [ROOM-VAULT]
  - EN: "The Vault does not start at the Beurs van Berlage. Please go directly to the 5th floor of Q-Park Bijenkorf, on the same square. You get the first instructions by SMS on the phone number in your booking."
  - NL: "The Vault start niet in de Beurs van Berlage. Ga direct naar de 5e verdieping van Q-Park Bijenkorf, op hetzelfde plein. De eerste instructies komen per sms op het telefoonnummer in de boeking."
- The Architect [ROOM-ARCHITECT]
  - EN: "The entrance is at Damrak 247, on the corner of Damrak and Beursplein. It is a big brown door at the top of a few steps, next to restaurant House of Noah. Please ring the doorbell."
  - NL: "De ingang is Damrak 247, op de hoek Damrak/Beursplein. Een grote bruine deur boven een paar treden, naast restaurant House of Noah. Bel aan."
- Sherlock's Brain Fog [ROOM-BRAINFOG]
  - EN: "Sherlock's Brain Fog is not at the Beurs van Berlage. Please go to the violin shop, Oudezijds Armsteeg 24. Please come 10 minutes before your start time."
  - NL: "Sherlock's Brain Fog is niet in de Beurs van Berlage. Ga naar de vioolwinkel, Oudezijds Armsteeg 24. Kom 10 minuten voor je starttijd."

**Do not say**
- An entrance of another game. The Architect door is not the Alchemist entrance [ROOM-ARCHITECT].
- "Come in and wait inside": there is no waiting room [ROOMS shared].
- Brain Fog guests: never send them to Beursplein [ROOM-BRAINFOG].

**Actions**: Alert the host of that game. Log.

## 2. Fewer players (someone is ill)

**Ask**: "Which game, what time, and how many players come now?"

**Say this** [POLICY-ROOMS] [LASTMINUTE] [PORTAL]
- EN: "Thank you for telling us. You can still play with fewer players. If you want to change the number of players in your booking, you can do that in Manage my booking. It shows what you get back before you confirm."
- NL: "Dank je dat je het laat weten. Jullie kunnen ook met minder spelers spelen. Wil je het aantal spelers in de boeking aanpassen, dan kan dat in Manage my booking. Daar zie je vooraf wat je terugkrijgt."
- Less than 24 hours before the start [LASTMINUTE], add:
  - EN: "Can someone else join instead? The player who cannot come gets a small discount to play at a later time."
  - NL: "Kan iemand anders invallen? De speler die niet kan, krijgt een kleine korting om later te spelen."
- The Vault, fewer than 4 players [ROOM-VAULT]:
  - EN: "The Vault needs at least 4 players. Playing with 3 is only possible in rare cases, and customer service decides. Please email hello@sherlocked.nl."
  - NL: "The Vault heeft minimaal 4 spelers nodig. Met 3 spelen kan alleen in uitzonderingen, en dat beslist customer service. Mail naar hello@sherlocked.nl."

**Do not say**
- "The price does not change" or "you get money back": the refund depends on the time before the start [POLICY-ROOMS]; the portal shows it.
- "3 is fine" for The Vault.

**Actions**: Tell the host of that room (new number of players). Log.

> Note for Rik: the spec said "the price does not change". The KB says removing players gives a full, 50% or no refund depending on the time before the start. The script follows the KB.

## 3. Running late

**Ask**: "Which game, what time, and how late are you?"

**Say this** [LATE]
- EN: "Thank you for calling. Up to 5 minutes late has no effect. If you are later, your playing time gets shorter: the game starts at the booked time and we cannot add time. Please come as fast as you can."
- NL: "Dank je voor het bellen. Tot 5 minuten te laat heeft geen gevolgen. Ben je later, dan wordt jullie speeltijd korter: het spel start op de geboekte tijd en we kunnen geen tijd toevoegen. Kom zo snel als je kunt."

**Do not say**
- Any internal limit (for example "after 10 minutes you cannot play"). [to decide: what the host does after the internal limit]
- "The clock starts when you arrive", "we wait for you", "you get extra time", "you can move to a later slot" [LATE].
- "You get a refund" or "you can reschedule": not for being late [LATE].

**Actions**: Tell the host of that room (expected arrival). Log.

## 4. More players

**Ask**: "Which game, and how many players in total?"

**Say this** [EXTRA-PLAYERS] [GROUP-SIZE] [PORTAL] [BOOKING]
- EN: "You can add players in Manage my booking, up to the room maximum. The maximum is 6 for The Alchemist, 7 for The Vault and 6 for The Architect. The price per extra player depends on the room; the portal shows it."
- NL: "Je kunt spelers toevoegen in Manage my booking, tot het maximum van de kamer. Het maximum is 6 voor The Alchemist, 7 voor The Vault en 6 voor The Architect. De prijs per extra speler hangt af van de kamer; het portal laat het zien."
- On location [BOOKING]:
  - EN: "If you pay on location, it is by card only. We do not take cash."
  - NL: "Betaal je ter plekke, dan alleen met pin of creditcard. Contant kan niet."
- Price table for the host (not read out in full) [EXTRA-PLAYERS]: Alchemist 2-4 same price, 4→5 and 5→6 +€10 each. Vault 4→5, 5→6 +€10 each, 6→7 +€20. Architect 2→3 free, then +€10 each.

**Do not say**
- A place above the maximum: the maximums are safety limits [GROUP-SIZE].
- "Pay cash", "always €10".

**Actions**: Tell the host of that room. Log.

## 5. Move, cancel or refund

**Ask**: "Which game and which date?"

**Say this** [POLICY-ROOMS] [PORTAL] [COMPANY]
- More than 48 hours before the start:
  - EN: "You can do this yourself in Manage my booking, with your booking number and the email address of the booking. It shows the result before you confirm."
  - NL: "Dat kun je zelf doen in Manage my booking, met je boekingsnummer en het e-mailadres van de boeking. Je ziet de uitkomst voordat je bevestigt."
- Within 48 hours, a refund question, or anything the portal does not allow: the customer-service sentence above.

**Do not say**
- "Probably", "I think you get your money back", "you will hear from them" [COMPANY].
- 24 hours when it is 48, or the other way round. The tiers are in [POLICY-ROOMS]; the host does not explain them.

**Actions**: Pass to customer service. Log.

## 6. No SMS, or The Vault start

**Ask**: "Do you play The Vault? Which phone number is in your booking?"

**Say this** [ROOM-VAULT] [KNOWN-SITUATIONS]
- EN: "The Vault starts on the 5th floor of Q-Park Bijenkorf. The first SMS goes to the phone number in the booking. That phone must be with a player, with roaming on."
- NL: "The Vault start op de 5e verdieping van Q-Park Bijenkorf. De eerste sms gaat naar het telefoonnummer in de boeking. Die telefoon moet bij een speler zijn, met roaming aan."
- Change the number [PORTAL] [KNOWN-SITUATIONS]:
  - EN: "The booker can change the phone number in Manage my booking."
  - NL: "De boeker kan het telefoonnummer aanpassen in Manage my booking."
  - If that fails: take the new number with country code and the date and time of the game, and pass it on. [to decide: the exact field and who changes it]
- Start text: the fixed in-game message from [KNOWN-SITUATIONS], behind a "Show start text" button for the host. Not on screen by default.

**Do not say**
- "Go to the Beurs van Berlage" for The Vault.

**Actions**: Show start text (host only). Pass to customer service (number change). Log.

## 7. Change phone number or language

**Say this** [PORTAL]
- Phone number:
  - EN: "The booker can change the contact phone number in Manage my booking, at any time."
  - NL: "De boeker kan het contactnummer altijd aanpassen in Manage my booking."
- Language [ROOM-ARCHITECT] [PORTAL]:
  - EN: "The Alchemist and The Vault are in English. The Architect is in Dutch on Wednesdays and Sundays when a Dutch-speaking host is there. A language change goes through customer service."
  - NL: "The Alchemist en The Vault zijn Engelstalig. The Architect is in het Nederlands op woensdag en zondag als er een Nederlandstalige host is. Een taalwijziging gaat via customer service."
  - Then the customer-service sentence.
- Booker name or email: the customer-service sentence [PORTAL].

**Do not say**
- "I change it for you" (the host has no access).

**Actions**: Pass to customer service (language, name, email). Log.

## 8. Business, invoice, call back

**Say this** [COMPANY] [INVOICING]
- EN: "For groups and companies, please email groups@sherlocked.nl, or call the office in office hours: +31 20 244 4631. For invoices, please email bills@sherlocked.nl. Other questions: hello@sherlocked.nl."
- NL: "Voor groepen en bedrijven: mail naar groups@sherlocked.nl, of bel het kantoor tijdens kantooruren: 020 244 4631. Voor facturen: bills@sherlocked.nl. Andere vragen: hello@sherlocked.nl."

**Do not say**
- A private number of a colleague. "There is no number." [COMPANY]
- "They call you back": hosts do not promise a call back.

**Actions**: Pass to customer service. Log.

---

## Other (searchable list)

| Topic | Answer (EN) | Source |
|---|---|---|
| Minimum age | The Alchemist and The Architect: 12, players 12-15 with someone 16+ in the team. The Vault: 15, players under 16 with someone 16+. Brain Fog: 12, under 16 with an adult. | [ROOM-*] |
| Language | See card 7. | [ROOM-*] |
| Toilet | The Vault: no toilet at the start in the Q-Park, only inside; go before. Brain Fog: the bar next door, free. Alchemist and Architect: [to decide]. | [ROOM-VAULT] [ROOM-BRAINFOG] |
| Bags, lockers | No lockers; the host locks bags in a chest once the team is inside. | [ROOMS shared] |
| Arriving early | Come 5 minutes before the start, not earlier; wait outside or in Bistro Berlage. | [ROOMS shared] |
| Alcohol | Zero tolerance; hosts refuse players who are under the influence. | [ACCESS] |
| Wheelchair, pregnancy, epilepsy, claustrophobia | See the table in [ACCESS]; read the line for the room. | [ACCESS] |
| Laptops | [to decide] | - |
| Souvenirs | [to decide] | - |
| Weather | [to decide] | - |
