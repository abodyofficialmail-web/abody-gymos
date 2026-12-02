import { decodeSurveyState, sendsBookingForm, verifySurveyLink } from "@/lib/trialLineSurvey";
import { BookingForm } from "./bookingForm";

export const dynamic = "force-dynamic";

export default function TrialBookingPage({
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
      <main className="min-h-screen bg-abody-ink px-6 py-16 text-sm text-abody-gold-soft">
        このリンクは無効です。LINEの予約ボタンから開き直してください。
      </main>
    );
  }
  return <BookingForm userId={userId} encoded={encoded} sig={sig} />;
}
