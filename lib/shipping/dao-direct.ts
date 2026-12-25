/**
 * Direct dao parcel API v132 (https://api.dao.as/docs/v1/).
 *
 * All requests are server-side. The C2C SHOP2SHOP endpoint returns an
 * e-label code which the private sender writes on the parcel.
 *
 * The prefix on shipmentId distinguishes direct dao barcodes from historic
 * Shipmondo shipment IDs, including after switching credentials.
 */
import type { ParcelShop, ShipmentRequest, ShipmentResponse } from "./types";

const DAO_API_BASE = "https://api.dao.as";
const DIRECT_ID_PREFIX = "dao:";

type DaoEnvelope<T> = {
  status?: string;
  fejlkode?: string | number | null;
  fejltekst?: string | null;
  resultat?: T;
};

type DaoShopRow = {
  shopId?: string | number;
  navn?: string;
  adresse?: string;
  postnr?: string | number;
  bynavn?: string;
  latitude?: string | number | null;
  longitude?: string | number | null;
  afstand?: string | number | null;
  aabningstider?: Record<string, string>;
};

type DaoBookingResult = {
  stregkode?: string;
  labellesskode?: string;
};

export type DaoTrackingEvent = {
  tidspunkt?: string;
  haendelse?: string | number;
  beskrivelse?: string;
  pakketype?: string;
  sted?: string;
  shopid?: string | number;
};

type DaoTrackingResult = {
  stregkode?: string;
  haendelser?: DaoTrackingEvent[];
};

export const isDaoDirectEnabled = () => process.env.DAO_DIRECT_ENABLED === "true";

export const isDaoDirectConfigured = () =>
  Boolean(process.env.DAO_CUSTOMER_ID?.trim() && process.env.DAO_API_PASSWORD?.trim());

export function isDaoDirectShipmentId(id: string | null | undefined) {
  return typeof id === "string" && id.startsWith(DIRECT_ID_PREFIX);
}

export function daoBarcodeFromShipmentId(id: string) {
  if (!isDaoDirectShipmentId(id)) throw new Error("Ikke et direkte DAO-forsendelses-id.");
  const barcode = id.slice(DIRECT_ID_PREFIX.length);
  if (!/^\d{10,30}$/.test(barcode)) throw new Error("Ugyldig DAO-stregkode.");
  return barcode;
}

function credentials() {
  const customerId = process.env.DAO_CUSTOMER_ID?.trim();
  const apiPassword = process.env.DAO_API_PASSWORD?.trim();
  if (!customerId || !apiPassword) {
    throw new Error("Direkte DAO kræver DAO_CUSTOMER_ID og DAO_API_PASSWORD.");
  }
  return { customerId, apiPassword };
}

async function daoRequest<T>(path: string, values: Record<string, string>): Promise<T> {
  const { customerId, apiPassword } = credentials();
  // dao's v132 API documents GET requests with kundeid/kode as query fields.
  // Never send this URL to the browser or include it in logs.
  const qs = new URLSearchParams({
    kundeid: customerId,
    kode: apiPassword,
    format: "JSON",
    ...values,
  });
  const result = await fetch(`${DAO_API_BASE}${path}?${qs}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!result.ok) throw new Error(`DAO API svarede med HTTP ${result.status}.`);
  const json = (await result.json()) as DaoEnvelope<T>;
  if (String(json.status ?? "").toUpperCase() !== "OK") {
    throw new Error(`DAO afviste forespørgslen: ${json.fejltekst || "Ukendt DAO-fejl"}.`);
  }
  if (json.resultat == null) throw new Error("DAO returnerede ikke et resultat.");
  return json.resultat;
}

function num(value: string | number | null | undefined): number | undefined {
  if (value == null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export async function getDaoParcelShops(address: string, zipCode: string): Promise<ParcelShop[]> {
  const res = await daoRequest<{ pakkeshops?: DaoShopRow[] }>(
    "/DAOPakkeshop/FindPakkeshop.php",
    { adresse: address, postnr: zipCode, antal: "5" },
  );
  return (res.pakkeshops ?? [])
    .map((shop) => ({
      id: String(shop.shopId ?? "").trim(),
      name: shop.navn?.trim() || "DAO pakkeshop",
      address: shop.adresse?.trim() || "",
      zipCode: String(shop.postnr ?? "").trim(),
      city: shop.bynavn?.trim() || "",
      country: "DK",
      latitude: num(shop.latitude),
      longitude: num(shop.longitude),
      // dao returns distance in km; existing checkout displays metres.
      distance: num(shop.afstand) == null ? undefined : Math.round(num(shop.afstand)! * 1000),
      openingHours: shop.aabningstider
        ? Object.entries(shop.aabningstider).map(([day, hours]) => `${day}: ${hours}`)
        : [],
    }))
    .filter((shop) => shop.id);
}

export async function createDirectDaoShipment(request: ShipmentRequest): Promise<ShipmentResponse> {
  if (request.provider !== "dao") throw new Error("Forkert fragtfirma til DAO.");
  const pointId = request.parcelShopId?.trim();
  if (!pointId || !/^\d+$/.test(pointId)) {
    throw new Error("Ordren mangler et gyldigt DAO-pakkeshop-id.");
  }
  const dims = request.dimensionsCm;
  if (!dims || [dims.length, dims.height, dims.width].some(
    (n) => !Number.isInteger(n) || n <= 0 || n > 80
  ) || dims.length + 2 * (dims.height + dims.width) > 240) {
    throw new Error("Angiv pakkens faktiske mål i hele cm. Maks. 80 cm længde og længde + omkreds 240 cm.");
  }
  if (!Number.isInteger(request.weight) || request.weight < 1 || request.weight > 15000) {
    throw new Error("Angiv pakkens faktiske vægt i gram.");
  }
  if (!request.sender.name?.trim() || !request.receiver.name?.trim()
      || !request.receiver.email?.trim() || !request.sender.email?.trim()) {
    throw new Error("Afsenderens og modtagerens kontaktoplysninger mangler.");
  }

  const result = await daoRequest<DaoBookingResult>(
    "/DAOPakkeshop/c2cindleveringsordre.php",
    {
      shopid: pointId,
      postnr: request.receiver.zipCode,
      adresse: request.receiver.address,
      navn: request.receiver.name,
      ...(request.receiver.phone ? { mobil: request.receiver.phone } : {}),
      email: request.receiver.email,
      afsender: request.sender.name,
      afsender_adresse: request.sender.address,
      afsender_postnr: request.sender.zipCode,
      ...(request.sender.phone ? { afs_mobil: request.sender.phone } : {}),
      afs_email: request.sender.email,
      vaegt: String(request.weight),
      l: String(dims.length),
      h: String(dims.height),
      b: String(dims.width),
      reference: request.orderId,
    },
  );

  const barcode = (result.stregkode || "").trim();
  const eLabelCode = (result.labellesskode || "").trim();
  if (!/^\d{10,30}$/.test(barcode)) {
    // The booking may have succeeded. Do not retry blindly.
    throw new Error("DAO kan have oprettet forsendelsen, men sendte ingen gyldig stregkode. Kontakt Equishopper før nyt forsøg.");
  }
  if (!/^\d[\d ]{7,15}\d$/.test(eLabelCode)) {
    // Keep barcode accessible in the error for manual investigation.
    throw new Error(`DAO har booket pakken (${barcode}), men returnerede ingen gyldig printerfri kode. Kontakt Equishopper – opret ikke en ny forsendelse.`);
  }
  return {
    provider: "dao",
    // The direct API barcode, not the e-label, is used for tracking.
    shipmentId: `${DIRECT_ID_PREFIX}${barcode}`,
    trackingNumber: eLabelCode,
    trackingUrl: `https://www.dao.as/find-pakke?stregkode=${encodeURIComponent(barcode)}`,
    labelUrl: "",
    status: "label_created",
  };
}

export async function getDaoTrackingEvents(barcode: string): Promise<DaoTrackingEvent[]> {
  if (!/^\d{10,30}$/.test(barcode)) throw new Error("DAO-stregkoden er ugyldig.");
  const result = await daoRequest<DaoTrackingResult>(
    "/TrackNTrace_v2.php",
    { stregkode: barcode, sprog: "DA" },
  );
  return Array.isArray(result.haendelser) ? result.haendelser : [];
}
