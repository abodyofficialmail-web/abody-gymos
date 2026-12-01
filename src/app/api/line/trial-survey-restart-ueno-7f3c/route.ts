import { createClient } from "@supabase/supabase-js";
import { getAppUrl } from "@/lib/constants";
import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";
import { emptyTrialSurveyState, encodeSurveyState, openingSurveyMessages } from "@/lib/trialLineSurvey";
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
  const userIds = await trialUserIds(supabase);
  if (userIds.length === 0) return Response.json({ ok: false, error: "no_trial_user" }, { status: 404 });

  const profiles: Array<{ userId: string; name: string }> = [];
  for (const userId of userIds) {
    const name = await profileName(token, userId);
    profiles.push({ userId, name });
  }
  const target = profiles.find((profile) => profile.name === "和") ?? (profiles.length === 1 ? profiles[0] : null);
  if (!target) {
    return Response.json({ ok: false, error: "name_not_unique", names: profiles.map((profile) => profile.name) }, { status: 409 });
  }

  const state = emptyTrialSurveyState();
  const { error } = await supabase.from("line_sessions").upsert(
    {
      user_id: target.userId,
      status: "idle",
      temp_member_id: null,
      temp_member_code: `TRIAL:${encodeSurveyState(state)}`,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (error) return Response.json({ ok: false, error: "save_failed" }, { status: 500 });

  const pushed = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      to: target.userId,
      messages: openingSurveyMessages({ userId: target.userId, origin: getAppUrl(), secret }),
    }),
  });
  if (!pushed.ok) {
    const body = await pushed.text();
    return Response.json({ ok: false, error: "push_failed", status: pushed.status, body: body.slice(0, 180) }, { status: 502 });
  }
  return Response.json({ ok: true, name: target.name });
}

async function trialUserIds(supabase: ReturnType<typeof createClient<Database>>) {
  const ids: string[] = [];
  const sessions = await supabase
    .from("line_sessions")
    .select("user_id, updated_at")
    .like("temp_member_code", "TRIAL:%")
    .order("updated_at", { ascending: false })
    .limit(8);
  for (const row of sessions.data ?? []) ids.push(row.user_id);
  if (ids.length > 0) return ids;
  const follows = await supabase
    .from("line_follow_events")
    .select("line_user_id, followed_at")
    .eq("line_channel_key", "trial_ueno")
    .order("followed_at", { ascending: false })
    .limit(8);
  for (const row of follows.data ?? []) {
    if (!ids.includes(row.line_user_id)) ids.push(row.line_user_id);
  }
  return ids;
}

async function profileName(token: string, userId: string) {
  const res = await fetch(`https://api.line.me/v2/bot/profile/${userId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return "";
  const body = (await res.json()) as { displayName?: string };
  return body.displayName ?? "";
}
