import { NextResponse } from "next/server";
import { isDaoDirectEnabled, isDaoDirectConfigured } from "@/lib/shipping/dao-direct";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Exposes only whether direct booking is available, never API credentials.
export function GET() {
  return NextResponse.json(
    { enabled: isDaoDirectEnabled() && isDaoDirectConfigured() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
