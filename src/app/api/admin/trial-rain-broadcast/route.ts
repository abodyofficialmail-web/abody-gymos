import { z } from "zod";
import { getAppUrl } from "@/lib/constants";
import { lineChannelKeyForStoreName } from "@/lib/lineChannel";
import {
  getTrialLineChannelConfigs,
  trialIgSlugForChannel,
  trialLineChannelByKey,
  type TrialLineChannelKey,
} from "@/lib/lineTrialChannel";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { matchTrialOfferRecipient, type NamedLineUser } from "@/lib/trialOfferLine";
import {
  buildTrialRainBroadcastMessages,
  sumAudienceCounts,
  TRIAL_RAIN_NAMED_EXCLUSIONS,
  TRIAL_RAIN_PREVIEW_TEXT,
} from "@/lib/trialRainBroadcast";

export const runtime = "nodejs";
export const maxDuration = 60;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function mustAuth(req: Request): boolean {
  const gateSecret = process.env.TRAINER_GATE_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const testKey =
    req.headers.get("x-goal-hearing-test-key") ?? req.headers.get("x-reservation-reminder-test-key") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (gateSecret && (testKey === gateSecret || bearer === gateSecret)) return true;
  if (cronSecret && (testKey === cronSecret || bearer === cronSecret)) return true;
  return false;
}

const bodySchema = z.object({
  dry_run: z.boolean().optional().default(true),
  test_send: z.boolean().optional().default(false),
  channel: z.enum(["trial_ebisu", "trial_ueno", "trial_sakuragicho", "trial_shinjuku", "trial_fukuoka"]).optional(),
  display_name: z.string().trim().min(1).max(40).optional(),
});

type AudienceRow = {
  description: string;
  status: string;
  count: number | null;
};

async function listAudiences(token: string): Promise<{ ok: true; rows: AudienceRow[] } | { ok: false; error: string }> {
  const rows: AudienceRow[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const res = await fetch(`https://api.line.me/v2/bot/audienceGroup/list?page=${page}&size=40`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await res.json().catch(() => null)) as {
      audienceGroups?: Record<string, unknown>[];
      hasNextPage?: boolean;
      message?: string;
    } | null;
    if (!res.ok) return { ok: false, error: `${res.status} ${String(body?.message ?? "")}`.slice(0, 120) };
    for (const group of body?.audienceGroups ?? []) {
      rows.push({
        description: String(group.description ?? "").slice(0, 80),
        status: String(group.status ?? ""),
        count: typeof group.audienceCount === "number" ? group.audienceCount : null,
      });
    }
    if (body?.hasNextPage !== true) break;
  }
  return { ok: true, rows };
}

async function followerInsight(token: string): Promise<{ followers: number | null; blocks: number | null; targeted: number | null }> {
  const date = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const ymd = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  const res = await fetch(`https://api.line.me/v2/bot/insight/followers?date=${ymd}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = (await res.json().catch(() => null)) as {
    followers?: number;
    blocks?: number;
    targetedReaches?: number;
  } | null;
  if (!res.ok) return { followers: null, blocks: null, targeted: null };
  return {
    followers: typeof body?.followers === "number" ? body.followers : null,
    blocks: typeof body?.blocks === "number" ? body.blocks : null,
    targeted: typeof body?.targetedReaches === "number" ? body.targetedReaches : null,
  };
}

async function listFollowerIds(token: string): Promise<{ ids: string[]; error?: string }> {
  const ids: string[] = [];
  let start = "";
  for (let page = 0; page < 20; page += 1) {
    const url = new URL("https://api.line.me/v2/bot/followers/ids");
    url.searchParams.set("limit", "300");
    if (start) url.searchParams.set("start", start);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const body = await res.text();
    if (!res.ok) return { ids, error: `${res.status} ${body.slice(0, 160)}` };
    const parsed = JSON.parse(body) as { userIds?: string[]; next?: string };
    ids.push(...(parsed.userIds ?? []));
    if (!parsed.next) return { ids };
    start = parsed.next;
  }
  return { ids };
}

async function profilesFor(token: string, ids: string[]): Promise<NamedLineUser[]> {
  const people: NamedLineUser[] = [];
  let cursor = 0;
  async function worker() {
    while (cursor < ids.length) {
      const index = cursor;
      cursor += 1;
      const id = ids[index];
      const res = await fetch(`https://api.line.me/v2/bot/profile/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) continue;
      const body = (await res.json().catch(() => null)) as { displayName?: string } | null;
      const displayName = String(body?.displayName ?? "").trim();
      if (displayName) people.push({ id, displayName });
    }
  }
  const workers = Math.min(8, ids.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return people;
}

async function knownLineUserIds(channel: TrialLineChannelKey): Promise<string[]> {
  const supabase = createSupabaseServiceClient();
  const source = `created_from=trial_line_${channel.slice("trial_".length)}`;
  const [reservations, sessions] = await Promise.all([
    supabase.from("reservations").select("notes").ilike("notes", `%${source}%`).limit(200),
    supabase.from("line_sessions").select("user_id").limit(300),
  ]);
  const ids = new Set<string>();
  for (const row of reservations.data ?? []) {
    const line = String(row.notes ?? "").match(/(?:^|\|)line=([^|]+)/)?.[1] ?? "";
    if (line) ids.add(line);
  }
  for (const row of sessions.data ?? []) {
    if (row.user_id) ids.add(row.user_id);
  }
  return [...ids];
}

async function memberCountsByStore(): Promise<Record<string, number>> {
  const supabase = createSupabaseServiceClient();
  const counts: Record<string, number> = {};
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
      .from("members")
      .select("line_channel_key, line_user_id, is_active, membership_status")
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      if (!row.is_active || row.membership_status === "withdrawn" || !row.line_user_id) continue;
      const key = String(row.line_channel_key ?? "unset");
      counts[key] = (counts[key] ?? 0) + 1;
    }
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return counts;
}

async function storePreview(channelKey: TrialLineChannelKey, memberCounts: Record<string, number>) {
  const channel = trialLineChannelByKey(channelKey);
  const token = channel?.token?.trim() ?? "";
  const store = channel?.storeName ?? channelKey;
  if (!channel || !token) return { store, channel: channelKey, ok: false, error: "missing_token" };
  const [audiences, insight] = await Promise.all([listAudiences(token), followerInsight(token)]);
  if (!audiences.ok) return { store, channel: channelKey, ok: false, error: audiences.error };
  const memberKey = lineChannelKeyForStoreName(store);
  const named = TRIAL_RAIN_NAMED_EXCLUSIONS[channelKey];
  const audiencePeople = sumAudienceCounts(audiences.rows);
  return {
    store,
    channel: channelKey,
    ok: true,
    preview_text: TRIAL_RAIN_PREVIEW_TEXT,
    form_url: `${getAppUrl()}/trial-booking/ig/${trialIgSlugForChannel(channelKey)}`,
    followers: insight.followers,
    blocks: insight.blocks,
    targeted: insight.targeted,
    audiences: audiences.rows,
    audience_people: audiencePeople,
    named_exclusions: named,
    named_exclusion_count: named.length,
    member_roster_with_line: memberKey ? memberCounts[memberKey] ?? 0 : 0,
  };
}

export async function POST(req: Request) {
  try {
    if (!mustAuth(req)) return json({ error: "unauthorized" }, 401);
    const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "invalid_body", detail: parsed.error.flatten() }, 400);

    if (parsed.data.test_send) {
      if (parsed.data.dry_run) return json({ error: "test_send_requires_dry_run_false" }, 400);
      const channelKey = parsed.data.channel;
      const displayName = parsed.data.display_name;
      if (!channelKey || !displayName) return json({ error: "channel_and_display_name_required" }, 400);
      const channel = trialLineChannelByKey(channelKey);
      const token = channel?.token?.trim() ?? "";
      if (!channel || !token) return json({ error: "token_missing", channel: channelKey }, 500);
      const followers = await listFollowerIds(token);
      const ids = followers.ids.length > 0 ? followers.ids : await knownLineUserIds(channelKey);
      const people = await profilesFor(token, ids);
      const matched = matchTrialOfferRecipient(people, displayName);
      if (!matched.ok) {
        return json(
          {
            error: matched.reason,
            names: matched.names,
            checked: people.length,
            follower_list: followers.error ? "unavailable" : "ok",
          },
          404
        );
      }
      const messages = buildTrialRainBroadcastMessages({ channel: channelKey });
      if (messages.length !== 5) return json({ error: "invalid_messages" }, 500);
      const res = await fetch("https://api.line.me/v2/bot/message/push", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ to: matched.person.id, messages }),
      });
      const body = await res.text();
      if (!res.ok) return json({ error: "line_push_failed", status: res.status, detail: body.slice(0, 200) }, 502);
      return json({
        ok: true,
        test_send: true,
        channel: channelKey,
        display_name: matched.person.displayName,
        preview_text: TRIAL_RAIN_PREVIEW_TEXT,
        messages: messages.length,
      });
    }

    if (!parsed.data.dry_run) return json({ error: "mass_send_disabled" }, 400);

    const memberCounts = await memberCountsByStore();
    const channels = parsed.data.channel
      ? [parsed.data.channel]
      : getTrialLineChannelConfigs().map((channel) => channel.key);
    const stores = [];
    for (const channelKey of channels) {
      stores.push(await storePreview(channelKey, memberCounts));
    }
    return json({
      ok: stores.every((store) => store.ok === true),
      dry_run: true,
      preview_text: TRIAL_RAIN_PREVIEW_TEXT,
      stores,
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "preview_failed" }, 500);
  }
}
