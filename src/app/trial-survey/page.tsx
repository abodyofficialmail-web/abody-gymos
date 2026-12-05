import { trialLineChannelByKey } from "@/lib/lineTrialChannel";
import { decodeSurveyState, multiOptions, verifySurveyLink } from "@/lib/trialLineSurvey";
import { MultiForm } from "./multiForm";

export const dynamic = "force-dynamic";

export default function TrialSurveyPage({
  searchParams,
}: {
  searchParams: { u?: string; s?: string; sig?: string; ch?: string };
}) {
  const userId = String(searchParams.u ?? "");
  const encoded = String(searchParams.s ?? "");
  const sig = String(searchParams.sig ?? "");
  const channel = trialLineChannelByKey(searchParams.ch);
  const secret = channel?.secret ?? "";
  if (!channel || !verifySurveyLink(userId, encoded, sig, secret)) {
    return (
      <main className="mx-auto max-w-md px-5 py-10 text-sm text-stone-700">
        このリンクは無効です。LINEのカードから開き直してください。
      </main>
    );
  }
  const state = decodeSurveyState(encoded);
  const options = state ? multiOptions(state) : [];
  if (!state || options.length === 0) {
    return (
      <main className="mx-auto max-w-md px-5 py-10 text-sm text-stone-700">
        この質問はすでに回答済みです。LINEのトークに戻ってください。
      </main>
    );
  }
  const title = state.step === "concern" ? "今の悩みを教えてください。" : "Abodyが気になったきっかけを教えてください。";
  return (
    <MultiForm
      userId={userId}
      encoded={encoded}
      sig={sig}
      channelKey={channel.key}
      title={title}
      options={options}
      allowOther={state.step === "concern"}
    />
  );
}
