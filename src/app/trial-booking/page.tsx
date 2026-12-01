import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { decodeSurveyState, sendsBookingForm, verifySurveyLink } from "@/lib/trialLineSurvey";
import { BookingForm } from "./bookingForm";

export const dynamic = "force-dynamic";

export default async function TrialBookingPage({
  searchParams,
}: {
  searchParams: { u?: string; s?: string; sig?: string };
}) {
  const userId = String(searchParams.u ?? "");
  const encoded = String(searchParams.s ?? "");
  const sig = String(searchParams.sig ?? "");
  const secret = process.env.LINE_TRIAL_CHANNEL_SECRET_UENO ?? "";
  const state = decodeSurveyState(encoded);
  if (!verifySurveyLink(userId, encoded, sig, secret) || !state || !sendsBookingForm(state.when)) {
    return (
      <main className="mx-auto max-w-md px-5 py-10 text-sm text-stone-700">
        このリンクは無効です。LINEの予約ボタンから開き直してください。
      </main>
    );
  }

  let storeId = "";
  try {
    const supabase = createSupabaseServiceClient();
    const { data } = await supabase.from("stores").select("id").eq("name", "上野").maybeSingle();
    storeId = data?.id ? String(data.id) : "";
  } catch {
    storeId = "";
  }
  if (!storeId) {
    return (
      <main className="mx-auto max-w-md px-5 py-10 text-sm text-stone-700">
        上野店の空きを読み込めませんでした。しばらくしてから開き直してください。
      </main>
    );
  }

  return <BookingForm userId={userId} encoded={encoded} sig={sig} storeId={storeId} />;
}
