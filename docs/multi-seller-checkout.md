# Kurv med flere sælgere – status og sikker betalingsmodel

## Implementeret på denne testbranch

- Kurven grupperer varerne pr. sælger og viser et delbeløb.
- Køberbeskyttelsen beregnes pr. sælgerordre (3 % + 10 kr. pr. ordre).
- Fragt oplyses som separat pr. sælger. Vi viser ikke en forkert samlet fragtpris.
- Betaling for en kurv med flere sælgere er **bevidst ikke aktiveret**.
- Køb fra én sælger bevarer den eksisterende betalings-, fragt- og udbetalingsfunktion.

## Hvorfor er betaling for flere sælgere endnu ikke aktiveret?

`app/api/checkout/session/route.ts` opretter i dag præcis **én ordre**
med `create_pending_order` (Supabase RPC) uden eksplicitte vare-id'er.
Den oprindelige databasefunktion er ikke versionsstyret i repoet, så dens
DDL/fulde triggers og RLS-politikker kan ikke kontrolleres herfra.

`app/api/stripe/webhook/route.ts` afslutter den ene ordre baseret på
`metadata.order_id`. At fjerne frontend-spærringen uden at ændre den
atomiske reservation og webhook kunne betyde betalingsfejl eller forkerte
udbetalinger.

## Krævet for at færdiggøre denne funktion

1. Versionér den aktuelle definition af `public.create_pending_order`,
   `public.cancel_cart_checkout` og eventuelle bekræftelsesfunktioner
   i Supabase-migrationer, samt tabellernes nødvendige constraints/triggers.
2. Opret én ny atomisk databasefunktion, som reserverer den valgte kurv og
   opretter **én child-ordre pr. sælger** under en samlet checkout-gruppe.
   Ved fejl skal hele transaktionen rulles tilbage.
3. Beregn fragt, fragtshop og vægtklasse separat pr. sælger.
   Gem hver sælgers individuelle subtotal, service-point og sælgergebyr.
4. Opret **én Stripe Checkout Session** for gruppen. Summen af Stripe-
   line items skal præcist stemme med summen af alle child-ordrers totaler.
5. Udvid betalingens webhook og udløbs-/cancel-flow atomisk og idempotent
   til samtlige child-ordrer. Betaling må ikke markere en delmængde som betalt.
6. Sørg for én forsendelse og én 48-timers payout-clock pr. sælgerordre.
   Delvis annullering/refusion skal ikke påvirke andre sælgere.
7. Test samtidige køb, session-expiration, mislykket Stripe-session,
   betalingswebhook gentaget, delvis aflysning, e-mails, gebyrer og udbetaling.

**Ingen schemaændringer er udført i denne branch.** Vi skal ikke
gætte databasefunktionens implementation og installere risikabel SQL.
