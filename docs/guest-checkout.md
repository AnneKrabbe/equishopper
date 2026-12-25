# Gæstekøb på Equishopper – status og sikker aktivering

**Status: UI og backendforberedelse er på testbranch. Gæstekøb er deaktiveret i produktion og i preview uden særlige miljøvariabler.** Der er ingen ændringer på `main`.

## Brugeroplevelse

Når en besøgende klikker Køb nu, åbnes `/checkout/start?listing=<uuid>`.

- **Fortsæt som gæst**: Angiv en kontakt-e-mail, ingen adgangskode. (Deaktiveret som standard, indtil sikkerhedstest er afsluttet.)
- **Opret bruger**: Eksisterende registrering med e-mailbekræftelse og efterfølgende checkout.
- **Log ind**: Eksisterende login. Købsintentionen bevares og varen lægges i kurven efter login.
- Registrerede brugere sendes direkte til kurven fra checkout-start, hvor varen reserveres gennem den eksisterende cart_items-mekanisme.

## Teknisk design

Supabase `signInAnonymously()` udsteder en midlertidig bruger-id og session. Det er **ikke en registreret konto med adgangskode**, men det opretter internt en auth.users-række, som allerede eksisterende `buyer_id` fremmednøgler kan pege på.

- Gæsten indtaster en e-mailadresse, der kun er kontaktinformation og ikke en verificeret loginidentitet.
- E-mailen gemmes i `orders.guest_email` (migration `20261225230000_guest_checkout_contact.sql`) og gives videre til Stripe som `customer_email`.
- Webhook og ordre-/afsendelsesmail har fallback til gæstens e-mail.
- Gæstekøb er begrænset til **forsendelse til pakkeshop**, da afhentning uden varig loginidentitet ellers kan blokere bekræftelse og udbetaling.
- Køber får en session i browserens sessionStorage, ikke en varig konto på en ny enhed.
- Den oprindelige databasefunktion `create_pending_order` bruges fortsat. Dens faktiske SQL-implementation ligger **ikke i dette repo** og må kontrolleres før aktivering.

## Aktivering – må IKKE springes over

1. **Staging Supabase og Stripe**: Test mod en isoleret database og Stripe-testmode, ikke en aktiv kundedatabase.
2. **Auth-trigger**: Gennemgå hvordan `auth.users` opretter `profiles`. En anonym bruger må ikke give SQL-fejl, efterlade ugyldige profilrækker eller få salgs-/adminrettigheder.
3. **RLS**: Supabase-anonyme brugere bruger Postgres-rollen `authenticated`. Gennemgå politikkerne for `listings`, `profiles`, `orders`, `cart_items`, `offers`, `conversations`, `notifications` og administrative funktioner. Forbudte gæstehandlinger skal begrænses via `(auth.jwt() ->> 'is_anonymous')` efter officielle Supabase-anbefalinger.
4. **RPC**: Gennemgå `create_pending_order`, `cancel_cart_checkout` og ordrebekræftelsestriggere, så en anonym gæst kan reservere og købe uden fuld permanent profil.
5. **Migration**: Installer `guest_email`-kolonnen på staging og verificér at data kun kan læses af ordreparten.
6. **Kundeservice og ordrevisning**: Implementér og test sikker adgang til ordrestatus/indsigelser efter at gæstens browsersession er udløbet (fx verificeret e-mail link eller unik signeret ordreadgang). **Dette er stadig ikke implementeret og blokerer produktion.**
7. **Kommunikation**: Gæstens e-mail og betalingskvittering, sælgers kontakt til gæst, forsendelsesmail, tvister/refusion og levering skal testes, også på en anden enhed.
8. **Misbrug**: Aktiver CAPTCHA/rate limiting før anonym sign-in tillades offentligt.
9. Aktiver `Allow anonymous sign-ins` i Supabase Auth på staging.
10. Efter alt ovenstående er bekræftet: sæt **begge** miljøvariabler `NEXT_PUBLIC_GUEST_CHECKOUT_ENABLED=true` (UI) og `GUEST_CHECKOUT_ENABLED=true` (server) på staging. Lad dem forblive usat på produktion indtil gennemtest.

**Aldrig** aktiver de to flag alene for at se, om gæstekøb virker. Det kan skabe ordreforsendelser og Stripe-betalinger uden sikker efterfølgende køberadgang.

## Resterende spørgsmål

- Gæst skal kunne få adgang til sin ordre fra ordrebekræftelsesmailen uden en permanent session.
- Sælger og gæst skal kunne kommunikere sikkert ved tvister; eksisterende in-app chat kræver varig brugeridentitet.
- Checkout for flere sælgere er særskilt og fortsat ikke aktiveret.
