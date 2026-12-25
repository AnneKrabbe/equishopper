/**
 * Poll DAO's public v132 TrackNTrace_v2 API for parcels booked directly.
 * No webhook subscription or extra Vercel cron is necessary: this runs inside
 * Equishopper's existing hourly /api/cron/auto-payout.
 *
 * SAFETY: payout is never scheduled until DAO_COLLECTED_EVENT_CODES contains
 * codes confirmed by dao to mean handed over to the end recipient (NOT just
 * arrived at a daoSHOP). Detection time, not the potentially time-zone-naive
 * event timestamp, starts the conservative 48-hour clock.
 */
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  daoBarcodeFromShipmentId,
  getDaoTrackingEvents,
  isDaoDirectConfigured,
} from "@/lib/shipping/dao-direct";

type DirectDaoOrder = {
  id: string;
  shipping_shipment_id: string;
  fulfillment_status: string | null;
};

const allowedCodes = () => new Set(
  (process.env.DAO_COLLECTED_EVENT_CODES ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => /^\d{1,5}$/.test(part)),
);

export async function syncDirectDaoDeliveries() {
  const codes = allowedCodes();
  if (!isDaoDirectConfigured() || codes.size === 0) {
    // No risky guesses about dao's collection/hand-over codes.
    return { checked: 0, delivered: 0, skipped: true };
  }

  const { data, error } = await supabaseAdmin
    .from("orders")
    .select("id, shipping_shipment_id, fulfillment_status")
    .eq("shipping_carrier", "dao")
    .eq("shipping_method", "shipping")
    .eq("payment_status", "paid")
    .is("shipping_delivered_at", null)
    .like("shipping_shipment_id", "dao:%")
    .order("paid_at", { ascending: false })
    .limit(25);
  if (error) throw error;

  const orders = (data ?? []) as DirectDaoOrder[];
  let delivered = 0;
  let failed = 0;

  // Small bounded batches to protect Vercel's execution time and dao's API.
  for (let offset = 0; offset < orders.length; offset += 5) {
    const batch = orders.slice(offset, offset + 5);
    await Promise.all(batch.map(async (order) => {
      if (order.fulfillment_status === "cancelled" ||
          order.fulfillment_status === "disputed") return;

      try {
        const barcode = daoBarcodeFromShipmentId(order.shipping_shipment_id);
        const events = await getDaoTrackingEvents(barcode);
        const collected = events.some((event) =>
          codes.has(String(event.haendelse ?? "").trim())
        );
        if (!collected) return;

        // Start 48h when we first reliably observe collection.
        const observedAt = new Date();
        const releaseAt = new Date(observedAt.getTime() + 48 * 60 * 60 * 1000);

        const { data: updated, error: updateError } = await supabaseAdmin
          .from("orders")
          .update({
            shipping_delivered_at: observedAt.toISOString(),
            payout_due_at: releaseAt.toISOString(),
          })
          .eq("id", order.id)
          .eq("shipping_carrier", "dao")
          .eq("payment_status", "paid")
          .is("shipping_delivered_at", null)
          .select("id")
          .maybeSingle();

        if (updateError) throw updateError;
        if (updated?.id) delivered += 1;
      } catch (error) {
        failed += 1;
        console.error("[dao-direct] Track & Trace-opslag fejlede for ordre", order.id,
          error instanceof Error ? error.message : "Ukendt fejl");
      }
    }));
  }

  return { checked: orders.length, delivered, failed, skipped: false };
}
