import type { SupabaseClient } from "@supabase/supabase-js";
import { JANUARY_EARLY_ACCESS_CODES } from "@/lib/booking/januaryEarlyAccess";
import { normalizeLineChannelKey } from "@/lib/lineChannel";
import { pushLineTextForMember } from "@/lib/lineMessagingPush";

export const JANUARY_EARLY_LINE_REASON = "january_2027_early_access_line";
export const JANUARY_EARLY_LINE_NOTE = "2026-12-25";

export const JANUARY_EARLY_LINE_MESSAGE = `こんにちは！
パーソナルジムAbodyです😊

今月なかなかご来店できなかった方へ、1月分のご予約を先行開放いたしました！
スケジュールをご確認のうえ、ぜひお早めにご予約ください🤝

また、誠に勝手ながら、1月1日〜1月3日の年始3日間は全店お休みをいただきます。

年末年始は、普段よりもトレーニングの間隔が空いてしまう方も多いかと思います‥
久しぶりのトレーニングでは、いつもと同じ重量や運動量でも身体への負担が大きくなることがあります💦

ですので、年明けのトレーニングは、無理をせず身体の状態を確認しながら、少しずつ感覚を取り戻していきましょう💪

2027年も皆様が理想の身体に近づけるよう、スタッフ一同全力でサポートさせていただきます！
来年もAbodyで一緒に頑張っていきましょう🔥`;

type MemberRow = {
  id: string;
  member_code: string | null;
  name: string | null;
  display_name: string | null;
  membership_status: string | null;
  is_active: boolean | null;
  line_user_id: string | null;
  line_channel_key: string | null;
};

function isActive(member: MemberRow) {
  const status = String(member.membership_status ?? "").toLowerCase();
  if (status === "active") return true;
  if (status === "hiatus" || status === "withdrawn") return false;
  return member.is_active === true;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendJanuaryEarlyLine(
  supabase: SupabaseClient,
  { dryRun }: { dryRun: boolean },
) {
  const codes = [...JANUARY_EARLY_ACCESS_CODES];
  if (codes.length !== 61 || new Set(codes).size !== 61) {
    throw new Error("final list must be 61 unique codes");
  }

  const { data: members, error } = await supabase
    .from("members")
    .select("id, member_code, name, display_name, membership_status, is_active, line_user_id, line_channel_key")
    .in("member_code", codes);
  if (error) throw error;

  const byCode = new Map<string, MemberRow>();
  for (const member of (members ?? []) as MemberRow[]) {
    const code = String(member.member_code ?? "").trim().toUpperCase();
    if (code) byCode.set(code, member);
  }

  const ids = [...byCode.values()].map((member) => member.id).filter(Boolean);
  const sentIds = new Set<string>();
  if (ids.length > 0) {
    const prior = await supabase
      .from("member_ticket_ledger")
      .select("member_id")
      .eq("reason", JANUARY_EARLY_LINE_REASON)
      .in("member_id", ids);
    if (prior.error) throw prior.error;
    for (const row of prior.data ?? []) {
      if (row.member_id) sentIds.add(String(row.member_id));
    }
  }

  const skipped: Array<{ memberCode: string; name: string | null; status: string }> = [];
  const recipients: Array<{
    memberCode: string;
    name: string;
    channel: string | null;
    memberId: string;
    lineUserId: string;
    lineChannelKey: ReturnType<typeof normalizeLineChannelKey>;
  }> = [];

  for (const code of codes) {
    const member = byCode.get(code);
    if (!member) {
      skipped.push({ memberCode: code, name: null, status: "not_found" });
      continue;
    }
    const name = String(member.display_name || member.name || "");
    if (!isActive(member)) {
      skipped.push({ memberCode: code, name, status: String(member.membership_status || "inactive") });
      continue;
    }
    if (sentIds.has(String(member.id))) {
      skipped.push({ memberCode: code, name, status: "already_sent" });
      continue;
    }
    if (!member.line_user_id) {
      skipped.push({ memberCode: code, name, status: "no_line" });
      continue;
    }
    recipients.push({
      memberCode: code,
      name,
      channel: member.line_channel_key,
      memberId: member.id,
      lineUserId: member.line_user_id,
      lineChannelKey: normalizeLineChannelKey(member.line_channel_key),
    });
  }

  const summary = {
    ok: true,
    dryRun,
    targets: codes.length,
    ready: recipients.length,
    sent: 0,
    alreadySent: skipped.filter((row) => row.status === "already_sent").length,
    skipped,
    recipients: recipients.map((row) => ({
      memberCode: row.memberCode,
      name: row.name,
      channel: row.channel,
    })),
    failed: [] as Array<{ memberCode: string; error: string }>,
  };

  if (dryRun) return summary;

  for (const row of recipients) {
    const fresh = await supabase
      .from("member_ticket_ledger")
      .select("id")
      .eq("member_id", row.memberId)
      .eq("reason", JANUARY_EARLY_LINE_REASON)
      .limit(1);
    if (fresh.error) {
      summary.failed.push({ memberCode: row.memberCode, error: "ledger_read_failed" });
      continue;
    }
    if ((fresh.data ?? []).length > 0) continue;

    const pushed = await pushLineTextForMember({
      toUserId: row.lineUserId,
      text: JANUARY_EARLY_LINE_MESSAGE,
      memberCode: row.memberCode,
      lineChannelKey: row.lineChannelKey,
    });
    if (!pushed.ok) {
      summary.failed.push({ memberCode: row.memberCode, error: pushed.body || "line_push_failed" });
      continue;
    }

    const ledger = await supabase.from("member_ticket_ledger").insert({
      member_id: row.memberId,
      delta: 0,
      reason: JANUARY_EARLY_LINE_REASON,
      note: JANUARY_EARLY_LINE_NOTE,
    });
    if (ledger.error) {
      summary.failed.push({ memberCode: row.memberCode, error: "sent_but_log_failed" });
      continue;
    }
    summary.sent += 1;
    await sleep(120);
  }

  summary.ok = summary.failed.length === 0;
  return summary;
}
