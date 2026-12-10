import { DateTime } from "luxon";
import type { TrialLineChannelConfig } from "./lineTrialChannel";
import { trialBroadcastMessages, type LineOutbound, type SurveyLinkContext } from "./trialLineSurvey";

const TZ = "Asia/Tokyo";
const SLOT = "2026-12-10T20:15:00";
const WINDOW_MINUTES = 45;

const RETRY_KEY: Record<string, string> = {
  trial_ebisu: "4f0a2015-1210-4eb1-a001-000000000001",
  trial_ueno: "4f0a2015-1210-4eb1-a001-000000000002",
  trial_sakuragicho: "4f0a2015-1210-4eb1-a001-000000000003",
  trial_shinjuku: "4f0a2015-1210-4eb1-a001-000000000004",
  trial_fukuoka: "4f0a2015-1210-4eb1-a001-000000000005",
};

export type TrialAudienceSummary = {
  description: string;
  status: string;
  count: number | null;
};

export function trialBroadcastSlot(now: DateTime): "send" | "early" | "late" {
  const start = DateTime.fromISO(SLOT, { zone: TZ });
  if (now < start) return "early";
  if (now > start.plus({ minutes: WINDOW_MINUTES })) return "late";
  return "send";
}

export function trialBroadcastClaimId(channelKey: string): string {
  return `bc20261210-${channelKey}`;
}

export function trialNarrowcastBody(messages: LineOutbound[], audienceGroupIds: number[]): Record<string, unknown> {
  const ids = [...new Set(audienceGroupIds.filter((id) => Number.isInteger(id) && id > 0))];
  const body: Record<string, unknown> = { messages };
  if (ids.length === 1) body.exclusion = { type: "audience", audienceGroupId: ids[0] };
  if (ids.length > 1) {
    body.exclusion = { type: "operator", or: ids.map((audienceGroupId) => ({ type: "audience", audienceGroupId })) };
  }
  return body;
}

type ListedAudience = TrialAudienceSummary & { id: number };

async function listAudiences(token: string): Promise<{ ok: true; rows: ListedAudience[] } | { ok: false; error: string }> {
  const rows: ListedAudience[] = [];
  for (let page = 1; page <= 5; page += 1) {
    const res = await fetch(`https://api.line.me/v2/bot/audienceGroup/list?page=${page}&size=40`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await res.json().catch(() => null)) as { audienceGroups?: Record<string, unknown>[]; hasNextPage?: boolean; message?: string } | null;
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

export async function sendTrialStoreBroadcast(
  channel: TrialLineChannelConfig,
  claim: {
    take: (id: string) => Promise<"claimed" | "already" | "unavailable">;
    release: (id: string) => Promise<void>;
  }
): Promise<Record<string, unknown>> {
  const token = String(channel.token ?? "").trim();
  const store = channel.storeName;
  if (!token) return { store, ok: false, error: "missing_token" };
  const listed = await listAudiences(token);
  if (!listed.ok) return { store, ok: false, error: listed.error };
  const pending = listed.rows.filter((row) => row.status !== "READY");
  if (pending.length) {
    return {
      store,
      ok: false,
      error: "audience_not_ready",
      audiences: listed.rows.map(({ description, status, count }) => ({ description, status, count })),
    };
  }
  if (listed.rows.length > 10) return { store, ok: false, error: "too_many_audiences", count: listed.rows.length };
  const ctx: SurveyLinkContext = {
    userId: "broadcast",
    origin: "https://abody-gymos.vercel.app",
    secret: channel.secret ?? "",
    storeName: channel.storeName,
    channelKey: channel.key,
  };
  const messages = trialBroadcastMessages(ctx);
  if (messages.length !== 3 || !String(messages[0]?.originalContentUrl ?? "").startsWith("https://")) {
    return { store, ok: false, error: "invalid_messages" };
  }
  const claimId = trialBroadcastClaimId(channel.key);
  const taken = await claim.take(claimId);
  if (taken === "already") {
    return {
      store,
      ok: true,
      skipped: "already_sent",
      excluded: listed.rows.map(({ description, status, count }) => ({ description, status, count })),
    };
  }
  if (taken === "unavailable") return { store, ok: false, error: "claim_unavailable" };
  const res = await fetch("https://api.line.me/v2/bot/message/narrowcast", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "X-Line-Retry-Key": RETRY_KEY[channel.key] ?? "",
    },
    body: JSON.stringify(trialNarrowcastBody(messages, listed.rows.map((row) => row.id))),
  });
  if (res.status !== 202 && res.status !== 409) {
    await claim.release(claimId);
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return { store, ok: false, error: "narrowcast_failed", status: res.status, message: String(body?.message ?? "").slice(0, 120) };
  }
  return {
    store,
    ok: true,
    accepted: res.status === 202,
    alreadyAccepted: res.status === 409,
    excluded: listed.rows.map(({ description, status, count }) => ({ description, status, count })),
  };
}
