import { createClient } from "@supabase/supabase-js";
import { getAppUrl } from "@/lib/constants";
import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";
import { emptyTrialSurveyState, encodeSurveyState, openingSurveyMessages } from "@/lib/trialLineSurvey";
import type { Database } from "@/types/database";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST() {
  const channel = getTrialLineChannelConfigs().find((item) => item.key === "trial_ueno");
  const token = channel?.token ?? "";
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!token || !url || !key || !channel) {
    return Response.json({ ok: false, error: "missing_env" }, { status: 500 });
  }
  const supabase = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const userIds: string[] = [];
  for (let from = 0; from < 2000; from += 200) {
    const { data, error } = await supabase.from("line_sessions").select("user_id").range(from, from + 199);
    if (error) return Response.json({ ok: false, error: "sessions_unavailable" }, { status: 500 });
    const page = data ?? [];
    userIds.push(...page.map((row) => row.user_id));
    if (page.length < 200) break;
  }
  const matches: string[] = [];
  for (const userId of userIds) {
    const profile = await fetch(`https://api.line.me/v2/bot/profile/${encodeURIComponent(userId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!profile.ok) continue;
    const body = (await profile.json()) as { displayName?: string };
    if (String(body.displayName ?? "") === "和") matches.push(userId);
  }
  if (matches.length !== 1) return Response.json({ ok: false, matched: matches.length }, { status: 404 });
  const userId = matches[0]!;
  const state = emptyTrialSurveyState();
  const saved = await supabase.from("line_sessions").upsert(
    {
      user_id: userId,
      status: "idle",
      temp_member_id: null,
      temp_member_code: `TRIAL:${encodeSurveyState(state)}`,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (saved.error) return Response.json({ ok: false, error: "session_unavailable" }, { status: 500 });
  const card = openingSurveyMessages({
    userId,
    origin: getAppUrl(),
    secret: channel.secret ?? "",
    storeName: channel.storeName,
    channelKey: channel.key,
  })[1];
  const pushed = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      to: userId,
      messages: [{ type: "text", text: "質問の順番を変えました。最初の悩みから、最後の性別まで答えてください。" }, card],
    }),
  });
  if (!pushed.ok) return Response.json({ ok: false, error: "push_failed", status: pushed.status }, { status: 502 });
  return Response.json({ ok: true, sent: 1 });
}
