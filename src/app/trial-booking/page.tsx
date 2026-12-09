import { trialLineChannelByKey } from "@/lib/lineTrialChannel";
import { decodeSurveyState, sendsBookingForm, verifySurveyLink } from "@/lib/trialLineSurvey";
import { BookingForm } from "./bookingForm";

export const dynamic = "force-dynamic";

export default function TrialBookingPage({
  searchParams,
}: {
  searchParams: { u?: string; s?: string; sig?: string; ch?: string; offer?: string };
}) {
  const userId = String(searchParams.u ?? "");
  const encoded = String(searchParams.s ?? "");
  const sig = String(searchParams.sig ?? "");
  const channel = trialLineChannelByKey(searchParams.ch);
  const secret = channel?.secret ?? "";
  const state = decodeSurveyState(encoded);
  if (!channel || !verifySurveyLink(userId, encoded, sig, secret) || !state || !sendsBookingForm(state.when)) {
    return (
      <main style={{ minHeight: "100vh", background: "#fff", color: "#2a211c", padding: "48px 20px", fontSize: 15, lineHeight: 1.7 }}>
        このリンクは無効です。LINEの予約ボタンから開き直してください。
      </main>
    );
  }
  return (
    <BookingForm
      userId={userId}
      encoded={encoded}
      sig={sig}
      channelKey={channel.key}
      storeName={channel.storeName}
      offer={searchParams.offer === "coupon" ? "coupon" : undefined}
    />
  );
}
