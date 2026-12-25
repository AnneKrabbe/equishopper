"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Props = {
  orderId: string;
  otherParty: "buyer" | "seller";
};

export default function OrderMessageButton({ orderId, otherParty }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleClick() {
    if (loading) return;
    setLoading(true);
    setErrorMessage("");

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session?.access_token) {
        const redirect = otherParty === "seller" ? "/mine-ordrer" : "/salg";
        router.push("/login?redirect=" + encodeURIComponent(redirect));
        return;
      }

      const response = await fetch(
        `/api/orders/${encodeURIComponent(orderId)}/conversation`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        },
      );

      const payload = (await response.json()) as {
        conversationId?: string;
        error?: string;
      };

      if (!response.ok || !payload.conversationId) {
        throw new Error(payload.error ?? "Samtalen kunne ikke åbnes.");
      }

      router.push(`/beskeder/${payload.conversationId}`);
    } catch (error) {
      console.error("Kunne ikke åbne ordresamtale:", error);
      setErrorMessage(
        error instanceof Error ? error.message : "Samtalen kunne ikke åbnes.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={() => void handleClick()}
        disabled={loading}
        className="inline-flex items-center justify-center gap-2 rounded-full bg-[#063f32] px-6 py-3 font-semibold text-white transition hover:bg-[#0b5a47] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#063f32] disabled:cursor-not-allowed disabled:opacity-50"
      >
        <MessageCircle className="h-4 w-4" />
        {loading
          ? "Åbner beskeder..."
          : otherParty === "seller"
            ? "Skriv til sælger"
            : "Skriv til køber"}
      </button>

      {errorMessage && (
        <p role="alert" className="text-sm text-red-700">{errorMessage}</p>
      )}
    </div>
  );
}
