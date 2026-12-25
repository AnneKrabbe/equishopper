"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2, LockKeyhole, Mail, ShoppingBag, UserPlus } from "lucide-react";
import Header from "@/components/home/Header";
import { setAuthPersistence, supabase } from "@/lib/supabase";

const GUEST_ENABLED = process.env.NEXT_PUBLIC_GUEST_CHECKOUT_ENABLED === "true";
const GUEST_EMAIL_KEY = "equishopper-guest-checkout-email";

type ListingInfo = {
  id: string;
  title: string;
  price: number;
  seller_id: string;
  status: string | null;
  reserved_by: string | null;
};

export default function CheckoutStartPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f8f6f1] pt-36 text-center">Henter varen...</div>}>
      <CheckoutStartContent />
    </Suspense>
  );
}

function CheckoutStartContent() {
  const router = useRouter();
  const search = useSearchParams();
  const listingId = search.get("listing") ?? "";
  const validListingId = /^[a-f0-9]{8}-[a-f0-9-]{27,}$/i.test(listingId);
  const [listing, setListing] = useState<ListingInfo | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  const returnToCheckout = `/checkout/start?listing=${encodeURIComponent(listingId)}`;
  const loginHref = `/login?redirect=${encodeURIComponent(returnToCheckout)}`;
  const registerHref = `/register?redirect=${encodeURIComponent(returnToCheckout)}`;

  useEffect(() => {
    let alive = true;
    async function init() {
      if (!validListingId) {
        if (alive) { setMessage("Vi kunne ikke finde varen. Gå tilbage til annoncerne."); setInitializing(false); }
        return;
      }
      const { data, error } = await supabase
        .from("listings")
        .select("id, title, price, seller_id, status, reserved_by")
        .eq("id", listingId)
        .maybeSingle();
      if (!alive) return;
      if (error || !data) {
        setMessage("Denne annonce kunne ikke hentes.");
        setInitializing(false);
        return;
      }
      setListing(data as ListingInfo);

      const { data: { user } } = await supabase.auth.getUser();
      if (!alive) return;
      if (user && !user.is_anonymous) {
        try {
          await reserveForUser(data as ListingInfo, user.id);
          router.replace("/kurv");
          return;
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Varen kunne ikke lægges i kurven.");
        }
      }
      setInitializing(false);
    }
    void init();
    return () => { alive = false; };
  }, [listingId, router, validListingId]);

  async function reserveForUser(item: ListingInfo, userId: string) {
    if (item.seller_id === userId) throw new Error("Du kan ikke købe din egen annonce.");
    if (item.status !== "active" || item.reserved_by) {
      throw new Error("Varen er ikke længere tilgængelig.");
    }
    const { error } = await supabase.from("cart_items").insert({
      listing_id: item.id,
      user_id: userId,
    });
    if (error && error.code !== "23505") throw error;
    window.dispatchEvent(new Event("equishopper-cart-changed"));
  }

  async function continueAsGuest() {
    if (!GUEST_ENABLED || busy || !listing) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setMessage("Indtast en gyldig e-mailadresse, så vi kan sende din ordrebekræftelse.");
      return;
    }
    try {
      setBusy(true);
      setMessage("");
      const { data: { user: existing } } = await supabase.auth.getUser();
      let guest = existing;
      if (!guest) {
        // Session-scoped, so a guest can't silently become a permanent user.
        setAuthPersistence(false);
        const { data, error } = await supabase.auth.signInAnonymously();
        if (error || !data.user) {
          throw new Error("Gæstekøb kan ikke startes endnu. Prøv at oprette en bruger i stedet.");
        }
        guest = data.user;
      }
      if (!guest) throw new Error("Gæstekøb kunne ikke startes.");
      window.sessionStorage.setItem(GUEST_EMAIL_KEY, email.trim().toLowerCase());
      await reserveForUser(listing, guest.id);
      router.replace("/kurv?guest=1");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Kunne ikke starte gæstekøb.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f8f6f1]">
      <Header />
      <div className="mx-auto max-w-4xl px-5 pb-20 pt-32 md:pt-40">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-[#b79a3d]">Sikker handel</p>
        <h1 className="mt-3 font-serif text-4xl text-[#063f32] md:text-5xl">Sådan vil du købe</h1>
        <p className="mt-4 max-w-2xl text-stone-600">Du vælger selv, om du vil handle som gæst eller oprette en konto på Equishopper.</p>

        {listing && (
          <div className="mt-8 rounded-2xl border border-[#eadfcb] bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-widest text-stone-500">Din vare</p>
            <p className="mt-2 font-semibold text-[#063f32]">{listing.title}</p>
            <p className="mt-1 text-stone-700">{Number(listing.price).toLocaleString("da-DK")} kr. før fragt og køberbeskyttelse</p>
          </div>
        )}

        {initializing ? (
          <div className="mt-10 flex items-center gap-2 text-stone-600"><Loader2 className="h-5 w-5 animate-spin" /> Forbereder køb...</div>
        ) : (
          <div className="mt-8 grid gap-5 md:grid-cols-2">
            <section className="rounded-[26px] border border-[#eadfcb] bg-white p-6 shadow-sm">
              <ShoppingBag className="h-9 w-9 text-[#063f32]" aria-hidden="true" />
              <h2 className="mt-4 font-serif text-2xl text-[#063f32]">Fortsæt som gæst</h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                Køb uden at oprette adgangskode. Vi bruger din e-mail til oplysninger om ordren.
              </p>
              <label htmlFor="guest-email" className="mt-5 block text-sm font-medium text-stone-700">Din e-mail</label>
              <div className="relative mt-2">
                <Mail className="absolute left-3 top-3 h-5 w-5 text-stone-400" aria-hidden="true"/>
                <input id="guest-email" type="email" autoComplete="email" value={email}
                  onChange={(event) => setEmail(event.target.value)} disabled={busy || !GUEST_ENABLED}
                  placeholder="navn@email.dk"
                  className="w-full rounded-xl border border-stone-300 bg-white py-3 pl-10 pr-3 outline-none focus:border-[#063f32] disabled:bg-stone-100"/>
              </div>
              <button type="button" onClick={() => void continueAsGuest()}
                disabled={!GUEST_ENABLED || busy || !listing || listing.status !== "active" || Boolean(listing.reserved_by)}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#d4af37] px-5 py-3 font-semibold text-[#063f32] disabled:cursor-not-allowed disabled:opacity-55">
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Fortsæt som gæst
              </button>
              {!GUEST_ENABLED && (
                <p className="mt-3 text-xs leading-5 text-amber-800">Gæstebetaling er endnu ikke aktiveret. Vi tester sikkerheden i ordre- og udbetalingsflowet først.</p>
              )}
            </section>

            <section className="rounded-[26px] border border-[#eadfcb] bg-white p-6 shadow-sm">
              <UserPlus className="h-9 w-9 text-[#063f32]" aria-hidden="true"/>
              <h2 className="mt-4 font-serif text-2xl text-[#063f32]">Opret bruger eller log ind</h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                Gem dine køb, kontakt sælgeren, og følg dine ordrer fra din profil.
              </p>
              <div className="mt-9 flex flex-col gap-3">
                <Link href={registerHref} className="rounded-full bg-[#063f32] px-5 py-3 text-center font-semibold text-white">Opret bruger</Link>
                <Link href={loginHref} className="rounded-full border border-[#063f32] px-5 py-3 text-center font-semibold text-[#063f32]">Jeg har allerede en bruger</Link>
              </div>
            </section>
          </div>
        )}
        {message && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{message}</p>}
        <div className="mt-7 flex items-center gap-2 text-sm text-stone-500">
          <LockKeyhole className="h-4 w-4" aria-hidden="true"/>
          Betalingen foregår sikkert via Stripe.
        </div>
        <Link href={validListingId ? `/listing/${listingId}` : "/annoncer"} className="mt-7 inline-block text-sm font-medium text-[#063f32] underline">
          Tilbage til varen
        </Link>
      </div>
    </main>
  );
}
