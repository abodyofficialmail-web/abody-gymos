import type { SupabaseClient } from "@supabase/supabase-js";
import { linePushTokenForMemberRow } from "@/lib/lineChannel";
import { buildYearReviewInviteMessages } from "@/lib/yearReview2027Line";
import { yearReviewPageUrl } from "@/lib/yearReview2027Signed";

const LEDGER_REASON = "year_review_2027_line";
const DEFAULT_APP_URL = "https://abody-gymos.vercel.app";
const PAGE = 1000;

type MemberRow = {
  id: string;
  member_code: string | null;
  name: string | null;
  display_name: string | null;
  membership_status: string | null;
  is_active: boolean | null;
  line_user_id: string | null;
  line_channel_key: string | null;
  store_id: string | null;
};

export type YearReviewSendSummary = {
  ok: boolean;
  dryRun: boolean;
  recipients: number;
  alreadySent: number;
  skipped: number;
  sent: number;
  failed: { memberCode: string; error: string }[];
};

function isRecipient(member: MemberRow): boolean {
  const status = String(member.membership_status ?? "").toLowerCase();
  if (status === "withdrawn") return false;
  if (status === "active" || status === "hiatus") return true;
  return member.is_active === true;
}

function isTestName(name: string | null): boolean {
  return /テスト/.test(String(name ?? "").replace(/\s/g, ""));
}

function isMealAccount(memberCode: string | null): boolean {
  const code = String(memberCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  return /^MPS\d{3}$/.test(code);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchAll(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  table: string,
  select: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  apply?: (q: any) => any
) {
  const out: Record<string, unknown>[] = [];
  let expected: number | null = null;
  for (let from = 0; ; from += PAGE) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q = (supabase as any).from(table).select(select, { count: "exact" }).range(from, from + PAGE - 1);
    if (apply) q = apply(q);
    const { data, error, count } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    if (expected == null && typeof count === "number") expected = count;
    out.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < PAGE) break;
  }
  if (expected != null && expected !== out.length) {
    throw new Error(`${table} count ${expected} fetched ${out.length}`);
  }
  return out;
}

async function pushMessages(token: string, to: string, messages: ReturnType<typeof buildYearReviewInviteMessages>) {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, messages }),
  });
  const body = await res.text().catch(() => "");
  return { ok: res.ok, status: res.status, body: body.slice(0, 300) };
}

export async function sendYearReviewInvites(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  opts: { confirm?: boolean; memberCode?: string }
): Promise<YearReviewSendSummary> {
  const confirm = Boolean(opts.confirm);
  const memberCode = opts.memberCode?.trim().toUpperCase() ?? "";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim()?.replace(/\/$/, "") || DEFAULT_APP_URL;

  const members = (await fetchAll(
    supabase,
    "members",
    "id, member_code, name, display_name, membership_status, is_active, line_user_id, line_channel_key, store_id",
    memberCode ? (q) => q.eq("member_code", memberCode) : undefined
  )) as MemberRow[];
  const prior = await fetchAll(supabase, "member_ticket_ledger", "member_id", (q) => q.eq("reason", LEDGER_REASON));
  const sentIds = new Set(prior.map((row) => String(row.member_id ?? "")));

  const summary: YearReviewSendSummary = {
    ok: true,
    dryRun: !confirm,
    recipients: 0,
    alreadySent: 0,
    skipped: 0,
    sent: 0,
    failed: [],
  };
  const targets: MemberRow[] = [];
  for (const member of members) {
    if (!member?.id) continue;
    const named = Boolean(memberCode);
    if (!named && (!isRecipient(member) || isTestName(member.name) || isTestName(member.display_name) || isMealAccount(member.member_code))) {
      summary.skipped += 1;
      continue;
    }
    if (named && member.is_active === false) {
      summary.skipped += 1;
      continue;
    }
    if (!member.line_user_id) {
      summary.skipped += 1;
      continue;
    }
    if (sentIds.has(member.id)) {
      summary.alreadySent += 1;
      continue;
    }
    targets.push(member);
  }
  summary.recipients = targets.length;
  if (!confirm) return summary;

  for (const member of targets) {
    const code = String(member.member_code ?? "").trim().toUpperCase();
    const line = linePushTokenForMemberRow(member);
    if (!line.token || !member.line_user_id) {
      summary.failed.push({ memberCode: code, error: "no_token" });
      continue;
    }
    const url = yearReviewPageUrl(appUrl, { member_id: member.id, invite_id: null });
    const pushed = await pushMessages(line.token, member.line_user_id, buildYearReviewInviteMessages(url));
    if (!pushed.ok) {
      summary.failed.push({ memberCode: code, error: `line_${pushed.status}` });
      continue;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ledger = await (supabase as any).from("member_ticket_ledger").insert({
      member_id: member.id,
      delta: 0,
      reason: LEDGER_REASON,
      note: "2026-12-09",
    });
    if (ledger.error) {
      summary.failed.push({ memberCode: code, error: "sent_but_log_failed" });
      continue;
    }
    summary.sent += 1;
    await sleep(80);
  }
  summary.ok = summary.failed.length === 0;
  return summary;
}
