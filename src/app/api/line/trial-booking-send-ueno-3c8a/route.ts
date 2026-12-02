import { createClient } from "@supabase/supabase-js";
import { getAppUrl } from "@/lib/constants";
import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";
import {
  decodeSurveyState,
  emptyTrialSurveyState,
  sendsBookingForm,
  trialBookingUrl,
  type TrialSurveyState,
} from "@/lib/trialLineSurvey";
import type { Database } from "@/types/database";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST() {
  const token = getTrialLineChannelConfigs().find((channel) => channel.key === "trial_ueno")?.token;
  const secret = process.env.LINE_TRIAL_CHANNEL_SECRET_UENO ?? "";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!token || !secret || !url || !key) {
    return Response.json({ ok: false, error: "missing_env" }, { status: 500 });
  }

  const supabase = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const sessions = await supabase
    .from("line_sessions")
    .select("user_id, temp_member_code")
    .like("temp_member_code", "TRIAL:%")
    .order("updated_at", { ascending: false })
    .limit(8);
  const profiles: Array<{ userId: string; name: string; state: TrialSurveyState }> = [];
  for (const row of sessions.data ?? []) {
    const res = await fetch(`https://api.line.me/v2/bot/profile/${row.user_id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = res.ok ? ((await res.json()) as { displayName?: string }) : null;
    const saved = decodeSurveyState(String(row.temp_member_code ?? "").slice("TRIAL:".length)) ?? emptyTrialSurveyState();
    profiles.push({ userId: row.user_id, name: body?.displayName ?? "", state: saved });
  }
  const target = profiles.find((profile) => profile.name === "和") ?? (profiles.length === 1 ? profiles[0] : null);
  if (!target) {
    return Response.json(
      { ok: false, error: profiles.length ? "name_not_unique" : "no_trial_user", names: profiles.map((profile) => profile.name) },
      { status: profiles.length ? 409 : 404 }
    );
  }

  const state: TrialSurveyState = sendsBookingForm(target.state.when)
    ? { ...target.state, step: "done" }
    : { ...target.state, step: "done", when: "now" };
  const link = trialBookingUrl(state, { userId: target.userId, origin: getAppUrl(), secret });
  if (!link) return Response.json({ ok: false, error: "no_link" }, { status: 500 });

  const pushed = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      to: target.userId,
      messages: [
        { type: "text", text: "上野店の体験予約は、こちらからできます。" },
        {
          type: "flex",
          altText: "上野店の体験予約",
          contents: {
            type: "bubble",
            body: {
              type: "box",
              layout: "vertical",
              contents: [
                { type: "text", text: "上野店の体験予約", weight: "bold", size: "md", wrap: true },
                { type: "text", text: "第1候補から第3候補まで送れます。", size: "xs", color: "#6B7280", wrap: true, margin: "md" },
                { type: "button", style: "primary", margin: "lg", action: { type: "uri", label: "予約する", uri: link } },
              ],
            },
          },
        },
      ],
    }),
  });
  if (!pushed.ok) {
    const body = await pushed.text();
    return Response.json({ ok: false, error: "push_failed", status: pushed.status, body: body.slice(0, 180) }, { status: 502 });
  }
  return Response.json({ ok: true, name: target.name });
}
