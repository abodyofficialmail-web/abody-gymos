import type { SupabaseClient } from "@supabase/supabase-js";
import {
  JANUARY_PUBLIC_AT_ISO,
  JANUARY_PUBLIC_AT_MS,
  isJanuaryEarlyAccessCode,
} from "@/lib/booking/januaryEarlyAccess";
import { normalizeLineChannelKey } from "@/lib/lineChannel";
import { pushLineTextForMember } from "@/lib/lineMessagingPush";

export const JANUARY_PUBLIC_LINE_AT_ISO = JANUARY_PUBLIC_AT_ISO;
export const JANUARY_PUBLIC_LINE_UNTIL_ISO = "2026-12-27T15:00:00+09:00";
export const JANUARY_PUBLIC_LINE_AT_MS = Date.parse(JANUARY_PUBLIC_LINE_AT_ISO);
export const JANUARY_PUBLIC_LINE_UNTIL_MS = Date.parse(JANUARY_PUBLIC_LINE_UNTIL_ISO);
export const JANUARY_PUBLIC_LINE_REASON = "january_2027_public_release_line";
export const JANUARY_EARLY_LINE_REASON = "january_2027_early_access_line";

export const JANUARY_PUBLIC_LINE_MESSAGE = `こんにちは！
パーソナルジムAbodyです😊

2027年1月分の予約がスタートいたしました！
スケジュールをご確認のうえ、ぜひお早めにご予約ください🤝

また、誠に勝手ながら、1月1日〜1月3日の年始3日間は全店お休みをいただきます。

年明けのトレーニングは、無理をせず身体の状態を確認しながら、少しずつ感覚を取り戻していきましょう💪

2027年も皆様が理想の身体に近づけるよう、スタッフ一同全力でサポートさせていただきます！
来年もAbodyで一緒に頑張っていきましょう🔥`;

export type JanuaryPublicLineWindow = "before" | "open" | "after";

export function januaryPublicLineWindow(now: Date): JanuaryPublicLineWindow {
  const ms = now.getTime();
  if (
    !Number.isFinite(ms) ||
    !Number.isFinite(JANUARY_PUBLIC_LINE_AT_MS) ||
    !Number.isFinite(JANUARY_PUBLIC_LINE_UNTIL_MS) ||
    !Number.isFinite(JANUARY_PUBLIC_AT_MS)
  ) {
    return "before";
  }
  if (ms < JANUARY_PUBLIC_LINE_AT_MS) return "before";
  if (ms >= JANUARY_PUBLIC_LINE_UNTIL_MS) return "after";
  return "open";
}

export type JanuaryPublicLineMember = {
  id: string;
  member_code?: string | null;
  name?: string | null;
  display_name?: string | null;
  membership_status?: string | null;
  is_active?: boolean | null;
  line_user_id?: string | null;
  line_channel_key?: string | null;
};

export function isJanuaryPublicLineActive(member: JanuaryPublicLineMember): boolean {
  const status = String(member.membership_status ?? "").toLowerCase();
  if (status === "active") return true;
  if (status === "hiatus" || status === "withdrawn") return false;
  return member.is_active === true;
}

export function isJanuaryPublicLineTestName(name: string | null | undefined): boolean {
  return /テスト/.test(String(name ?? "").replace(/\s/g, ""));
}

export function isJanuaryPublicLineMealAccount(memberCode: string | null | undefined): boolean {
  const code = String(memberCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  return /^MPS\d{3}$/.test(code);
}

export function isJanuaryPublicLineRecipient(
  member: JanuaryPublicLineMember,
  excludedIds: Set<string>,
): boolean {
  if (!member.id || excludedIds.has(member.id)) return false;
  if (!isJanuaryPublicLineActive(member)) return false;
  if (isJanuaryPublicLineTestName(member.name) || isJanuaryPublicLineTestName(member.display_name)) return false;
  if (isJanuaryPublicLineMealAccount(member.member_code)) return false;
  if (isJanuaryEarlyAccessCode(member.member_code)) return false;
  return true;
}

const PAGE = 1000;

async function loadMembers(supabase: SupabaseClient): Promise<JanuaryPublicLineMember[]> {
  const out: JanuaryPublicLineMember[] = [];
  let from = 0;
  const select = "id, member_code, name, display_name, membership_status, is_active, line_user_id, line_channel_key";
  for (;;) {
    const { data, error } = await supabase.from("members").select(select).range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as JanuaryPublicLineMember[]));
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  return out;
}

async function memberIdsForReason(supabase: SupabaseClient, reason: string): Promise<Set<string>> {
  const ids = new Set<string>();
  let from = 0;
  for (;;) {
    const { data, error } = await supabase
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

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendJanuaryPublicReleaseLine(
  supabase: SupabaseClient,
  { dryRun }: { dryRun: boolean },
) {
  const [alreadyIds, earlyLineIds] = await Promise.all([
    memberIdsForReason(supabase, JANUARY_PUBLIC_LINE_REASON),
    memberIdsForReason(supabase, JANUARY_EARLY_LINE_REASON),
  ]);
  const excludedIds = new Set<string>([...alreadyIds, ...earlyLineIds]);
  const members = await loadMembers(supabase);

  let inactive = 0;
  let testOrMeal = 0;
  let earlyAccess = 0;
  const recipients: JanuaryPublicLineMember[] = [];
  for (const member of members) {
    if (!member.id) continue;
    if (earlyLineIds.has(member.id) || isJanuaryEarlyAccessCode(member.member_code)) {
      earlyAccess += 1;
      continue;
    }
    if (!isJanuaryPublicLineActive(member)) {
      inactive += 1;
      continue;
    }
    if (
      isJanuaryPublicLineTestName(member.name) ||
      isJanuaryPublicLineTestName(member.display_name) ||
      isJanuaryPublicLineMealAccount(member.member_code)
    ) {
      testOrMeal += 1;
      continue;
    }
    if (alreadyIds.has(member.id)) continue;
    recipients.push(member);
  }

  const withLine = recipients.filter((member) => member.line_user_id);
  const summary = {
    ok: true,
    dryRun,
    earlyAccess,
    inactive,
    testOrMeal,
    alreadySent: alreadyIds.size,
    recipients: recipients.length,
    withLine: withLine.length,
    skippedNoLine: recipients.length - withLine.length,
    sent: 0,
    failed: [] as Array<{ memberCode: string; error: string }>,
  };
  if (dryRun) return summary;

  for (const member of withLine) {
    const memberCode = String(member.member_code ?? "").trim().toUpperCase();
    const fresh = await supabase
      .from("member_ticket_ledger")
      .select("id")
      .eq("member_id", member.id)
      .eq("reason", JANUARY_PUBLIC_LINE_REASON)
      .limit(1);
    if (fresh.error) {
      summary.failed.push({ memberCode, error: "ledger_read_failed" });
      continue;
    }
    if ((fresh.data ?? []).length > 0) continue;

    const pushed = await pushLineTextForMember({
      toUserId: String(member.line_user_id),
      text: JANUARY_PUBLIC_LINE_MESSAGE,
      memberCode,
      lineChannelKey: normalizeLineChannelKey(member.line_channel_key),
    });
    if (!pushed.ok) {
      summary.failed.push({ memberCode, error: pushed.body || "line_push_failed" });
      continue;
    }
    const ledger = await supabase.from("member_ticket_ledger").insert({
      member_id: member.id,
      delta: 0,
      reason: JANUARY_PUBLIC_LINE_REASON,
      note: "2026-12-27",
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
