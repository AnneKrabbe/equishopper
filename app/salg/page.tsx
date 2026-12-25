"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Loader2,
  MapPin,
  Package,
  PackageCheck,
  RefreshCw,
  Store,
  Truck,
  UserRound,
} from "lucide-react";

import Header from "@/components/home/Header";
import ShippingDocuments from "@/components/orders/ShippingDocuments";
import OrderMessageButton from "@/components/orders/OrderMessageButton";
import { supabase } from "@/lib/supabase";

type FulfillmentStatus =
  | "pending"
  | "awaiting_shipment"
  | "ready_for_pickup"
  | "shipped"
  | "completed"
  | "cancelled"
  | "disputed";

type OrderRow = {
  id: string;
  created_at: string;
  buyer_id: string;
  status: string | null;
  payment_status: string | null;
  fulfillment_status: FulfillmentStatus | null;
  shipping_method: "shipping" | "pickup" | string | null;
  subtotal: number | string | null;
  shipping_price: number | string | null;
  buyer_protection_fee: number | string | null;
  seller_fee_bps: number | string | null;
  platform_fee_amount: number | string | null;
  seller_payout_amount: number | string | null;
  total: number | string | null;
  currency: string | null;
  shipping_name: string | null;
  shipping_address_line1: string | null;
  shipping_postal_code: string | null;
  shipping_city: string | null;
  shipping_phone: string | null;
  shipping_note: string | null;
  shipping_carrier: string | null;
  shipping_max_weight_grams: number | null;
  tracking_number: string | null;
  shipping_shipment_id: string | null;
  shipping_label_url: string | null;
  shipping_tracking_url: string | null;
  shipping_label_created_at: string | null;
  paid_at: string | null;
  shipped_at: string | null;
  ready_for_pickup_at: string | null;
  buyer_confirmed_at: string | null;
  completed_at: string | null;
};

type OrderItemRow = {
  id: string;
  order_id: string;
  listing_id: string;
  title_snapshot: string;
  unit_price: number | string;
  quantity: number;
};

type ListingImageRow = {
  listing_id: string;
  image_url: string;
  sort_order: number | null;
};

type BuyerProfile = {
  id: string;
  full_name: string | null;
};

type OrderView = OrderRow & {
  buyerName: string;
  items: Array<
    OrderItemRow & {
      imageUrl: string | null;
    }
  >;
};


const STATUS_ORDER: FulfillmentStatus[] = [
  "awaiting_shipment",
  "disputed",
  "ready_for_pickup",
  "shipped",
  "completed",
];

export default function SalesPage() {
  const router = useRouter();

  const [orders, setOrders] = useState<OrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submittingOrderId, setSubmittingOrderId] = useState<
    string | null
  >(null);
  const [expandedOrderId, setExpandedOrderId] = useState<
    string | null
  >(null);
  const [generatingShipmentCodeOrderId, setGeneratingLabelOrderId] = useState<
    string | null
  >(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [shipmentReminderOrder, setShipmentReminderOrder] = useState<OrderView | null>(null);
  const [packageLimitsConfirmed, setPackageLimitsConfirmed] = useState(false);
  const [daoDirectMode, setDaoDirectMode] = useState(false);
  const [packedWeightGrams, setPackedWeightGrams] = useState("");
  const [packageLengthCm, setPackageLengthCm] = useState("");
  const [packageHeightCm, setPackageHeightCm] = useState("");
  const [packageWidthCm, setPackageWidthCm] = useState("");

  function openShipmentReminder(order: OrderView) {
    setPackageLimitsConfirmed(false);
    setPackedWeightGrams("");
    setPackageLengthCm("");
    setPackageHeightCm("");
    setPackageWidthCm("");
    setShipmentReminderOrder(order);
  }

  const dims = {
    length: Number(packageLengthCm),
    height: Number(packageHeightCm),
    width: Number(packageWidthCm),
  };
  const maxWeight = Number(shipmentReminderOrder?.shipping_max_weight_grams || 0);
  const weight = Number(packedWeightGrams);
  const validDaoParcel =
    packedWeightGrams !== "" &&
    packageLengthCm !== "" && packageHeightCm !== "" && packageWidthCm !== "" &&
    Number.isInteger(weight) && weight > 0 && weight <= maxWeight &&
    [dims.length, dims.height, dims.width].every(
      (n) => Number.isInteger(n) && n > 0 && n <= 80,
    ) && dims.length + 2 * (dims.height + dims.width) <= 240;

  useEffect(() => {
    void loadOrders();
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/shipping/dao/direct-status", { cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ enabled?: boolean }> : null)
      .then((result) => { if (active) setDaoDirectMode(result?.enabled === true); })
      .catch(() => { if (active) setDaoDirectMode(false); });
    return () => { active = false; };
  }, []);

  async function loadOrders(options?: { silent?: boolean }) {
    try {
      if (options?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setErrorMessage("");

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        throw userError;
      }

      if (!user) {
        router.push("/login?redirect=/salg");
        return;
      }

      const { data: orderData, error: ordersError } =
        await supabase
          .from("orders")
          .select(`
            id,
            created_at,
            buyer_id,
            status,
            payment_status,
            fulfillment_status,
            shipping_method,
            subtotal,
            shipping_price,
            buyer_protection_fee,
            seller_fee_bps,
            platform_fee_amount,
            seller_payout_amount,
            total,
            currency,
            shipping_name,
            shipping_address_line1,
            shipping_postal_code,
            shipping_city,
            shipping_phone,
            shipping_note,
            shipping_carrier,
            shipping_max_weight_grams,
            tracking_number,
            shipping_shipment_id,
            shipping_label_url,
            shipping_tracking_url,
            shipping_label_created_at,
            paid_at,
            shipped_at,
            ready_for_pickup_at,
            buyer_confirmed_at,
            completed_at
          `)
          .eq("seller_id", user.id)
          .order("created_at", { ascending: false });

      if (ordersError) {
        throw ordersError;
      }

      const orderRows = (orderData ?? []) as OrderRow[];

      if (orderRows.length === 0) {
        setOrders([]);
        return;
      }

      const orderIds = orderRows.map((order) => order.id);
      const buyerIds = Array.from(
        new Set(orderRows.map((order) => order.buyer_id)),
      );

      const { data: itemData, error: itemsError } =
        await supabase
          .from("order_items")
          .select(`
            id,
            order_id,
            listing_id,
            title_snapshot,
            unit_price,
            quantity
          `)
          .in("order_id", orderIds)
          .order("id", { ascending: true });

      if (itemsError) {
        throw itemsError;
      }

      const itemRows = (itemData ?? []) as OrderItemRow[];
      const listingIds = Array.from(
        new Set(itemRows.map((item) => item.listing_id)),
      );

      let imageRows: ListingImageRow[] = [];

      if (listingIds.length > 0) {
        const { data: imageData, error: imagesError } =
          await supabase
            .from("listing_images")
            .select("listing_id, image_url, sort_order")
            .in("listing_id", listingIds)
            .order("sort_order", { ascending: true });

        if (imagesError) {
          console.error(
            "Kunne ikke hente ordrebilleder:",
            imagesError,
          );
        } else {
          imageRows = (imageData ?? []) as ListingImageRow[];
        }
      }

      let profileRows: BuyerProfile[] = [];

      if (buyerIds.length > 0) {
        const { data: profileData, error: profileError } =
          await supabase
            .from("profiles")
            .select("id, full_name")
            .in("id", buyerIds);

        if (profileError) {
          console.error(
            "Kunne ikke hente køberprofiler:",
            profileError,
          );
        } else {
          profileRows = (profileData ?? []) as BuyerProfile[];
        }
      }

      const firstImageByListing = new Map<string, string>();

      for (const image of imageRows) {
        if (!firstImageByListing.has(image.listing_id)) {
          firstImageByListing.set(
            image.listing_id,
            image.image_url,
          );
        }
      }

      const buyerNameById = new Map(
        profileRows.map((profile) => [
          profile.id,
          profile.full_name?.trim() || "Køber",
        ]),
      );

      const orderViews: OrderView[] = orderRows.map((order) => ({
        ...order,
        buyerName:
          buyerNameById.get(order.buyer_id) ??
          order.shipping_name ??
          "Køber",
        items: itemRows
          .filter((item) => item.order_id === order.id)
          .map((item) => ({
            ...item,
            imageUrl:
              firstImageByListing.get(item.listing_id) ?? null,
          })),
      }));

      setOrders(orderViews);

    } catch (error) {
      console.error("Kunne ikke hente salg:", error);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Dine salg kunne ikke hentes.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  async function triggerItemShippedEmail(orderId: string) {
    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        console.error(
          "Afsendelsesmail kunne ikke sendes: mangler gyldig session.",
          sessionError,
        );
        return;
      }

      const response = await fetch("/api/orders/shipped-email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          orderId,
        }),
      });

      if (!response.ok) {
        const result = (await response.json().catch(() => null)) as
          | { error?: string }
          | null;

        console.error(
          "Afsendelsesmail kunne ikke sendes:",
          result?.error || `HTTP ${response.status}`,
        );
      }
    } catch (error) {
      /*
       * Ordren er allerede markeret som sendt.
       * En mailfejl må derfor ikke få selve handlingen til at fejle.
       */
      console.error("Afsendelsesmail fejlede:", error);
    }
  }

  async function createShipmentCode(
    order: OrderView,
    actualParcel?: {
      packedWeightGrams: number;
      dimensionsCm: { length: number; height: number; width: number };
    },
  ) {
    if (generatingShipmentCodeOrderId || submittingOrderId) {
      return;
    }

    try {
      setGeneratingLabelOrderId(order.id);
      setErrorMessage("");
      setSuccessMessage("");

      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        throw new Error(
          "Din session er udløbet. Log ind igen og prøv på ny.",
        );
      }

      const response = await fetch(
        `/api/orders/${encodeURIComponent(order.id)}/create-shipment`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ packageLimitsConfirmed: true, ...actualParcel }),
        },
      );

      const result = (await response.json().catch(() => null)) as
        | {
            error?: string;
            alreadyCreated?: boolean;
            shipmentId?: string | null;
            trackingNumber?: string | null;
            trackingUrl?: string | null;
            labelUrl?: string | null;
          }
        | null;

      if (!response.ok) {
        throw new Error(
          result?.error || "Forsendelsen kunne ikke oprettes.",
        );
      }

      if (getShippingCarrier(order.shipping_carrier) === "postnord") {
        setSuccessMessage("PostNord-forsendelsen er oprettet. Hent QR-koden nedenfor.");
      } else if (isShopCarrier(order.shipping_carrier)) {
        setSuccessMessage(
          result?.alreadyCreated
            ? "Forsendelsen var allerede oprettet. Hent fragtpapirerne nedenfor."
            : "Forsendelsen er oprettet. Hent fragtpapirerne nedenfor, og følg fragtfirmaets indleveringsvejledning. Markér først varen som sendt, når den er indleveret.",
        );
      } else {
        setSuccessMessage(
          result?.alreadyCreated
            ? "DAO-fragtkoden var allerede oprettet."
            : "DAO-fragtkoden er oprettet. Skriv koden tydeligt på pakken med vandfast tusch, aflever pakken hos DAO, og markér derefter varen som sendt.",
        );
      }

      await loadOrders({ silent: true });
    } catch (error) {
      console.error("Forsendelsen kunne ikke oprettes:", error);

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Forsendelsen kunne ikke oprettes.",
      );
    } finally {
      setGeneratingLabelOrderId(null);
    }
  }

  async function markOrderReady(order: OrderView) {
    if (submittingOrderId || generatingShipmentCodeOrderId) {
      return;
    }

    if (
      order.shipping_method === "shipping" &&
      !order.shipping_shipment_id?.trim() &&
      !order.tracking_number?.trim()
    ) {
      setErrorMessage(
        isShopCarrier(order.shipping_carrier)
          ? "Opret forsendelsen, før du markerer varen som sendt."
          : "Generér DAO-fragtkoden, før du markerer varen som sendt.",
      );
      return;
    }

    try {
      setSubmittingOrderId(order.id);
      setErrorMessage("");
      setSuccessMessage("");

      const { error } = await supabase.rpc(
        "seller_mark_order_ready",
        {
          p_order_id: order.id,
          p_shipping_carrier:
            order.shipping_method === "shipping"
              ? order.shipping_carrier?.trim() || "dao"
              : null,
          p_tracking_number:
            order.shipping_method === "shipping"
              ? order.tracking_number?.trim() || null
              : null,
        },
      );

      if (error) {
        throw error;
      }

      if (order.shipping_method === "shipping") {
        await triggerItemShippedEmail(order.id);
      }

      setSuccessMessage(
        order.shipping_method === "shipping"
          ? "Ordren er markeret som sendt, og køberen er blevet orienteret."
          : "Ordren er markeret som klar til afhentning.",
      );

      await loadOrders({ silent: true });
    } catch (error) {
      console.error("Ordren kunne ikke opdateres:", error);
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Ordren kunne ikke opdateres.",
      );
    } finally {
      setSubmittingOrderId(null);
    }
  }

  const groupedOrders = useMemo(() => {
    const groups = new Map<FulfillmentStatus, OrderView[]>();

    for (const status of STATUS_ORDER) {
      groups.set(status, []);
    }

    for (const order of orders) {
      // Sælgeroversigten viser kun betalte, aktive eller afsluttede handler.
      // En afbrudt Stripe-betaling kan stadig være "unpaid" i databasen,
      // indtil reservationen udløber, og skal derfor ikke vises her.
      if (order.payment_status !== "paid") continue;

      const status = getEffectiveStatus(order);
      if (status === "cancelled" || status === "pending") continue;
      groups.get(status)?.push(order);
    }

    return STATUS_ORDER.map((status) => ({
      status,
      orders: groups.get(status) ?? [],
    })).filter((group) => group.orders.length > 0);
  }, [orders]);

  if (loading) {
    return (
      <main className="min-h-screen bg-[#f8f6f1]">
        <Header />

        <div className="flex min-h-[70vh] items-center justify-center pt-24">
          <Loader2 className="h-8 w-8 animate-spin text-[#063f32]" />
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#f8f6f1]">
      <Header />

      {shipmentReminderOrder && (
        <div
          className="fixed inset-0 z-[9999] flex items-start justify-center overflow-y-auto bg-black/60 px-4 py-5 sm:items-center"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShipmentReminderOrder(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="shipment-reminder-title"
            aria-describedby="shipment-reminder-description"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                setShipmentReminderOrder(null);
              }
            }}
            className="my-auto max-h-[calc(100dvh-2.5rem)] w-full max-w-md overflow-y-auto rounded-[28px] bg-white p-5 shadow-2xl sm:p-7"
          >
            <h2
              id="shipment-reminder-title"
              className="font-serif text-2xl text-[#063f32]"
            >
              Kontrollér pakken før {getCarrierName(shipmentReminderOrder.shipping_carrier)}-fragt
            </h2>
            <p
              id="shipment-reminder-description"
              className="mt-4 text-sm leading-6 text-stone-600"
            >
              Ordren indeholder {shipmentReminderOrder.items.length} {shipmentReminderOrder.items.length === 1 ? "vare" : "varer"}.
              {" "}Pak varerne samlet i én pakke, og kontrollér den færdige
              pakkes vægt og mål, inden du opretter forsendelsen.
            </p>
            <div className="mt-4 rounded-2xl bg-[#f8f6f1] p-4 text-sm leading-7 text-stone-700">
              <p className="font-semibold text-[#063f32]">
                Valgt vægtklasse: maks. {Number(shipmentReminderOrder.shipping_max_weight_grams ?? 0) / 1000} kg
              </p>
              {isShopCarrier(shipmentReminderOrder.shipping_carrier) ? (
                <p className="text-xs leading-5 text-stone-600">
                  Kontrollér også fragtfirmaets gældende målgrænser for
                  den valgte pakkeservice, før du opretter forsendelsen.
                </p>
              ) : (
                <>
                  <p>Maksimal længde: 80 cm</p>
                  <p>Længde + omkreds: maks. 240 cm</p>
                  <p className="text-xs leading-5 text-stone-500">
                    Omkreds beregnes som 2 × bredde + 2 × højde.
                    Pakken kan omtrent svare til en mellemstor flyttekasse,
                    men dens faktiske mål skal stadig kontrolleres.
                  </p>
                </>
              )}
            </div>
            {daoDirectMode && getShippingCarrier(shipmentReminderOrder.shipping_carrier) === "dao" && (
              <div className="mt-4 space-y-3 rounded-2xl border border-[#eadfcb] p-4">
                <p className="text-sm font-semibold text-[#063f32]">
                  Den færdigpakkede pakkes faktiske vægt og mål
                </p>
                <p className="text-xs leading-5 text-stone-600">
                  DAO kræver pakkens faktiske mål. Mål den lukkede pakke og
                  angiv hele centimeter og vægten i gram.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: "Vægt (gram)", value: packedWeightGrams, set: setPackedWeightGrams, max: maxWeight },
                    { label: "Længde (cm)", value: packageLengthCm, set: setPackageLengthCm, max: 80 },
                    { label: "Bredde (cm)", value: packageWidthCm, set: setPackageWidthCm, max: 80 },
                    { label: "Højde (cm)", value: packageHeightCm, set: setPackageHeightCm, max: 80 },
                  ].map((field) => (
                    <label key={field.label} className="text-xs font-medium text-stone-700">
                      <span className="mb-1 block">{field.label}</span>
                      <input
                        type="number"
                        min={1}
                        max={field.max}
                        step={1}
                        required
                        value={field.value}
                        onChange={(event) => field.set(event.target.value)}
                        className="w-full rounded-lg border border-[#eadfcb] bg-white px-3 py-2 text-base text-[#063f32]"
                      />
                    </label>
                  ))}
                </div>
                {!validDaoParcel && (
                  <p className="text-xs text-stone-500">
                    Udfyld alle fire felter. Længde + omkreds må højst være 240 cm.
                  </p>
                )}
              </div>
            )}
            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-[#eadfcb] p-3 text-sm leading-6 text-stone-700">
              <input
                type="checkbox"
                checked={packageLimitsConfirmed}
                onChange={(event) => setPackageLimitsConfirmed(event.target.checked)}
                className="mt-1 h-4 w-4 accent-[#063f32]"
              />
              <span>
                Jeg bekræfter, at den færdigpakkede forsendelse overholder
                den valgte vægtklasse og det valgte fragtfirmas størrelsesgrænser.
              </span>
            </label>
            <p className="mt-4 text-xs leading-5 text-stone-500">
              Vi anbefaler også, at du tager billeder af varen og indpakningen,
              inden pakken sendes. Hvis pakken ikke kan overholde grænserne,
              må du ikke oprette forsendelsen. Kontakt Equishopper for hjælp.
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  const order = shipmentReminderOrder;
                  setShipmentReminderOrder(null);
                  setPackageLimitsConfirmed(false);
                  void createShipmentCode(order,
                    daoDirectMode && getShippingCarrier(order.shipping_carrier) === "dao"
                      ? { packedWeightGrams: weight, dimensionsCm: dims }
                      : undefined,
                  );
                }}
                disabled={!packageLimitsConfirmed || (
                  daoDirectMode &&
                  getShippingCarrier(shipmentReminderOrder.shipping_carrier) === "dao" &&
                  !validDaoParcel
                )}
                className="rounded-full bg-[#d4af37] px-5 py-3 font-semibold text-[#063f32] transition hover:bg-[#e1c05a] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {getShippingCarrier(shipmentReminderOrder.shipping_carrier) === "postnord"
                  ? "Bekræft og dan QR-kode"
                  : isShopCarrier(shipmentReminderOrder.shipping_carrier)
                    ? "Bekræft og opret forsendelse"
                    : "Bekræft og opret DAO-fragtkode"}
              </button>
              <button
                type="button"
                onClick={() => { setShipmentReminderOrder(null); setPackageLimitsConfirmed(false); }}
                autoFocus
                className="rounded-full border border-[#063f32] px-5 py-3 font-semibold text-[#063f32] transition hover:bg-[#063f32] hover:text-white"
              >
                Annuller
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="mx-auto max-w-6xl px-4 pb-20 pt-28 md:px-8 md:pt-36">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm uppercase tracking-[0.22em] text-[#b79a3d]">
              Sælgeroversigt
            </p>

            <h1 className="mt-2 font-serif text-4xl text-[#063f32] md:text-5xl">
              Mine salg
            </h1>

            <p className="mt-3 max-w-2xl leading-7 text-stone-600">
              Se dine betalte ordrer, leveringsoplysninger og
              markér varer som sendt eller klar til afhentning.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadOrders({ silent: true })}
            disabled={refreshing}
            className="inline-flex items-center justify-center gap-2 self-start rounded-full border border-[#063f32] px-5 py-3 text-sm font-semibold text-[#063f32] transition hover:bg-[#063f32] hover:text-white disabled:cursor-not-allowed disabled:opacity-60 sm:self-auto"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                refreshing ? "animate-spin" : ""
              }`}
            />
            Opdater
          </button>
        </div>

        {errorMessage && (
          <div className="mt-7 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-red-700">
            <AlertCircle className="mt-0.5 h-5 w-5 flex-none" />
            <p>{errorMessage}</p>
          </div>
        )}

        {successMessage && (
          <div className="mt-7 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none" />
            <p>{successMessage}</p>
          </div>
        )}

        {groupedOrders.length === 0 ? (
          <section className="mt-8 rounded-[30px] border border-[#eadfcb] bg-white p-10 text-center shadow-sm md:p-14">
            <Store className="mx-auto h-12 w-12 text-[#d4af37]" />

            <h2 className="mt-5 font-serif text-3xl text-[#063f32]">
              Du har ingen salg endnu
            </h2>

            <p className="mt-3 text-stone-600">
              Når en køber betaler for en af dine varer, vises
              ordren her.
            </p>

            <Link
              href="/opret-annonce"
              className="mt-7 inline-flex rounded-full bg-[#d4af37] px-7 py-3.5 font-semibold text-[#063f32] transition hover:bg-[#e1c05a]"
            >
              Opret annonce
            </Link>
          </section>
        ) : (
          <div className="mt-8 space-y-10">
            {groupedOrders.map((group) => (
              <section key={group.status}>
                <div className="mb-4 flex items-center gap-3">
                  <StatusIcon status={group.status} />

                  <div>
                    <h2 className="font-serif text-2xl text-[#063f32]">
                      {getStatusLabel(group.status)}
                    </h2>

                    <p className="text-sm text-stone-500">
                      {group.orders.length}{" "}
                      {group.orders.length === 1
                        ? "ordre"
                        : "ordrer"}
                    </p>
                  </div>
                </div>

                <div className="space-y-5">
                  {group.orders.map((order) => {
                    const carrier = getShippingCarrier(order.shipping_carrier);
                    const isPostNord = carrier === "postnord";
                    const effectiveStatus =
                      getEffectiveStatus(order);
                    const isExpanded =
                      expandedOrderId === order.id;
                    const canMarkReady =
                      effectiveStatus ===
                        "awaiting_shipment" &&
                      order.payment_status === "paid";
                    const hasShipment = Boolean(
                      order.shipping_shipment_id?.trim() ||
                        order.tracking_number?.trim(),
                    );

                    return (
                      <article
                        key={order.id}
                        className="overflow-hidden rounded-[28px] border border-[#eadfcb] bg-white shadow-sm"
                      >
                        <div className="p-5 md:p-7">
                          <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
                            <div>
                              <div className="flex flex-wrap items-center gap-3">
                                <StatusBadge
                                  status={effectiveStatus}
                                />

                                <span className="text-sm text-stone-500">
                                  {formatDate(order.created_at)}
                                </span>
                              </div>

                              <p className="mt-3 text-sm text-stone-500">
                                Ordre #
                                {order.id
                                  .slice(0, 8)
                                  .toUpperCase()}
                              </p>

                              <div className="mt-3 flex items-center gap-2 text-sm text-stone-600">
                                <UserRound className="h-4 w-4 text-[#b79a3d]" />
                                <span>{order.buyerName}</span>
                              </div>
                            </div>

                            <div className="text-left md:text-right">
                              <p className="text-sm text-stone-500">
                                Din udbetaling
                              </p>

                              <p className="mt-1 font-serif text-2xl text-[#063f32]">
                                {formatMinorMoney(
                                  order.seller_payout_amount,
                                )}
                              </p>

                              <p className="mt-1 text-xs text-stone-500">
                                Efter sælgergebyr
                              </p>
                            </div>
                          </div>

                          <div className="mt-6 space-y-4">
                            {order.items.map((item) => (
                              <div
                                key={item.id}
                                className="flex gap-4 rounded-2xl bg-[#f8f6f1] p-4"
                              >
                                <Link
                                  href={`/listing/${item.listing_id}`}
                                  className="h-24 w-20 flex-none overflow-hidden rounded-xl bg-[#eee8dc]"
                                >
                                  {item.imageUrl ? (
                                    <img
                                      src={item.imageUrl}
                                      alt={item.title_snapshot}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <div className="flex h-full items-center justify-center">
                                      <Package className="h-6 w-6 text-stone-400" />
                                    </div>
                                  )}
                                </Link>

                                <div className="min-w-0 flex-1">
                                  <Link
                                    href={`/listing/${item.listing_id}`}
                                    className="font-serif text-lg text-[#063f32] hover:underline"
                                  >
                                    {item.title_snapshot}
                                  </Link>

                                  <p className="mt-2 text-sm text-stone-500">
                                    Antal: {item.quantity}
                                  </p>

                                  <p className="mt-2 font-semibold text-stone-800">
                                    {formatMoney(
                                      Number(item.unit_price) *
                                        item.quantity,
                                    )}
                                  </p>
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Når DAO-koden er oprettet, vises vejledningen
                              i den mørkegrønne boks i stedet for to gange. */}
                          {!(order.shipping_method === "shipping" &&
                            hasShipment &&
                            effectiveStatus === "awaiting_shipment") && (
                            <StatusExplanation
                              order={order}
                              status={effectiveStatus}
                            />
                          )}

                          {canMarkReady && (
                            <div className="mt-5 rounded-2xl border border-[#eadfcb] bg-[#fcfaf6] p-4">
                              {order.shipping_method === "shipping" ? (
                                <>
                                  <h3 className="font-semibold text-[#063f32]">
                                    {getCarrierName(order.shipping_carrier)}-fragt
                                  </h3>

                                  {!hasShipment ? (
                                    <>
                                      <p className="mt-2 text-sm leading-6 text-stone-600">
                                        {isPostNord
                                          ? "Dan QR-koden og vis den i PostNord-pakkeshoppen, når du indleverer pakken. Markér først ordren som sendt efter indlevering."
                                          : isShopCarrier(order.shipping_carrier)
                                            ? `Opret først din forsendelse med ${getCarrierName(order.shipping_carrier)}. Hent derefter QR-kode, hvis den tilbydes, eller en fragtlabel. Følg fragtfirmaets instruktioner, og markér først varen som sendt efter indlevering.`
                                            : "Generér først din DAO-fragtkode. Når koden er oprettet, skriver du den tydeligt på pakken med vandfast tusch. Aflever derefter pakken hos DAO og markér varen som sendt."}
                                      </p>

                                      <button
                                        type="button"
                                        onClick={() => {
                                           openShipmentReminder(order);
                                         }}
                                        disabled={
                                          generatingShipmentCodeOrderId === order.id ||
                                          submittingOrderId === order.id
                                        }
                                        className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#d4af37] px-6 py-3.5 font-semibold text-[#063f32] transition hover:bg-[#e1c05a] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                                      >
                                        {generatingShipmentCodeOrderId === order.id ? (
                                          <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                          <Package className="h-4 w-4" />
                                        )}

                                        {generatingShipmentCodeOrderId === order.id
                                          ? isPostNord ? "Danner QR-kode…" : "Opretter forsendelse..."
                                          : isPostNord
                                            ? "Dan QR-kode"
                                            : isShopCarrier(order.shipping_carrier)
                                              ? "Opret forsendelse"
                                              : "Generér DAO-fragtkode"}
                                      </button>
                                    </>
                                  ) : (
                                    <>
                                      <div className="mt-3 rounded-2xl bg-[#063f32] p-5 text-white shadow-sm">
                                        <div className="flex items-start gap-3">
                                          <CheckCircle2 className="mt-0.5 h-5 w-5 flex-none text-[#d4af37]" />
                                          <div className="min-w-0 flex-1">
                                            <p className="font-semibold text-white">
                                              {isShopCarrier(order.shipping_carrier)
                                                ? `${getCarrierName(order.shipping_carrier)}-forsendelse oprettet`
                                                : "DAO-fragtkode oprettet"}
                                            </p>

                                            {order.tracking_number && (
                                              <p className="mt-2 break-all text-sm text-white">
                                                {isShopCarrier(order.shipping_carrier) ? "Trackingnummer" : "DAO-fragtkode"}: <span className="font-semibold">{order.tracking_number}</span>
                                              </p>
                                            )}

                                            <p className="mt-3 text-sm leading-6 text-white">
                                              {isPostNord
                                                ? "Hent QR-koden nedenfor, og vis den på din telefon i en PostNord-pakkeshop, når du indleverer pakken. Markér først ordren som sendt efter indlevering."
                                                : isShopCarrier(order.shipping_carrier)
                                                  ? "Hent QR-kode, hvis fragtfirmaet tilbyder den, ellers fragtlabel nedenfor. Trackingnummeret er ikke i sig selv en indleveringskode. Følg fragtfirmaets instruktioner, og markér først ordren som sendt efter indlevering."
                                                  : "Skriv koden tydeligt på pakken med vandfast tusch, og aflever pakken hos DAO. Markér først ordren som sendt, når du har afleveret pakken."}
                                            </p>
                                          </div>
                                        </div>

                                        <div className="mt-4 border-t border-white/25 pt-4">
                                          <p className="font-semibold text-[#f2d574]">
                                            📸 Husk at dokumentere din forsendelse
                                          </p>
                                          <p className="mt-2 text-sm leading-6 text-white">
                                            For din egen sikkerhed anbefaler Equishopper,
                                            at du tager billeder af varens stand og af,
                                            hvordan den er pakket og beskyttet. Optag
                                            gerne en kort video, når pakken lukkes og forsegles.
                                          </p>
                                          <p className="mt-2 text-xs leading-5 text-white/85">
                                            Gem dokumentationen, indtil handlen er afsluttet.
                                            Det er en anbefaling – ikke et krav.
                                          </p>
                                        </div>
                                      </div>

                                      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                                        {!isShopCarrier(order.shipping_carrier) && order.shipping_label_url && (
                                          <a
                                            href={order.shipping_label_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center justify-center gap-2 rounded-full border border-[#063f32] px-6 py-3.5 font-semibold text-[#063f32] transition hover:bg-[#063f32] hover:text-white"
                                          >
                                            <Package className="h-4 w-4" />
                                            Åbn fragtlabel (alternativ)
                                          </a>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() =>
                                            void markOrderReady(order)
                                          }
                                          disabled={
                                            submittingOrderId === order.id ||
                                            generatingShipmentCodeOrderId === order.id
                                          }
                                          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#d4af37] px-6 py-3.5 font-semibold text-[#063f32] transition hover:bg-[#e1c05a] disabled:cursor-not-allowed disabled:opacity-60"
                                        >
                                          {submittingOrderId === order.id ? (
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                          ) : (
                                            <Truck className="h-4 w-4" />
                                          )}

                                          {submittingOrderId === order.id
                                            ? "Marker som sendt..."
                                            : "Marker som sendt"}
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </>
                              ) : (
                                <>
                                  <h3 className="font-semibold text-[#063f32]">
                                    Afhentning
                                  </h3>

                                  <p className="mt-2 text-sm leading-6 text-stone-600">
                                    Markér ordren som klar, når køberen kan
                                    afhente varen.
                                  </p>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      void markOrderReady(order)
                                    }
                                    disabled={
                                      submittingOrderId === order.id ||
                                      generatingShipmentCodeOrderId === order.id
                                    }
                                    className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#d4af37] px-6 py-3.5 font-semibold text-[#063f32] transition hover:bg-[#e1c05a] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                                  >
                                    {submittingOrderId === order.id ? (
                                      <Loader2 className="h-4 w-4 animate-spin" />
                                    ) : (
                                      <PackageCheck className="h-4 w-4" />
                                    )}

                                    {submittingOrderId === order.id
                                      ? "Gemmer..."
                                      : "Marker som klar til afhentning"}
                                  </button>
                                </>
                              )}
                            </div>
                          )}

                          {order.shipping_method === "shipping" &&
                            hasShipment &&
                            carrier && (
                              <div className="mt-5 rounded-2xl border border-[#eadfcb] bg-white p-4">
                                <p className="font-semibold text-[#063f32]">
                                  {isPostNord ? "Sporing og QR-kode" : "Sporing og fragtpapirer"}
                                </p>
                                <ShippingDocuments
                                  orderId={order.id}
                                  carrier={carrier}
                                  trackingNumber={order.tracking_number}
                                  trackingUrl={order.shipping_tracking_url}
                                  isSeller
                                />
                              </div>
                            )}

                          <div className="mt-6">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOrderId(
                                  isExpanded ? null : order.id,
                                )
                              }
                              className="inline-flex items-center gap-2 text-sm font-semibold text-[#0b5a47]"
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-4 w-4" />
                              ) : (
                                <ChevronDown className="h-4 w-4" />
                              )}

                              {isExpanded
                                ? "Skjul detaljer"
                                : "Vis ordre og køberoplysninger"}
                            </button>
                            <OrderMessageButton
                              orderId={order.id}
                              otherParty="buyer"
                            />
                          </div>
                        </div>

                        {isExpanded && (
                          <OrderDetails order={order} />
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

function OrderDetails({ order }: { order: OrderView }) {
  const isShipping = order.shipping_method === "shipping";

  return (
    <div className="border-t border-[#eadfcb] bg-[#fcfaf6] p-5 md:p-7">
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h3 className="font-semibold text-[#063f32]">
            Køber og levering
          </h3>

          <div className="mt-3 space-y-2 text-sm leading-6 text-stone-600">
            <p className="font-medium text-stone-800">
              {order.shipping_name || order.buyerName}
            </p>

            <p>{isShipping ? "Fragt" : "Afhentning"}</p>

            {isShipping && (
              <>
                {order.shipping_address_line1 && (
                  <p>{order.shipping_address_line1}</p>
                )}

                {(order.shipping_postal_code ||
                  order.shipping_city) && (
                  <p>
                    {order.shipping_postal_code}{" "}
                    {order.shipping_city}
                  </p>
                )}
              </>
            )}

            {order.shipping_phone && (
              <p>Telefon: {order.shipping_phone}</p>
            )}

            {order.shipping_note && (
              <p className="mt-3 rounded-xl bg-white p-3">
                Besked: {order.shipping_note}
              </p>
            )}
          </div>
        </div>

        <div>
          <h3 className="font-semibold text-[#063f32]">
            Økonomi
          </h3>

          <div className="mt-3 space-y-2 text-sm">
            <DetailRow
              label="Varesalg"
              value={formatMoney(order.subtotal)}
            />

            <DetailRow
              label={`Sælgergebyr${formatFeeRate(order.seller_fee_bps)}`}
              value={`- ${formatMinorMoney(order.platform_fee_amount)}`}
            />

            <div className="my-3 border-t border-[#eadfcb]" />

            <DetailRow
              label="Din udbetaling"
              value={formatMinorMoney(order.seller_payout_amount)}
              strong
            />
          </div>
        </div>
      </div>

      {(order.shipping_carrier ||
        order.tracking_number ||
        order.shipping_label_url) && (
        <div className="mt-6 rounded-2xl border border-[#eadfcb] bg-white p-4">
          <div className="flex items-start gap-3">
            <Truck className="mt-0.5 h-5 w-5 flex-none text-[#0b5a47]" />

            <div>
              <h3 className="font-semibold text-[#063f32]">
                Forsendelse
              </h3>

              {order.shipping_carrier && (
                <p className="mt-2 text-sm text-stone-600">
                  Fragtfirma: {order.shipping_carrier}
                </p>
              )}

              {order.tracking_number && (
                <p className="mt-1 break-all text-sm text-stone-600">
                  {isShopCarrier(order.shipping_carrier)
                    ? "Trackingnummer"
                    : "DAO-fragtkode"}: {order.tracking_number}
                </p>
              )}

              {!isShopCarrier(order.shipping_carrier) && order.shipping_label_url && (
                <a
                  href={order.shipping_label_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex rounded-full border border-[#063f32] px-4 py-2 text-sm font-semibold text-[#063f32] transition hover:bg-[#063f32] hover:text-white"
                >
                  Åbn fragtlabel (alternativ)
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatusExplanation({
  order,
  status,
}: {
  order: OrderView;
  status: FulfillmentStatus;
}) {
  const content: Record<
    FulfillmentStatus,
    {
      text: string;
      icon: typeof Clock3;
    }
  > = {
    pending: {
      text:
        order.payment_status === "paid"
          ? "Betalingen er modtaget. Ordren er klar til behandling."
          : "Ordren afventer betaling fra køberen.",
      icon: Clock3,
    },
    awaiting_shipment: {
      text:
        order.shipping_method === "pickup"
          ? "Betalingen er modtaget. Gør varen klar og markér den som klar til afhentning."
          : order.shipping_shipment_id || order.tracking_number
            ? isShopCarrier(order.shipping_carrier)
              ? "Forsendelsen er oprettet. Hent fragtpapirerne, og indlevér pakken hos fragtfirmaet, før du markerer den som sendt."
              : "DAO-fragtkoden er oprettet. Skriv koden tydeligt på pakken med vandfast tusch, aflever pakken hos DAO, og markér derefter varen som sendt."
            : getShippingCarrier(order.shipping_carrier) === "postnord"
              ? "Betalingen er modtaget. Dan QR-koden, før du indleverer pakken."
              : isShopCarrier(order.shipping_carrier)
                ? "Betalingen er modtaget. Opret forsendelsen og hent fragtpapirerne, før du sender varen."
                : "Betalingen er modtaget. Generér DAO-fragtkoden, før du sender varen.",
      icon: Clock3,
    },
    ready_for_pickup: {
      text:
        "Du har markeret varen som klar til afhentning. Ordren afventer køberens bekræftelse.",
      icon: MapPin,
    },
    shipped: {
      text:
        "Varen er markeret som sendt. Ordren afventer køberens bekræftelse.",
      icon: Truck,
    },
    completed: {
      text:
        "Køberen har bekræftet modtagelsen. Ordren er afsluttet.",
      icon: CheckCircle2,
    },
    cancelled: {
      text: "Ordren er annulleret.",
      icon: AlertCircle,
    },
    disputed: {
      text:
        "Ordren er sat på pause, mens sagen bliver undersøgt.",
      icon: AlertCircle,
    },
  };

  const item = content[status];
  const Icon = item.icon;

  return (
    <div className="mt-5 flex items-start gap-3 rounded-2xl border border-[#eadfcb] p-4 text-sm leading-6 text-stone-600">
      <Icon className="mt-0.5 h-5 w-5 flex-none text-[#b79a3d]" />
      <p>{item.text}</p>
    </div>
  );
}

function StatusBadge({
  status,
}: {
  status: FulfillmentStatus;
}) {
  const className: Record<FulfillmentStatus, string> = {
    pending: "bg-stone-100 text-stone-700",
    awaiting_shipment: "bg-amber-50 text-amber-800",
    ready_for_pickup: "bg-blue-50 text-blue-800",
    shipped: "bg-sky-50 text-sky-800",
    completed: "bg-emerald-50 text-emerald-800",
    cancelled: "bg-red-50 text-red-700",
    disputed: "bg-orange-50 text-orange-800",
  };

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1.5 text-xs font-semibold ${className[status]}`}
    >
      {getStatusLabel(status)}
    </span>
  );
}

function StatusIcon({
  status,
}: {
  status: FulfillmentStatus;
}) {
  const iconMap = {
    pending: Clock3,
    awaiting_shipment: Clock3,
    ready_for_pickup: MapPin,
    shipped: Truck,
    completed: CheckCircle2,
    cancelled: AlertCircle,
    disputed: AlertCircle,
  };

  const Icon = iconMap[status];

  return (
    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-[#b79a3d] shadow-sm">
      <Icon className="h-5 w-5" />
    </div>
  );
}

function DetailRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-4 ${
        strong
          ? "font-semibold text-[#063f32]"
          : "text-stone-600"
      }`}
    >
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

type SupportedCarrier = "dao" | "gls" | "postnord";

function getShippingCarrier(value: string | null): SupportedCarrier | null {
  const carrier = value?.trim().toLowerCase();
  if (!carrier || carrier === "dao") return "dao";
  if (carrier === "gls" || carrier === "postnord") return carrier;
  return null;
}

function isShopCarrier(value: string | null): boolean {
  const carrier = getShippingCarrier(value);
  return carrier === "gls" || carrier === "postnord";
}

function getCarrierName(value: string | null): string {
  const carrier = getShippingCarrier(value);
  if (carrier === "gls") return "GLS";
  if (carrier === "postnord") return "PostNord";
  return "DAO";
}

function getEffectiveStatus(
  order: OrderRow,
): FulfillmentStatus {
  if (
    order.status === "cancelled" ||
    order.payment_status === "cancelled"
  ) {
    return "cancelled";
  }

  if (order.fulfillment_status) {
    if (
      order.fulfillment_status === "pending" &&
      order.payment_status === "paid"
    ) {
      return "awaiting_shipment";
    }

    return order.fulfillment_status;
  }

  return order.payment_status === "paid"
    ? "awaiting_shipment"
    : "pending";
}

function getStatusLabel(status: FulfillmentStatus) {
  const labels: Record<FulfillmentStatus, string> = {
    pending: "Afventer betaling",
    awaiting_shipment: "Skal behandles",
    ready_for_pickup: "Klar til afhentning",
    shipped: "Sendt",
    completed: "Afsluttet",
    cancelled: "Annulleret",
    disputed: "Tvist",
  };

  return labels[status];
}

function formatMoney(
  value: number | string | null | undefined,
) {
  const amount = Number(value ?? 0);

  if (!Number.isFinite(amount)) {
    return new Intl.NumberFormat("da-DK", {
      style: "currency",
      currency: "DKK",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(0);
  }

  const hasDecimals = !Number.isInteger(amount);

  return new Intl.NumberFormat("da-DK", {
    style: "currency",
    currency: "DKK",
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

function formatMinorMoney(
  value: number | string | null | undefined,
) {
  const amountInMinorUnits = Number(value ?? 0);

  if (!Number.isFinite(amountInMinorUnits)) {
    return formatMoney(0);
  }

  return formatMoney(amountInMinorUnits / 100);
}

function formatFeeRate(
  value: number | string | null | undefined,
) {
  const bps = Number(value);

  if (!Number.isFinite(bps)) {
    return "";
  }

  const percent = bps / 100;

  return ` (${percent.toLocaleString("da-DK", {
    minimumFractionDigits: Number.isInteger(percent) ? 0 : 1,
    maximumFractionDigits: 2,
  })} %)`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("da-DK", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
