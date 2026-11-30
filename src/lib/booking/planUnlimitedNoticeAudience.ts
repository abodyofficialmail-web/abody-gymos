import { resolveMembershipStatus } from "@/lib/memberMembershipStatus";
import { parseMembershipPlan, type MembershipPlan } from "@/lib/memberPlans";

export const PLAN_UNLIMITED_NOTICE_REASON = "plan_unlimited_notice_2026_11_30";
export const PLAN_UNLIMITED_NOTICE_START_ISO = "2026-11-30T18:00:00+09:00";
export const PLAN_UNLIMITED_NOTICE_END_ISO = "2026-11-30T22:00:00+09:00";

const START_MS = Date.parse(PLAN_UNLIMITED_NOTICE_START_ISO);
const END_MS = Date.parse(PLAN_UNLIMITED_NOTICE_END_ISO);

/** 通い放題へ寄せる対象。月4回・未設定・回数券・今月10コマは送らない。 */
export const PLAN_UNLIMITED_NOTICE_PLANS = ["unlimited_30", "session_60", "monthly_10", "monthly_20"] as const;

const NOTICE_PLANS = new Set<MembershipPlan>(PLAN_UNLIMITED_NOTICE_PLANS);

export const PLAN_UNLIMITED_NOTICE_IMAGE =
  "https://abody-gymos.vercel.app/line/plan-unlimited-comparison-2026-11-30.png";
export const PLAN_UNLIMITED_NOTICE_PREVIEW =
  "https://abody-gymos.vercel.app/line/plan-unlimited-comparison-2026-11-30-preview.jpg";

export const PLAN_UNLIMITED_NOTICE_MESSAGE = `【プラン設定に関する重要なお知らせ】

こんにちは！
パーソナルジムAbodyです😊

現在、意図せずプランが変更されている事案が確認されているため
12月1日（火）午前0時に、全会員様のプランを一旦「通い放題プラン」に変更させていただきます。
（※月4回プラン契約者様は除きます）

■ 月10回・月20回プランをご希望の方
2枠ご予約いただいた状態で、3枠目のご予約に進みご自身でプランの変更をお願いいたします。
すでに10回または20回分のご予約をされており、プラン変更ができない方は、こちらのLINEまでご連絡くださいませ🙇

添付の比較表をご参考に、それぞれのプランのメリット・デメリットをご確認いただき、ご自身の通い方に合ったプランをお選びください！

お手数をおかけいたしますが、ご理解とご協力のほどよろしくお願いいたします。`;

export type PlanUnlimitedNoticeCandidate = {
  id: string;
  member_code?: string | null;
  name?: string | null;
  display_name?: string | null;
  membership_status?: string | null;
  is_active?: boolean | null;
  membership_plan?: string | null;
};

export function planUnlimitedNoticeWindow(now: Date): "before" | "open" | "after" {
  const ms = now.getTime();
  if (!Number.isFinite(ms) || ms < START_MS) return "before";
  if (ms >= END_MS) return "after";
  return "open";
}

function isTestName(name: string | null | undefined): boolean {
  return /テスト/.test(String(name ?? "").replace(/\s/g, ""));
}

function isMealAccount(memberCode: string | null | undefined): boolean {
  const code = String(memberCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  return /^MPS\d{3}$/.test(code);
}

/** 退会・月4回・通い放題へ変えないプランは除外。休会は送る。 */
export function isPlanUnlimitedNoticeMember(member: PlanUnlimitedNoticeCandidate): boolean {
  if (!member.id) return false;
  const raw = member.membership_status;
  const status = resolveMembershipStatus(
    raw === "active" || raw === "hiatus" || raw === "withdrawn" ? raw : null,
    member.is_active !== false
  );
  if (status === "withdrawn") return false;
  if (isTestName(member.name) || isTestName(member.display_name) || isMealAccount(member.member_code)) return false;
  const plan = parseMembershipPlan(member.membership_plan);
  return plan != null && NOTICE_PLANS.has(plan);
}

export function selectPlanUnlimitedNoticeMembers<T extends PlanUnlimitedNoticeCandidate>(
  members: T[],
  alreadySent: ReadonlySet<string>
): T[] {
  const selected: T[] = [];
  for (const member of members) {
    if (!member.id || alreadySent.has(member.id)) continue;
    if (!isPlanUnlimitedNoticeMember(member)) continue;
    selected.push(member);
  }
  selected.sort((a, b) => String(a.member_code ?? "").localeCompare(String(b.member_code ?? ""), "ja"));
  return selected;
}
