import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import { isOfficialConsumedCancel } from "./attendedVisit";
import { limitsForMembershipPlan, membershipPlanShortLabel, parseMembershipPlan } from "./memberPlans";

const TZ = "Asia/Tokyo";

/** 運営・テスト会員と、トレーナー本人のアカウント */
const EXCLUDE_CODES = new Set(["EBI020", "UEN055", "YUT001"]);

const STORE_ORDER = ["上野", "桜木町", "新宿", "恵比寿", "福岡"];

export const WEEKLY_VISIT_ROUNDS = [
  { round: 1, day: 8, maxSessions: 2 },
  { round: 2, day: 15, maxSessions: 5 },
  { round: 3, day: 22, maxSessions: 7 },
] as const;

export type WeeklyVisitRound = {
  round: 1 | 2 | 3 | null;
  day: number;
  maxSessions: number;
};

export type WeeklyLowVisitMember = {
  memberCode: string;
  name: string;
  store: string;
  finished: number;
  upcoming: number;
  hasLine: boolean;
  /** 月4回・月8回など、回数目安より上限が小さいプランだけ出す */
  planNote: string | null;
};

export type WeeklyLowVisitStore = {
  name: string;
  members: WeeklyLowVisitMember[];
};

export type WeeklyLowVisitReport = {
  monthKey: string;
  monthLabel: string;
  asOfLabel: string;
  round: WeeklyVisitRound;
  stores: WeeklyLowVisitStore[];
};

export function weeklyVisitRoundForDay(day: number): WeeklyVisitRound | null {
  return WEEKLY_VISIT_ROUNDS.find((round) => round.day === day) ?? null;
}

export function isExcludedVisitMemberCode(memberCode: string | null | undefined): boolean {
  const code = String(memberCode ?? "").trim().toUpperCase();
  return !code || EXCLUDE_CODES.has(code) || /^MPS\d{3}$/u.test(code);
}

export function weeklyVisitDispatchKey(monthKey: string, round: number): string {
  return `${monthKey}-r${round}`;
}

export function monthlySessionCap(membershipPlan: string | null | undefined, legacyPlan: string | null | undefined): number | null {
  const parsed = parseMembershipPlan(membershipPlan);
  if (parsed) return limitsForMembershipPlan(parsed).monthlyMaxKoma;
  if (legacyPlan === "4") return 4;
  if (legacyPlan === "8") return 8;
  return null;
}

export function weeklyVisitPlanNote(membershipPlan: string | null | undefined, legacyPlan: string | null | undefined): string | null {
  const cap = monthlySessionCap(membershipPlan, legacyPlan);
  if (cap == null || cap > 8) return null;
  const parsed = parseMembershipPlan(membershipPlan);
  if (parsed) {
    const label = membershipPlanShortLabel(parsed);
    return label.startsWith("月") ? label : `月${cap}回`;
  }
  return `月${cap}回`;
}

export function isWeeklyLowVisitMember(params: {
  membershipStatus?: string | null;
  isActive?: boolean | null;
  memberCode?: string | null;
  joinedMonthKey?: string | null;
  reportMonthKey: string;
  finished: number;
  monthlyMax: number | null;
  maxSessions: number;
}): boolean {
  const status = String(params.membershipStatus ?? "").toLowerCase();
  const active = status === "active" || (status !== "hiatus" && status !== "withdrawn" && params.isActive === true);
  if (!active) return false;
  const code = String(params.memberCode ?? "").trim().toUpperCase();
  if (isExcludedVisitMemberCode(code)) return false;
  if (params.joinedMonthKey && params.joinedMonthKey === params.reportMonthKey) return false;
  if (params.monthlyMax != null && params.finished >= params.monthlyMax) return false;
  return params.finished <= params.maxSessions;
}

export function joinMonthKey(joinedAt: string | null | undefined, createdAt: string | null | undefined): string | null {
  const raw = String(joinedAt || createdAt || "").trim();
  if (!raw) return null;
  const dt = DateTime.fromISO(raw).setZone(TZ);
  if (!dt.isValid) return null;
  return dt.toFormat("yyyy-MM");
}

function storeRank(name: string): number {
  const index = STORE_ORDER.indexOf(name);
  return index === -1 ? STORE_ORDER.length : index;
}

export function formatWeeklyLowVisitMember(member: WeeklyLowVisitMember): string {
  const booking = member.upcoming > 0 ? `予約あと${member.upcoming}` : "予約なし";
  const bits = [`${member.memberCode} ${member.name} ${member.finished}回・${booking}`];
  if (member.planNote) bits.push(member.planNote);
  if (!member.hasLine) bits.push("LINEなし");
  return bits.join(" ");
}

export function formatWeeklyLowVisitReport(report: WeeklyLowVisitReport): string {
  const members = report.stores.flatMap((store) => store.members);
  const noBooking = members.filter((member) => member.upcoming === 0).length;
  const lines = [
    report.round.round
      ? `【${report.monthLabel} 来店フォロー ${report.round.round}周目】${report.asOfLabel}時点`
      : `【${report.monthLabel} 来店フォロー】${report.asOfLabel}時点`,
    `${report.round.round ? "開始済み" : "今日までの開始済み"}のセッションが${report.round.maxSessions}回以下の会員です。今月入会・休会・退会・プランの上限まで来ている人は除いています。`,
    "予約がない人から、担当トレーナーが来店を促すLINEを送ってください。",
  ];
  if (report.round.round === 2) {
    lines.push("予約の合計が4回以下の方には、このあと10時に案内LINEが自動で届きます。予約がない方は、届いたあとも担当から個別に送ってください。");
  }
  lines.push("", `対象 ${members.length}人（予約なし ${noBooking}人）`, "");
  for (const store of report.stores) {
    lines.push(`━━ ${store.name} ━━`);
    const ordered = [...store.members].sort(
      (a, b) =>
        Number(a.upcoming > 0) - Number(b.upcoming > 0) ||
        a.finished - b.finished ||
        a.memberCode.localeCompare(b.memberCode)
    );
    if (ordered.length === 0) {
      lines.push("該当なし");
    } else {
      for (const member of ordered) lines.push(formatWeeklyLowVisitMember(member));
    }
    lines.push("");
  }
  lines.push(
    "【会員に送る文面】",
    "○○様",
    "お世話になっております。Abodyの○○です。",
    `${report.monthLabel}のセッションがまだ少ないので、ご都合のよい日時があればご予約をお願いします。`,
    "空いている枠はこちらで確認できます。希望の日時をこのLINEで教えてください。"
  );
  return lines.join("\n").trimEnd();
}

type MemberRow = {
  id: string;
  member_code: string | null;
  name: string | null;
  display_name: string | null;
  store_id: string | null;
  is_active: boolean | null;
  membership_status: string | null;
  line_user_id: string | null;
  membership_plan: string | null;
  joined_at: string | null;
  created_at: string;
};

type ReservationRow = {
  member_id: string | null;
  status: string | null;
  start_at: string;
  notes: string | null;
};

async function fetchAll<T>(supabase: SupabaseClient, table: string, select: string, apply?: (query: any) => any): Promise<T[]> {
  const page = 1000;
  let from = 0;
  const out: T[] = [];
  for (;;) {
    let query = supabase.from(table).select(select).range(from, from + page - 1);
    if (apply) query = apply(query);
    const { data, error } = await query;
    if (error) throw error;
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < page) break;
    from += page;
  }
  return out;
}

export async function loadWeeklyLowVisitReport(
  supabase: SupabaseClient,
  now = DateTime.now().setZone(TZ),
  options?: { maxSessions?: number }
): Promise<WeeklyLowVisitReport | null> {
  const zoned = now.setZone(TZ);
  const scheduled = weeklyVisitRoundForDay(zoned.day);
  const round: WeeklyVisitRound | null =
    options?.maxSessions == null
      ? scheduled
      : { round: scheduled?.round ?? null, day: zoned.day, maxSessions: options.maxSessions };
  if (!round) return null;

  const monthStart = zoned.startOf("month");
  const nextMonth = monthStart.plus({ months: 1 });
  const monthKey = zoned.toFormat("yyyy-MM");
  const monthLabel = zoned.setLocale("ja").toFormat("M月");
  const asOfLabel = zoned.toFormat("M/d");

  const [stores, members, reservations] = await Promise.all([
    fetchAll<{ id: string; name: string }>(supabase, "stores", "id,name"),
    fetchAll<MemberRow>(
      supabase,
      "members",
      "id, member_code, name, display_name, store_id, is_active, membership_status, line_user_id, membership_plan, joined_at, created_at"
    ),
    fetchAll<ReservationRow>(supabase, "reservations", "member_id, status, start_at, notes", (query) =>
      query
        .gte("start_at", monthStart.toUTC().toISO())
        .lt("start_at", nextMonth.toUTC().toISO())
        .neq("status", "cancelled")
        .not("member_id", "is", null)
    ),
  ]);

  const finished = new Map<string, number>();
  const upcoming = new Map<string, number>();
  for (const row of reservations) {
    if (!row.member_id) continue;
    if (String(row.status ?? "").toLowerCase() === "cancelled") continue;
    if (isOfficialConsumedCancel(row.notes)) continue;
    const start = DateTime.fromISO(row.start_at).setZone(TZ);
    if (!start.isValid || start < monthStart || start >= nextMonth) continue;
    const bucket = start.toMillis() <= zoned.toMillis() ? finished : upcoming;
    bucket.set(row.member_id, (bucket.get(row.member_id) ?? 0) + 1);
  }

  const storeName = new Map(stores.map((store) => [store.id, store.name]));
  const byStore = new Map<string, WeeklyLowVisitMember[]>();
  const eligibleStores = new Set<string>();

  for (const member of members) {
    const code = String(member.member_code ?? "").trim().toUpperCase();
    const store = storeName.get(member.store_id ?? "") || "(未設定)";
    const joined = joinMonthKey(member.joined_at, member.created_at);
    const status = String(member.membership_status ?? "").toLowerCase();
    const active = status === "active" || (status !== "hiatus" && status !== "withdrawn" && member.is_active === true);
    if (active && !isExcludedVisitMemberCode(code) && joined !== monthKey && store !== "食事パーソナル") {
      eligibleStores.add(store);
    }

    const count = finished.get(member.id) ?? 0;
    const cap = monthlySessionCap(member.membership_plan, null);
    if (
      !isWeeklyLowVisitMember({
        membershipStatus: member.membership_status,
        isActive: member.is_active,
        memberCode: code,
        joinedMonthKey: joined,
        reportMonthKey: monthKey,
        finished: count,
        monthlyMax: cap,
        maxSessions: round.maxSessions,
      })
    ) {
      continue;
    }
    const list = byStore.get(store) ?? [];
    list.push({
      memberCode: code,
      name: String(member.display_name || member.name || "").trim().replace(/\s+/g, " ") || "会員",
      store,
      finished: count,
      upcoming: upcoming.get(member.id) ?? 0,
      hasLine: Boolean(member.line_user_id),
      planNote: weeklyVisitPlanNote(member.membership_plan, null),
    });
    byStore.set(store, list);
  }

  const names = [...eligibleStores].sort(
    (a, b) => storeRank(a) - storeRank(b) || a.localeCompare(b, "ja")
  );
  return {
    monthKey,
    monthLabel,
    asOfLabel,
    round,
    stores: names.map((name) => ({
      name,
      members: byStore.get(name) ?? [],
    })),
  };
}
