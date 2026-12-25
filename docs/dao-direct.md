# Direkte DAO – test og idriftsættelse

Status: **Kun testbranch. Ikke aktiveret i produktion.** Dette erstatter kun DAO-delen af Shipmondo.

## Officiel dokumentation

https://api.dao.as/docs/v1/ (parcelprotokol v132, 28. august 2026)

- SHOP2SHOP/C2C: `GET /DAOPakkeshop/c2cindleveringsordre.php`
  - Returnerer `resultat.stregkode` (tracking) og `resultat.labellesskode` (printerfri ni-cifret kode).
  - `test=1` i DAO's API validerer uden at oprette en rigtig booking (skal testes separat).
- Pakkeshops: `GET /DAOPakkeshop/FindPakkeshop.php`
- Tracking: `GET /TrackNTrace_v2.php` med `stregkode`, eller token for nye events.
- Statuskoder: `GET /TrackNTraceKoder.php`

## Miljøvariabler (kun server – ALDRIG NEXT_PUBLIC_)

- `DAO_CUSTOMER_ID`: Kundenummer fra DAO til parcel-API.
- `DAO_API_PASSWORD`: DAO's API-kode/adgangskode. Ikke Shipmondos API-nøgle.
- `DAO_DIRECT_ENABLED=true`: Vælger direkte DAO for nye bookings og pakkeshops. **Som standard deaktiveret**.
- `DAO_COLLECTED_EVENT_CODES`: Kommaseparerede DAO-eventkoder, som DAO skriftligt har bekræftet betyder, at **modtageren har afhentet pakken**. Ikke "ankommet til DAO-pakkeshop". Tom = INGEN automatisk DAO-udbetalingsstart.
- `CRON_SECRET`: Eksisterende Vercel Cron-hemmelighed til `/api/cron/auto-payout`.

## Sikker overgang

1. Få kundens egne DAO API-oplysninger og bekræftet adgang til C2C/SHOP2SHOP og E-LABEL.
2. Få DAO til at bekræfte den præcise eventkode for **faktisk afhentet/udleveret til modtager**.
3. Test `test=1` med DAO-kundens credentials, uden at booke en betalt forsendelse.
4. På localhost: Aktivér `DAO_DIRECT_ENABLED=true`. Prøv pakkeshopvalg og sælgers modal med **faktisk** vægt og mål, som ikke må overskride købte vægtklasse. Husk, at localhost bruger samme database som produktion.
5. Opret først en rigtig forsendelse ved aftalt testkøb. DAO kan fakturere den.
6. Bekræft, at den viste **9-cifrede** kode kan skrives på pakken, og at stregkoden kan bruges til tracking.
7. Test tracking på en afhentet testpakke og kontrollér `shipping_delivered_at` og `payout_due_at` – 48 timer EFTER registreret afhentning.
8. Efter verificeret test: Deploy til main og sæt miljøvariabler i Vercel. Den gamle Shipmondo DAO-booking virker fortsat for gamle ordrer, så deres webhook og eksisterende sporingsflow må ikke fjernes straks.
9. **Opsig ikke Shipmondo**, før historiske forsendelser er afsluttet, DAO direct er stabilt, og de andre fragtfirmaer (GLS/PostNord) er flyttet væk fra Shipmondo eller deaktiveret.

## Datamarkør og fejlsikring

Direkte DAO-forsendelser gemmes med `shipping_shipment_id = dao:<stregkode>`.
Dette skelner dem fra gamle Shipmondo shipment-id'er uden en database-migration.
`tracking_number` er derimod den ni-cifrede printerfri kode, som sælger ser.

DAO's booking er betalingsrelevant: `shipping_booking_started_at` reserveres atomisk
for direkte DAO, og låsen beholdes ved tvivlsom API-fejl, så brugeren ikke
ved et uheld booker samme pakke to gange.

Tracking synkroniseres via den eksisterende timelige auto-payout-cron. En
bekræftet DAO-hændelse starter først et 48-timers ur, når hændelsen blev set
af Equishopper; dette er konservativt, hvis polling eller DAO er forsinket.
Uden verificeret eventkode ændres hverken leveringstidspunkt eller udbetaling.

**Begrænsning i første version:** Op til 25 uafsluttede direkte DAO-pakker
kontrolleres pr. cron-kørsel. Ved vækst bør dette skiftes til DAO's dokumenterede
token-feed med persisteret cursor og idempotent eventlog.
