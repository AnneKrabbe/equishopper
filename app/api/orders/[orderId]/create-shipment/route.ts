import { NextRequest, NextResponse } from "next/server";

import { ShipmondoApiError } from "@/lib/shipping/shipmondo";
import { isDaoDirectEnabled, isDaoDirectConfigured } from "@/lib/shipping/dao-direct";
import { createShipment } from "@/lib/shipping/shipping-service";
import type { ShipmentRequest, ShippingProvider } from "@/lib/shipping/types";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{
    orderId: string;
  }>;
};

type OrderRow = {
  id: string;
  buyer_id: string;
  seller_id: string;
  shipping_method: string | null;
  payment_status: string | null;
  fulfillment_status: string | null;

  shipping_name: string | null;
  shipping_address_line1: string | null;
  shipping_postal_code: string | null;
  shipping_city: string | null;
  shipping_phone: string | null;

  shipping_service_point_id: string | null;
  shipping_service_point_name: string | null;
  shipping_service_point_address: string | null;
  shipping_service_point_postal_code: string | null;
  shipping_service_point_city: string | null;

  shipping_carrier: string | null;
  tracking_number: string | null;

  shipping_product_code: string | null;
  shipping_package_group: string | null;
  shipping_max_weight_grams: number | null;

  shipping_shipment_id: string | null;
  shipping_label_url: string | null;
  shipping_tracking_url: string | null;
  shipping_label_created_at: string | null;
};

type ProfileRow = {
  id: string;
  full_name: string | null;
  username: string | null;
  phone: string | null;
  address: string | null;
  postal_code: string | null;
  city: string | null;
};

export async function POST(
  request: NextRequest,
  context: RouteContext,
) {
  try {
    const user = await getAuthenticatedUser(request);

    if (!user) {
      return NextResponse.json(
        { error: "Du skal være logget ind." },
        { status: 401 },
      );
    }

    const { orderId: rawOrderId } = await context.params;
    const orderId = rawOrderId?.trim();

    if (!orderId) {
      return NextResponse.json(
        { error: "Ordre-id mangler." },
        { status: 400 },
      );
    }

    const { data: orderData, error: orderError } =
      await supabaseAdmin
        .from("orders")
        .select(`
          id,
          buyer_id,
          seller_id,
          shipping_method,
          payment_status,
          fulfillment_status,
          shipping_name,
          shipping_address_line1,
          shipping_postal_code,
          shipping_city,
          shipping_phone,
          shipping_service_point_id,
          shipping_service_point_name,
          shipping_service_point_address,
          shipping_service_point_postal_code,
          shipping_service_point_city,
          shipping_carrier,
          tracking_number,
          shipping_product_code,
          shipping_package_group,
          shipping_max_weight_grams,
          shipping_shipment_id,
          shipping_label_url,
          shipping_tracking_url,
          shipping_label_created_at
        `)
        .eq("id", orderId)
        .maybeSingle();

    if (orderError) {
      console.error(
        "Kunne ikke hente ordre til Shipmondo:",
        orderError,
      );

      throw new Error("Ordren kunne ikke hentes.");
    }

    if (!orderData) {
      return NextResponse.json(
        { error: "Ordren blev ikke fundet." },
        { status: 404 },
      );
    }

    const order = orderData as OrderRow;

    if (order.seller_id !== user.id) {
      return NextResponse.json(
        { error: "Kun sælgeren kan oprette forsendelsen." },
        { status: 403 },
      );
    }

    if (order.shipping_method !== "shipping") {
      return NextResponse.json(
        { error: "Denne ordre er ikke oprettet med fragt." },
        { status: 409 },
      );
    }

    if (order.payment_status !== "paid") {
      return NextResponse.json(
        {
          error:
            "Forsendelsen kan først oprettes, når ordren er betalt.",
        },
        { status: 409 },
      );
    }

    if (
      order.fulfillment_status === "cancelled" ||
      order.fulfillment_status === "completed"
    ) {
      return NextResponse.json(
        {
          error:
            "Der kan ikke oprettes fragt på en afsluttet eller annulleret ordre.",
        },
        { status: 409 },
      );
    }

    /*
     * Idempotens:
     * Har ordren allerede et Shipmondo-id eller trackingnummer,
     * returnerer vi den eksisterende label i stedet for at booke igen.
     */
    if (
      order.shipping_shipment_id?.trim() ||
      order.tracking_number?.trim()
    ) {
      return NextResponse.json({
        success: true,
        alreadyCreated: true,
        carrier: order.shipping_carrier?.trim() || "dao",
        shipmentId: order.shipping_shipment_id,
        trackingNumber: order.tracking_number,
        trackingUrl: order.shipping_tracking_url,
        labelUrl: order.shipping_label_url,
      });
    }

    /*
     * Equishoppers interne priskoder er fx DAO_SHOP_1KG.
     * Shipmondos faktiske daoSHOP-produktkode er DAO_STS og
     * vælges i DaoProvider. Derfor validerer vi package_group,
     * ikke den interne product_code.
     */
    const carrier = order.shipping_carrier?.trim().toLowerCase();
    const groupByCarrier: Record<ShippingProvider, string> = {
      dao: "dao_shop",
      gls: "gls_shop",
      postnord: "postnord_shop",
    };
    if (!isShippingProvider(carrier) || order.shipping_package_group !== groupByCarrier[carrier]) {
      return NextResponse.json(
        { error: "Ordren har ikke et gyldigt fragtprodukt." },
        { status: 409 },
      );
    }

    // Bekræftelsen skal medsendes ved oprettelse af en NY forsendelse.
    // Eksisterende forsendelser returneres ovenfor uden at oprette en ny.
    const confirmationBody = await request.json().catch(() => null) as
      | {
          packageLimitsConfirmed?: unknown;
          packedWeightGrams?: unknown;
          dimensionsCm?: { length?: unknown; height?: unknown; width?: unknown };
        }
      | null;

    if (confirmationBody?.packageLimitsConfirmed !== true) {
      return NextResponse.json(
        { error: "Bekræft pakkens vægt og mål, før du opretter fragten." },
        { status: 400 },
      );
    }

    const directDao = carrier === "dao" && isDaoDirectEnabled();
    if (directDao && !isDaoDirectConfigured()) {
      return NextResponse.json(
        { error: "Direkte DAO er ikke klar: API-adgang mangler." },
        { status: 503 },
      );
    }

    const weightGrams = Number(order.shipping_max_weight_grams);

    if (!Number.isFinite(weightGrams) || weightGrams <= 0) {
      return NextResponse.json(
        { error: "Ordren mangler en gyldig pakkevægt." },
        { status: 409 },
      );
    }

    // dao's C2C API requires ACTUAL packed dimensions and weight, not
    // an invented box size or the maximum of the chosen price class.
    const realWeight = Number(confirmationBody?.packedWeightGrams);
    const dimensions = {
      length: Number(confirmationBody?.dimensionsCm?.length),
      height: Number(confirmationBody?.dimensionsCm?.height),
      width: Number(confirmationBody?.dimensionsCm?.width),
    };
    if (directDao && (
      !Number.isInteger(realWeight) || realWeight < 1 || realWeight > weightGrams ||
      [dimensions.length, dimensions.height, dimensions.width].some(
        (n) => !Number.isInteger(n) || n < 1 || n > 80
      ) || dimensions.length + 2 * (dimensions.height + dimensions.width) > 240
    )) {
      return NextResponse.json(
        { error: "Angiv pakkens faktiske vægt og mål, så den overholder vægtklassen og DAO's størrelsesgrænser." },
        { status: 400 },
      );
    }

    validateReceiver(order);

    if (!order.shipping_service_point_id?.trim()) {
      return NextResponse.json(
        {
          error:
            "Ordren mangler den pakkeshop, som køberen valgte ved checkout.",
        },
        { status: 409 },
      );
    }

    const { data: sellerProfileData, error: sellerProfileError } =
      await supabaseAdmin
        .from("profiles")
        .select(`
          id,
          full_name,
          username,
          phone,
          address,
          postal_code,
          city
        `)
        .eq("id", order.seller_id)
        .maybeSingle();

    if (sellerProfileError) {
      console.error(
        "Kunne ikke hente sælgerprofil til Shipmondo:",
        sellerProfileError,
      );

      throw new Error("Sælgerens profil kunne ikke hentes.");
    }

    if (!sellerProfileData) {
      return NextResponse.json(
        { error: "Sælgerprofilen blev ikke fundet." },
        { status: 409 },
      );
    }

    const sellerProfile = sellerProfileData as ProfileRow;
    validateSender(sellerProfile);

    const [sellerAuthResult, buyerAuthResult] = await Promise.all([
      supabaseAdmin.auth.admin.getUserById(order.seller_id),
      supabaseAdmin.auth.admin.getUserById(order.buyer_id),
    ]);

    if (sellerAuthResult.error) {
      throw new Error(
        `Sælgers e-mail kunne ikke hentes: ${sellerAuthResult.error.message}`,
      );
    }

    if (buyerAuthResult.error) {
      throw new Error(
        `Købers e-mail kunne ikke hentes: ${buyerAuthResult.error.message}`,
      );
    }

    const sellerEmail =
      sellerAuthResult.data.user?.email?.trim() ?? "";

    const buyerEmail =
      buyerAuthResult.data.user?.email?.trim() ?? "";

    if (!sellerEmail) {
      return NextResponse.json(
        { error: "Sælgeren mangler en e-mailadresse." },
        { status: 409 },
      );
    }

    if (!buyerEmail) {
      return NextResponse.json(
        { error: "Køberen mangler en e-mailadresse." },
        { status: 409 },
      );
    }

    const senderName =
      sellerProfile.full_name?.trim() ||
      sellerProfile.username?.trim() ||
      "Sælger";

    const shipmentRequest: ShipmentRequest = {
      provider: carrier,
      orderId: order.id,
      reference: `Equishopper ${order.id}`,
      weight: directDao ? realWeight : Math.round(weightGrams),
      ...(directDao ? { dimensionsCm: dimensions } : {}),
      parcelShopId: order.shipping_service_point_id.trim(),

      sender: {
        name: senderName,
        address: sellerProfile.address!.trim(),
        zipCode: sellerProfile.postal_code!.trim(),
        city: sellerProfile.city!.trim(),
        country: "DK",
        email: sellerEmail,
        phone: sellerProfile.phone?.trim() || "",
      },

      receiver: {
        name: order.shipping_name!.trim(),
        address: order.shipping_address_line1!.trim(),
        zipCode: order.shipping_postal_code!.trim(),
        city: order.shipping_city!.trim(),
        country: "DK",
        email: buyerEmail,
        phone: order.shipping_phone?.trim() || "",
      },
    };

    // Direct DAO and all non-DAO bookings claim an atomic booking lock.
    // Old Shipmondo DAO keeps its existing behavior until cutover.
    const shouldLockBooking = carrier !== "dao" || directDao;
    const bookingStartedAt = new Date().toISOString();
    if (shouldLockBooking) {
      const { data: claim, error: claimError } = await supabaseAdmin
        .from("orders")
        .update({ shipping_booking_started_at: bookingStartedAt })
        .eq("id", order.id)
        .eq("seller_id", user.id)
        .eq("payment_status", "paid")
        .is("shipping_booking_started_at", null)
        .is("shipping_shipment_id", null)
        .select("id")
        .maybeSingle();
      if (claimError) throw claimError;
      if (!claim) {
        return NextResponse.json(
          { error: "Fragtbookingen er allerede i gang eller kræver manuel kontrol hos fragtfirmaet." },
          { status: 409 },
        );
      }
    }

    let shipment: Awaited<ReturnType<typeof createShipment>>;
    try {
      shipment = await createShipment(shipmentRequest);
    } catch (error) {
      // PostNord afviser denne referencevalidering før booking af label.
      if (
        carrier === "postnord" &&
        error instanceof ShipmondoApiError &&
        error.status === 422 &&
        /referenceNo cannot be blank and cannot be longer than 35 characters/i.test(error.responseMessage)
      ) {
        const { data: released, error: releaseError } = await supabaseAdmin
          .from("orders")
          .update({ shipping_booking_started_at: null })
          .eq("id", order.id)
          .eq("seller_id", user.id)
          .eq("shipping_booking_started_at", bookingStartedAt)
          .is("shipping_shipment_id", null)
          .is("tracking_number", null)
          .is("shipping_label_created_at", null)
          .select("id")
          .maybeSingle();

        if (releaseError) {
          console.error("Kunne ikke frigive den afviste PostNord-booking:", releaseError);
        } else if (released) {
          return NextResponse.json(
            { error: "PostNord afviste ordrereferencen. Forsendelsen kan forsøges oprettet igen." },
            { status: 422 },
          );
        }
      }

      // Behold låsen, hvis Shipmondo kan have booket forsendelsen.
      throw error;
    }

    const orderUpdate = {
      shipping_carrier: carrier,
      ...(shouldLockBooking ? { shipping_booking_started_at: null } : {}),
      tracking_number:
        shipment.trackingNumber?.trim() || null,
      shipping_shipment_id:
        shipment.shipmentId?.trim() || null,
      shipping_label_url:
        shipment.labelUrl?.trim() || null,
      shipping_tracking_url:
        shipment.trackingUrl?.trim() || null,
      shipping_label_created_at:
        new Date().toISOString(),
    };

    const { error: updateError } =
      await supabaseAdmin
        .from("orders")
        .update(orderUpdate)
        .eq("id", order.id)
        .eq("seller_id", user.id);

    if (updateError) {
      console.error(
        "Forsendelsen blev oprettet, men ordren kunne ikke opdateres:",
        {
          orderId: order.id,
          shipmentId: shipment.shipmentId,
          updateError,
        },
      );

      return NextResponse.json(
        {
          error:
            "Forsendelsen blev oprettet hos fragtfirmaet, men kunne ikke gemmes på ordren. Opret ikke en ny forsendelse, før den eksisterende er kontrolleret.",
          shipmentId: shipment.shipmentId,
          trackingNumber: shipment.trackingNumber,
          trackingUrl: shipment.trackingUrl,
          labelUrl: shipment.labelUrl,
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      alreadyCreated: false,
      carrier: shipment.carrier,
      shipmentId: shipment.shipmentId,
      trackingNumber: shipment.trackingNumber,
      trackingUrl: shipment.trackingUrl,
      labelUrl: shipment.labelUrl,
    });
  } catch (error) {
    console.error(
      "Forsendelsen kunne ikke oprettes:",
      error,
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Forsendelsen kunne ikke oprettes.",
      },
      { status: 500 },
    );
  }
}

async function getAuthenticatedUser(
  request: NextRequest,
) {
  const authorization =
    request.headers.get("authorization") ?? "";

  const accessToken =
    authorization.startsWith("Bearer ")
      ? authorization.slice("Bearer ".length).trim()
      : "";

  if (!accessToken) {
    return null;
  }

  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(accessToken);

  if (error || !user) {
    return null;
  }

  return user;
}

function validateSender(profile: ProfileRow) {
  if (!profile.address?.trim()) {
    throw new Error("Din profil mangler en afsenderadresse.");
  }

  if (!profile.postal_code?.trim()) {
    throw new Error("Din profil mangler et postnummer.");
  }

  if (!profile.city?.trim()) {
    throw new Error("Din profil mangler en by.");
  }
}

function validateReceiver(order: OrderRow) {
  if (!order.shipping_name?.trim()) {
    throw new Error("Ordren mangler modtagernavn.");
  }

  if (!order.shipping_address_line1?.trim()) {
    throw new Error("Ordren mangler modtageradresse.");
  }

  if (!order.shipping_postal_code?.trim()) {
    throw new Error("Ordren mangler modtagerens postnummer.");
  }

  if (!order.shipping_city?.trim()) {
    throw new Error("Ordren mangler modtagerens by.");
  }
}
function isShippingProvider(value: string | undefined): value is ShippingProvider {
  return value === "dao" || value === "gls" || value === "postnord";
}
