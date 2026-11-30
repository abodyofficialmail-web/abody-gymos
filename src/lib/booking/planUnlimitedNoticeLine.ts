import type { SupabaseClient } from "@supabase/supabase-js";
import { linePushTokenForMemberRow } from "@/lib/lineChannel";
import {
  PLAN_UNLIMITED_NOTICE_IMAGE,
  PLAN_UNLIMITED_NOTICE_MESSAGE,
  PLAN_UNLIMITED_NOTICE_PREVIEW,
  PLAN_UNLIMITED_NOTICE_REASON,
  selectPlanUnlimitedNoticeMembers,
  type PlanUnlimitedNoticeCandidate,
} from "@/lib/booking/planUnlimitedNoticeAudience";

export {
  PLAN_UNLIMITED_NOTICE_END_ISO,
  PLAN_UNLIMITED_NOTICE_IMAGE,
  PLAN_UNLIMITED_NOTICE_MESSAGE,
  PLAN_UNLIMITED_NOTICE_PREVIEW,
  PLAN_UNLIMITED_NOTICE_REASON,
  PLAN_UNLIMITED_NOTICE_START_ISO,
  planUnlimitedNoticeWindow,
} from "@/lib/booking/planUnlimitedNoticeAudience";

const PAGE = 1000;

async function memberIdsForReason(supabase: SupabaseClient, reason: string): Promise<Set<string>> {
  const ids = new Set<string>();
  let from = 0;
  for (;;) {
    const { data, error } = await (supabase as any)
      .from("member_ticket_ledger")
      .select("member_id")
      .eq("reason", reason)
      .range(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data ?? []) {
      if (row.member_id) ids.add(String(row.member_id));
    }
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  return ids;
}

type MemberRow = PlanUnlimitedNoticeCandidate & {
  line_user_id?: string | null;
  line_channel_key?: string | null;
};

async function loadMembers(supabase: SupabaseClient): Promise<MemberRow[]> {
  const out: MemberRow[] = [];
  let from = 0;
  const select =
    "id, member_code, name, display_name, membership_status, is_active, membership_plan, line_user_id, line_channel_key";
  for (;;) {
    const { data, error } = await (supabase as any)
      .from("members")
      .select(select)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as MemberRow[]));
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  const { count, error } = await (supabase as any).from("members").select("id", { count: "exact", head: true });
  if (error) throw error;
  if (count == null || count !== out.length) {
    throw new Error(`members count=${count ?? "null"} fetched=${out.length}`);
  }
  return out;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pushTextAndImage(token: string, to: string): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      to,
      messages: [
        { type: "text", text: PLAN_UNLIMITED_NOTICE_MESSAGE },
        {
          type: "image",
          originalContentUrl: PLAN_UNLIMITED_NOTICE_IMAGE,
          previewImageUrl: PLAN_UNLIMITED_NOTICE_PREVIEW,
        },
      ],
    }),
  });
  const body = await res.text().catch(() => "");
  return { ok: res.ok, status: res.status, body: body.slice(0, 300) };
}

export async function sendPlanUnlimitedNoticeLine(
  supabase: SupabaseClient,
  opts: { dryRun: boolean }
): Promise<{
  ok: boolean;
  dryRun: boolean;
  targets: number;
  withLine: number;
  alreadySent: number;
  sent: number;
  skippedNoLine: number;
  skippedNoToken: number;
  failed: Array<{ memberCode: string; error: string }>;
}> {
  const already = await memberIdsForReason(supabase, PLAN_UNLIMITED_NOTICE_REASON);
  const members = await loadMembers(supabase);
  const pending = selectPlanUnlimitedNoticeMembers(members, already);
  const withLine = pending.filter((member) => String(member.line_user_id ?? "").trim()).length;
  const summary = {
    ok: true,
    dryRun: opts.dryRun,
    targets: pending.length,
    withLine,
    alreadySent: already.size,
    sent: 0,
    skippedNoLine: 0,
    skippedNoToken: 0,
    failed: [] as Array<{ memberCode: string; error: string }>,
  };
  if (opts.dryRun) return summary;

  for (const member of pending) {
    const memberCode = String(member.member_code ?? "").trim().toUpperCase();
    const fresh = await (supabase as any)
      .from("member_ticket_ledger")
      .select("id")
      .eq("member_id", member.id)
      .eq("reason", PLAN_UNLIMITED_NOTICE_REASON)
      .limit(1);
    if (fresh.error) {
      summary.failed.push({ memberCode, error: "ledger_read_failed" });
      continue;
    }
    if ((fresh.data ?? []).length > 0) continue;
    const lineUserId = String(member.line_user_id ?? "").trim();
    if (!lineUserId) {
      summary.skippedNoLine += 1;
      continue;
    }
    const line = linePushTokenForMemberRow(member);
    if (!line.token) {
      summary.skippedNoToken += 1;
      summary.failed.push({ memberCode, error: "no_token" });
      continue;
    }
    const pushed = await pushTextAndImage(line.token, lineUserId);
    if (!pushed.ok) {
      summary.failed.push({ memberCode, error: `line_${pushed.status}` });
      continue;
    }
    const ledger = await (supabase as any).from("member_ticket_ledger").insert({
      member_id: member.id,
      delta: 0,
      reason: PLAN_UNLIMITED_NOTICE_REASON,
      note: "2026-11-30",
    });
    if (ledger.error) {
      summary.failed.push({ memberCode, error: "sent_but_log_failed" });
      continue;
    }
    summary.sent += 1;
    await sleep(120);
  }
  summary.ok = summary.failed.length === 0;
  return summary;
}
