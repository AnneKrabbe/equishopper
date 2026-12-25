/**
 * Safe local DAO connectivity smoke test. Never books a real shipment.
 * Run: npm run dao:test (reads .env.local using Node's --env-file)
 */
const customerId = process.env.DAO_CUSTOMER_ID?.trim();
const password = process.env.DAO_API_PASSWORD?.trim();
if (!customerId || !password) {
  console.error("DAO_CUSTOMER_ID og DAO_API_PASSWORD mangler i .env.local");
  process.exitCode = 1;
} else {
  async function get(path, params = {}) {
    const query = new URLSearchParams({
      kundeid: customerId,
      kode: password,
      format: "JSON",
      ...params,
    });
    // The DAO API specifies these auth values as query parameters.
    // Never log the full URL or expose the values in browser code.
    const response = await fetch(`https://api.dao.as${path}?${query}`, {
      signal: AbortSignal.timeout(15000),
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`DAO API HTTP ${response.status}`);
    const data = await response.json();
    if (String(data.status || "").toUpperCase() !== "OK") {
      throw new Error(`DAO svarer: ${data.fejltekst || "Ukendt API-fejl"}`);
    }
    return data.resultat;
  }

  try {
    const shops = await get("/DAOPakkeshop/FindPakkeshop.php", {
      adresse: "Rådhuspladsen 1",
      postnr: "1550",
      antal: "5",
    });
    const first = shops?.pakkeshops?.[0];
    if (!first?.shopId) throw new Error("DAO returnerede ingen pakkeshops.");
    console.log("✓ DAO API login og pakkeshopvalg virker.");

    // DAO's documented test=1 does NOT generate a barcode or order lines.
    await get("/DAOPakkeshop/c2cindleveringsordre.php", {
      kundeid: customerId,
      shopid: String(first.shopId),
      postnr: "1550",
      adresse: "Rådhuspladsen 1",
      navn: "Equishopper Test",
      email: "api-test@example.com",
      afsender: "Equishopper Test",
      afsender_adresse: "Nørregade 1",
      afsender_postnr: "1165",
      afs_email: "api-test@example.com",
      vaegt: "1000",
      l: "20", h: "10", b: "15",
      reference: "Equishopper API test",
      test: "1",
    });
    console.log("✓ DAO C2C-booking accepterer en testforsendelse (test=1, ingen rigtig booking).");
    console.log("Næste trin: bekræftede trackingkoder og én aftalt rigtig testforsendelse.");
  } catch (error) {
    console.error("DAO API-test fejlede:", error instanceof Error ? error.message : "Ukendt fejl");
    process.exitCode = 1;
  }
}
