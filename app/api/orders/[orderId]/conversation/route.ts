import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

type Context = { params: Promise<{ orderId: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Creates/opens the *same* listing conversation for buyer and seller.
 * Never trusts buyerId/sellerId sent by the browser.
 */
export async function POST(request: NextRequest, context: Context) {
  try {
    const { orderId } = await context.params;
    if (!UUID.test(orderId)) {
      return NextResponse.json({ error: "Ordre-id er ugyldigt." }, { status: 400 });
    }

    const authorization = request.headers.get("authorization") ?? "";
    const token = authorization.startsWith("Bearer ")
      ? authorization.slice(7).trim() : "";
    if (!token) {
      return NextResponse.json({ error: "Du skal være logget ind." }, { status: 401 });
    }

    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
    const user = authData.user;
    if (authError || !user) {
      return NextResponse.json({ error: "Din session er udløbet." }, { status: 401 });
    }

    const { data: order, error: orderError } = await supabaseAdmin
      .from("orders")
      .select("id, buyer_id, seller_id, payment_status")
      .eq("id", orderId)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!order) {
      return NextResponse.json({ error: "Ordren blev ikke fundet." }, { status: 404 });
    }
    if (order.buyer_id !== user.id && order.seller_id !== user.id) {
      return NextResponse.json({ error: "Du har ikke adgang til ordren." }, { status: 403 });
    }
    if (order.payment_status !== "paid") {
      return NextResponse.json(
        { error: "Samtalen kan åbnes, når varen er købt." },
        { status: 409 }
      );
    }
    if (order.buyer_id === order.seller_id) {
      return NextResponse.json({ error: "Ugyldige deltagere i ordren." }, { status: 409 });
    }

    const { data: item, error: itemError } = await supabaseAdmin
      .from("order_items")
      .select("listing_id")
      .eq("order_id", orderId)
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (itemError) throw itemError;
    if (!item?.listing_id || !UUID.test(item.listing_id)) {
      return NextResponse.json({ error: "Varen blev ikke fundet." }, { status: 404 });
    }

    const findConversation = () => supabaseAdmin.from("conversations")
      .select("id")
      .eq("listing_id", item.listing_id)
      .eq("buyer_id", order.buyer_id)
      .eq("seller_id", order.seller_id)
      .maybeSingle();

    const { data: existing, error: findError } = await findConversation();
    if (findError) throw findError;
    if (existing?.id) return NextResponse.json({ conversationId: existing.id });

    const { data: created, error: createError } = await supabaseAdmin
      .from("conversations")
      .insert({
        listing_id: item.listing_id,
        buyer_id: order.buyer_id,
        seller_id: order.seller_id,
      })
      .select("id")
      .single();

    if (createError) {
      // Simultaneous buyer/seller clicks can race; look for the winner.
      if (createError.code === "23505") {
        const { data: winner } = await findConversation();
        if (winner?.id) return NextResponse.json({ conversationId: winner.id });
      }
      throw createError;
    }
    return NextResponse.json({ conversationId: created.id });
  } catch (error) {
    console.error("Kunne ikke åbne ordresamtale:", error);
    return NextResponse.json(
      { error: "Samtalen kunne ikke åbnes. Prøv igen." },
      { status: 500 }
    );
  }
}
