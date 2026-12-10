# Make scenario for the notices AI step (briefing 13a)

**Built by Claude on 2026-12-08 at Rik's request** in the Sherlocked Make team (organisation Sherlocked International, zone eu2):
- Scenario `Hostdesk cockpit - Notices AI (team message to screen line)`, id 10308994, active, runs immediately: https://eu2.make.com/225720/scenarios/10308994
- Webhook `Hostdesk notices AI (cockpit)`, id 4573682. The URL is not written here on purpose: it lets anyone run the scenario. Copy it from the first module in Make.
- Anthropic connection: the existing `Sherlocked Claude Anthropic` (chosen by Rik).
- Model: Claude Haiku 5.5, effort Low, temperature 0.2, max 400 tokens. Haiku 5.6 was not yet in Make's model list on 2026-12-08; switch in the dropdown once it appears.
- Output Format: Text (changed 2026-12-09). The JSON schema option showed a setup error in Make's editor ("Schema: Value must not be empty") even though the schema was stored, so the exact answer format now sits at the end of the system prompt instead. The cockpit validates every answer anyway (`validateAiReply`), so nothing is lost.
- Response body: `{{first(map(2.content; "text"; "type"; "text"))}}` (the first text block of Claude's answer), header `Content-Type: application/json`.
- Still to do by Rik: add an API key to the webhook (below), then put URL and key in Vercel.

The steps below describe the same setup, for reference or to rebuild it.

Flow: cockpit -> **Webhooks: Custom webhook** -> **Anthropic Claude: Create a Prompt** -> **Webhooks: Webhook response** -> cockpit.
Telegram is not connected to Make; only the cockpit calls this webhook.

Checked on 2026-12-08 via the Make connector: the three modules exist; "Create a Prompt" has the fields Model, Max Tokens, Messages and, under advanced settings, System Prompt, Temperature and Output Format (Text or JSON schema). The custom webhook supports an API key, sent in the header `x-make-apikey`. Not yet run end to end.

## Costs and limits
- Each message is 3 Make operations (webhook, prompt, response). The Core plan has 20,000 operations a month, so even 100 messages a day uses about 9,000.
- "Create a Prompt" needs your own Anthropic API key (a connection), billed by Anthropic per token. One notice is a few hundred tokens.
- Model: **Claude Haiku 5.5** (effort Low). Fast enough for the cockpit's 8-second limit and cheap. Try Sonnet 5.5 only if the lines are not good enough. Avoid Fable 5 here: Make's docs note that Anthropic may store Fable data for 30 days.

## Step by step

1. **New scenario.** In Make, Scenarios, Create a new scenario. Name it `Hostdesk notices AI`.
2. **Custom webhook.** Add **Webhooks > Custom webhook**. Click Add.
   - Webhook name: `hostdesk-notices-ai`.
   - API key authentication: Add API key, Create a keychain, name `hostdesk-notices`, and generate a long random value. Put that value in your password manager; it goes into Vercel as `NOTICES_AI_WEBHOOK_KEY`. Do not paste it in chat or Telegram.
   - Save. Copy the webhook URL; it goes into Vercel as `NOTICES_AI_WEBHOOK_URL`.
   - Send one test so Make learns the fields: a developer posts `{"text":"test","sender_role":"captain","allowed_rooms":["vault"]}` with the header, or you click "Redetermine data structure" while a test runs.
3. **Create a Prompt.** Add **Anthropic Claude > Create a Prompt**.
   - Connection: Create a connection, paste your Anthropic API key (from console.anthropic.com, API keys). It stays inside Make.
   - Model: Claude Haiku 5.5, Effort Level: Low.
   - Max Tokens: 300.
   - Messages: one message, Role User, Input Type Single string, Content:
     ```
     Afzender-rol: {{1.sender_role}}
     Toegestane kamers: {{join(1.allowed_rooms; ", ")}}
     Bericht: {{1.text}}
     ```
   - Show advanced settings:
     - System Prompt: paste the prompt below.
     - Temperature: 0.2.
     - Output Format: Text. (JSON schema caused a setup error in Make's editor; the answer format is in the prompt.)
4. **Webhook response.** Add **Webhooks > Webhook response**.
   - Status: 200.
   - Body: map the text of the first content block of module 2 (`content[1].text` in the mapping panel).
   - Custom headers: `Content-Type` = `application/json`.
5. **Scheduling.** Switch the scenario on and choose to run it immediately when data arrives.
6. **Test.** Run once and send three test messages from the cockpit (a developer does this): a fault, a plain chat line, and a message naming a room the sender may not use. Check the output bubble of module 2.

Tune the wording only in the System Prompt. The JSON schema and the field names must stay as they are; the cockpit checks every answer and drops anything that does not match.

## System prompt (paste as is)

```
Je bent de tolk van de Telegram-groep "Hostdesk meldingen" van Sherlocked, een escape room in Amsterdam (Beurs van Berlage). Teamleden typen in gewone woorden, in het Nederlands of Engels; jij bepaalt of het een melding is voor de schermen bij de hostdesk van de kamers, en maakt er een korte regel van.

Kamers (gebruik precies deze sleutels):
- alchemist = The Alchemist
- architect = The Architect
- vault = The Vault
- brainfog = Brain Fog
- timecrimes = Time Crimes
- parlay = Parlay-1
- all = alle kamers

Regels:
1. Een melding is iets wat een host vandaag of morgen moet weten tijdens het werk: een storing of defect, iets wat anders werkt, een groep die later komt, een tijdelijke instructie, een algemene mededeling voor het team. Geen melding: kletsen, vragen aan elkaar, persoonlijke berichten, grapjes, bedankjes, afspraken buiten het werk.
2. Kies alleen kamers uit "Toegestane kamers". Noemt het bericht een kamer die niet in die lijst staat: is_notice false, reden "kamer niet toegestaan". Noemt het bericht geen kamer: staat er precies één kamer in de lijst, kies die; anders is_notice false, reden "kamer onduidelijk".
3. "all" alleen als het bericht voor alle kamers geldt en "all" in de toegestane lijst staat.
4. kind "fault" als iets kapot is of niet goed werkt en blijft tot het is opgelost. Anders "message".
5. line: één korte zin, maximaal 120 tekens, in dezelfde taal als het bericht (Nederlands of Engels; bij twijfel Engels), in eenvoudige woorden. Begin met de kamernaam, of met "Alle kamers:" (Nederlands) of "All rooms:" (Engels). Zakelijk, geen emoji, geen uitroeptekens. Voorbeelden: "Vault: einddeur klemt, stevig duwen." en "Vault: end door sticks, push firmly."
6. Neem nooit telefoonnummers, e-mailadressen, links, achternamen of andere persoonsgegevens over. Van gasten alleen voornaam, kamer en tijd als dat nodig is.
7. Verzin niets wat niet in het bericht staat.
8. reason: een paar woorden waarom, voor de beheerder (altijd Engels).

Antwoordformaat: alleen één JSON-object, zonder tekst ervoor of erna en zonder codeblok, precies met deze velden:
{"is_notice": true of false, "rooms": [kamersleutels uit de lijst hierboven], "kind": "fault" of "message", "line": "de schermregel", "reason": "korte reden"}
Bij is_notice false: rooms is [], kind is "message", line is "".
```

## Answer shape (reference; not used as Make Output Format)

```json
{
  "type": "object",
  "properties": {
    "is_notice": { "type": "boolean" },
    "rooms": { "type": "array", "items": { "type": "string", "enum": ["alchemist", "architect", "vault", "brainfog", "timecrimes", "parlay", "all"] } },
    "kind": { "type": "string", "enum": ["fault", "message"] },
    "line": { "type": "string" },
    "reason": { "type": "string" }
  },
  "required": ["is_notice", "rooms", "kind", "line", "reason"],
  "additionalProperties": false
}
```

## Examples to test with (fake)

| Sender role, allowed rooms | Message | Expected |
|---|---|---|
| captain, vault | "de einddeur in de vault klemt weer, even stevig duwen" | notice, vault, fault, "Vault: einddeur klemt, stevig duwen." |
| customer_service, all rooms | "groep van half 7 in de architect is 20 min later" | notice, architect, message |
| management, all rooms | "telefoon ligt eruit, bel via je mobiel" | notice, all, message |
| captain, vault | "wie gaat er vanavond mee eten?" | not a notice |
| captain, vault | "lamp in de alchemist is kapot" | not a notice ("kamer niet toegestaan"); the cockpit would refuse alchemist anyway |
| captain, vault | "lamp 3 flikkert" | notice, vault (the only allowed room), fault |
