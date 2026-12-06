import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";
import { decodeSurveyState, unansweredQuestionCard } from "@/lib/trialLineSurvey";

const MARK = "system:trial-unanswered-card-20261206-events";
const ORIGIN = "https://abody-gymos.vercel.app";

function hasAnswered(raw: string): boolean {
  if (!raw.startsWith("TRIAL:")) return false;
  const state = decodeSurveyState(raw.slice("TRIAL:".length));
  if (!state) return false;
  if (state.step !== "gender") return true;
  return Boolean(state.gender);
}

async function currentFollowers(supabase: SupabaseClient<Database>, channelKey: string): Promise<string[]> {
  const latest = new Map<string, { at: string; type: string }>();
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from("line_follow_events")
      .select("line_user_id,event_type,followed_at")
      .eq("line_channel_key", channelKey)
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    for (const row of rows) {
      const id = String(row.line_user_id);
      const at = String(row.followed_at);
      const prev = latest.get(id);
      if (!prev || at >= prev.at) latest.set(id, { at, type: String(row.event_type) });
    }
    if (rows.length < 1000) break;
    from += 1000;
  }
  return [...latest.entries()].filter(([, row]) => row.type === "follow").map(([id]) => id);
}

async function answeredUserIds(supabase: SupabaseClient<Database>): Promise<Set<string>> {
  const answered = new Set<string>();
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from("line_sessions")
      .select("user_id,temp_member_code")
      .like("temp_member_code", "TRIAL:%")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    for (const row of rows) {
      if (hasAnswered(String(row.temp_member_code ?? ""))) answered.add(String(row.user_id));
    }
    if (rows.length < 1000) break;
    from += 1000;
  }
  return answered;
}

async function multicast(token: string, to: string[], message: unknown) {
  const res = await fetch("https://api.line.me/v2/bot/message/multicast", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, messages: [message] }),
  });
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 160);
    throw new Error(`multicast ${res.status} ${detail}`);
  }
}

export async function pushUnansweredTrialCards(supabase: SupabaseClient<Database>) {
  const { data: existing } = await supabase.from("line_sessions").select("temp_member_code").eq("user_id", MARK).maybeSingle();
  if (existing) return { already: true, detail: existing.temp_member_code };

  const { error: claimError } = await supabase.from("line_sessions").insert({
    user_id: MARK,
    status: "idle",
    temp_member_code: "started",
    updated_at: new Date().toISOString(),
  });
  if (claimError) return { already: true, detail: claimError.message };

  try {
    return await sendCards(supabase);
  } catch (error) {
    const message = error instanceof Error ? error.message : "failed";
    await supabase
      .from("line_sessions")
      .update({ temp_member_code: `error ${message}`.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("user_id", MARK);
    throw error;
  }
}

async function sendCards(supabase: SupabaseClient<Database>) {
  const answered = await answeredUserIds(supabase);
  const results: Array<{ store: string; followers: number; unanswered: number; sent: number; error?: string }> = [];
  for (const channel of getTrialLineChannelConfigs()) {
    if (!channel.token) {
      results.push({ store: channel.storeName, followers: 0, unanswered: 0, sent: 0, error: "token-missing" });
      continue;
    }
    const card = unansweredQuestionCard({
      userId: "existing",
      origin: ORIGIN,
      secret: channel.secret ?? "",
      storeName: channel.storeName,
      channelKey: channel.key,
    });
    try {
      const followers = await currentFollowers(supabase, channel.key);
      const targets = followers.filter((id) => !answered.has(id));
      let sent = 0;
      for (let i = 0; i < targets.length; i += 500) {
        const batch = targets.slice(i, i + 500);
        if (batch.length === 0) continue;
        await multicast(channel.token, batch, card);
        sent += batch.length;
      }
      results.push({ store: channel.storeName, followers: followers.length, unanswered: targets.length, sent });
    } catch (error) {
      results.push({
        store: channel.storeName,
        followers: 0,
        unanswered: 0,
        sent: 0,
        error: error instanceof Error ? error.message : "failed",
      });
    }
  }
  const summary = results
    .map((row) => `${row.store}:${row.sent}/${row.unanswered}${row.error ? `:${row.error}` : ""}`)
    .join(" ");
  console.log("trial unanswered card", summary);
  await supabase
    .from("line_sessions")
    .update({ temp_member_code: `sent ${summary}`.slice(0, 500), updated_at: new Date().toISOString() })
    .eq("user_id", MARK);
  return { already: false, results };
}
