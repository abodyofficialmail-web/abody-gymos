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
  TRIAL_RAIN_MEMBER_EXCLUSIONS,
  TRIAL_RAIN_NAMED_AUDIENCE,
  TRIAL_RAIN_NAMED_EXCLUSIONS,
  TRIAL_RAIN_PREVIEW_TEXT,
  TRIAL_RAIN_RETRY_KEY,
  trialRainClaimId,
  trialRainNarrowcastBody,
} from "@/lib/trialRainBroadcast";

export const runtime = "nodejs";
export const maxDuration = 300;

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
  send: z.boolean().optional().default(false),
  channel: z.enum(["trial_ebisu", "trial_ueno", "trial_sakuragicho", "trial_shinjuku", "trial_fukuoka"]).optional(),
  display_name: z.string().trim().min(1).max(40).optional(),
});

type AudienceRow = {
  id: number;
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
      const id = Number(group.audienceGroupId);
      if (!Number.isInteger(id) || id <= 0) continue;
      rows.push({
        id,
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
  const ids = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("reservations")
      .select("notes")
      .ilike("notes", `%${source}%`)
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const line = String(row.notes ?? "").match(/(?:^|\|)line=([^|]+)/)?.[1] ?? "";
      if (line) ids.add(line);
    }
    if (!data || data.length < 1000) break;
  }
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("line_sessions").select("user_id").range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      if (row.user_id) ids.add(row.user_id);
    }
    if (!data || data.length < 1000) break;
  }
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("members").select("line_user_id").range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const id = String(row.line_user_id ?? "").trim();
      if (id) ids.add(id);
    }
    if (!data || data.length < 1000) break;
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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function audienceStatus(token: string, audienceGroupId: number): Promise<{ status: string; count: number | null }> {
  const res = await fetch(`https://api.line.me/v2/bot/audienceGroup/${audienceGroupId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = (await res.json().catch(() => null)) as {
    audienceGroup?: { status?: string; audienceCount?: number };
    status?: string;
    audienceCount?: number;
  } | null;
  const group = body?.audienceGroup ?? body;
  return {
    status: String(group?.status ?? ""),
    count: typeof group?.audienceCount === "number" ? group.audienceCount : null,
  };
}

async function waitUntilReady(token: string, audienceGroupId: number): Promise<{ ok: true; count: number | null } | { ok: false; error: string }> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const current = await audienceStatus(token, audienceGroupId);
    if (current.status === "READY") return { ok: true, count: current.count };
    if (current.status === "FAILED" || current.status === "EXPIRED") {
      return { ok: false, error: `named_audience_${current.status.toLowerCase()}` };
    }
    await sleep(1000);
  }
  return { ok: false, error: "named_audience_not_ready" };
}

async function memberLineIds(channel: TrialLineChannelKey): Promise<string[]> {
  const codes = TRIAL_RAIN_MEMBER_EXCLUSIONS[channel];
  if (codes.length === 0) return [];
  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase.from("members").select("member_code, line_user_id").in("member_code", codes);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => String(row.line_user_id ?? "").trim()).filter(Boolean);
}

async function ensureNamedAudience(
  token: string,
  existing: AudienceRow[],
  userIds: string[]
): Promise<{ ok: true; id: number; count: number | null } | { ok: false; error: string }> {
  const found = existing.find((row) => row.description === TRIAL_RAIN_NAMED_AUDIENCE);
  if (found) {
    const ready = await waitUntilReady(token, found.id);
    if (!ready.ok) return ready;
    if (ready.count !== userIds.length) return { ok: false, error: "named_audience_count_mismatch" };
    return { ok: true, id: found.id, count: ready.count };
  }
  const res = await fetch("https://api.line.me/v2/bot/audienceGroup/upload", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      description: TRIAL_RAIN_NAMED_AUDIENCE,
      isIfaAudience: false,
      audiences: userIds.map((id) => ({ id })),
    }),
  });
  const body = (await res.json().catch(() => null)) as { audienceGroupId?: number; message?: string } | null;
  const id = Number(body?.audienceGroupId);
  if (!res.ok || !Number.isInteger(id) || id <= 0) {
    return { ok: false, error: `named_audience_create_failed:${res.status}` };
  }
  const ready = await waitUntilReady(token, id);
  if (!ready.ok) return ready;
  if (ready.count !== userIds.length) return { ok: false, error: "named_audience_count_mismatch" };
  return { ok: true, id, count: ready.count };
}

async function claimSend(channel: TrialLineChannelKey): Promise<"claimed" | "already" | "unavailable"> {
  const supabase = createSupabaseServiceClient();
  const { error } = await supabase.from("line_sessions").insert({
    user_id: trialRainClaimId(channel),
    status: "idle",
    temp_member_id: null,
    temp_member_code: "BROADCAST:20261220",
  });
  if (!error) return "claimed";
  const message = String(error.message ?? "");
  if (error.code === "23505" || /duplicate|unique/i.test(message)) return "already";
  return "unavailable";
}

async function releaseSend(channel: TrialLineChannelKey) {
  const supabase = createSupabaseServiceClient();
  await supabase.from("line_sessions").delete().eq("user_id", trialRainClaimId(channel));
}

async function sendStore(channelKey: TrialLineChannelKey) {
  const channel = trialLineChannelByKey(channelKey);
  const token = channel?.token?.trim() ?? "";
  const store = channel?.storeName ?? channelKey;
  if (!channel || !token) return { store, channel: channelKey, ok: false, error: "missing_token" };

  const audiences = await listAudiences(token);
  if (!audiences.ok) return { store, channel: channelKey, ok: false, error: audiences.error };
  const tagAudiences = audiences.rows.filter((row) => row.description !== TRIAL_RAIN_NAMED_AUDIENCE);
  const pending = tagAudiences.filter((row) => row.status !== "READY");
  if (pending.length) {
    return {
      store,
      channel: channelKey,
      ok: false,
      error: "audience_not_ready",
      audiences: tagAudiences.map(({ description, status, count }) => ({ description, status, count })),
    };
  }

  const namedNames = TRIAL_RAIN_NAMED_EXCLUSIONS[channelKey];
  const memberIds = await memberLineIds(channelKey);
  const namedIds = new Set(memberIds);
  const namedFound: string[] = [];
  if (namedNames.length > 0 || memberIds.length > 0) {
    const followers = await listFollowerIds(token);
    const candidateIds = followers.ids.length > 0 ? followers.ids : await knownLineUserIds(channelKey);
    if (candidateIds.length === 0) {
      return {
        store,
        channel: channelKey,
        ok: false,
        error: "follower_list_unavailable",
        detail: followers.error ?? "no_known_ids",
      };
    }
    const people = await profilesFor(token, candidateIds);
    const followedIds = new Set(people.map((person) => person.id));
    for (const name of namedNames) {
      const matched = matchTrialOfferRecipient(people, name);
      if (!matched.ok) {
        return { store, channel: channelKey, ok: false, error: `named_${matched.reason}`, name };
      }
      namedIds.add(matched.person.id);
      namedFound.push(matched.person.displayName);
    }
    for (const id of memberIds) {
      if (!followedIds.has(id)) {
        return { store, channel: channelKey, ok: false, error: "member_exclusion_not_followed" };
      }
      namedIds.add(id);
    }
  }

  const exclusionIds = tagAudiences.map((row) => row.id);
  let namedAudience: { id: number; count: number | null } | null = null;
  if (namedIds.size > 0) {
    const created = await ensureNamedAudience(token, audiences.rows, [...namedIds]);
    if (!created.ok) return { store, channel: channelKey, ok: false, error: created.error };
    namedAudience = { id: created.id, count: created.count };
    exclusionIds.push(created.id);
  }
  if (exclusionIds.length === 0) return { store, channel: channelKey, ok: false, error: "missing_exclusion" };

  const messages = buildTrialRainBroadcastMessages({
    channel: channelKey,
    origin: "https://abody-gymos.vercel.app",
  });
  if (messages.length !== 5 || !String(messages[0]?.originalContentUrl ?? "").startsWith("https://abody-gymos.vercel.app/")) {
    return { store, channel: channelKey, ok: false, error: "invalid_messages" };
  }

  const taken = await claimSend(channelKey);
  if (taken === "already") {
    return {
      store,
      channel: channelKey,
      ok: true,
      skipped: "already_sent",
      excluded_audiences: tagAudiences.map(({ description, status, count }) => ({ description, status, count })),
      named_exclusions: namedFound,
    };
  }
  if (taken === "unavailable") return { store, channel: channelKey, ok: false, error: "claim_unavailable" };

  const res = await fetch("https://api.line.me/v2/bot/message/narrowcast", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-Line-Retry-Key": TRIAL_RAIN_RETRY_KEY[channelKey],
    },
    body: JSON.stringify(trialRainNarrowcastBody(messages, exclusionIds)),
  });
  if (res.status !== 202 && res.status !== 409) {
    await releaseSend(channelKey);
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return {
      store,
      channel: channelKey,
      ok: false,
      error: "narrowcast_failed",
      status: res.status,
      message: String(body?.message ?? "").slice(0, 120),
    };
  }
  const requestId = res.headers.get("x-line-request-id");
  return {
    store,
    channel: channelKey,
    ok: true,
    accepted: res.status === 202,
    alreadyAccepted: res.status === 409,
    request_id: requestId,
    preview_text: TRIAL_RAIN_PREVIEW_TEXT,
    excluded_audiences: tagAudiences.map(({ description, status, count }) => ({ description, status, count })),
    named_exclusions: namedFound,
    named_audience_count: namedAudience?.count ?? 0,
  };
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
    audiences: audiences.rows.map(({ description, status, count }) => ({ description, status, count })),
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

    if (parsed.data.send) {
      if (parsed.data.dry_run) return json({ error: "send_requires_dry_run_false" }, 400);
      const channels = parsed.data.channel
        ? [parsed.data.channel]
        : getTrialLineChannelConfigs().map((channel) => channel.key);
      const stores = [];
      for (const channelKey of channels) {
        stores.push(await sendStore(channelKey));
      }
      return json({
        ok: stores.every((store) => store.ok === true),
        send: true,
        preview_text: TRIAL_RAIN_PREVIEW_TEXT,
        stores,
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
