import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";
import { openingSurveyMessages } from "@/lib/trialLineSurvey";

export const runtime = "nodejs";

const TEST_USER_ID = "Ubc89ae0db58a3df94be4b7a37db19238";

export async function POST() {
  const token = getTrialLineChannelConfigs().find((channel) => channel.key === "trial_ueno")?.token;
  if (!token) return Response.json({ ok: false, error: "missing_token" }, { status: 500 });

  const profileRes = await fetch(`https://api.line.me/v2/bot/profile/${TEST_USER_ID}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!profileRes.ok) {
    const body = await profileRes.text();
    return Response.json({ ok: false, error: "profile_failed", status: profileRes.status, body: body.slice(0, 180) }, { status: 502 });
  }
  const profile = (await profileRes.json()) as { displayName?: string };

  const messages = openingSurveyMessages();

  const pushRes = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to: TEST_USER_ID, messages }),
  });
  const pushBody = await pushRes.text();
  return Response.json({
    ok: pushRes.ok,
    profile: profile.displayName ?? "",
    status: pushRes.status,
    body: pushBody.slice(0, 180),
  });
}
