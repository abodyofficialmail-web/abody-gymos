import { DateTime } from "luxon";
import {
  isHardMonthlyCapPlan,
  limitsForMembershipPlan,
  type MembershipPlan,
  type MemberPlanLimits,
} from "@/lib/memberPlans";

export const MEMBER_BOOKING_BLOCKED_MESSAGE = "この時間は予約できません";
export const MEMBER_BOOKING_QUOTA_FULL_MESSAGE = "予約数がいっぱいです";
export const MEMBER_BOOKING_WEEKLY_MIX_MESSAGE = "他店舗併用のため、今週は3コマまでです";
export const MEMBER_BOOKING_TICKET_CONFIRM_MESSAGE = "チケットを利用しますか？";

export function memberBookingBlockedMessage(
  reason: string | null | undefined,
  plan?: MembershipPlan | null
): string {
  if (reason === "weekly_mix") {
    const cap = plan ? limitsForMembershipPlan(plan).weeklyMaxKoma : 3;
    if (cap === 3) return MEMBER_BOOKING_WEEKLY_MIX_MESSAGE;
    return `他店舗併用のため、今週は${cap}コマまでです`;
  }
  if (reason === "quota" || reason === "tickets") return MEMBER_BOOKING_QUOTA_FULL_MESSAGE;
  if (reason === "confirm_ticket") return MEMBER_BOOKING_TICKET_CONFIRM_MESSAGE;
  if (reason === "daily_limit") return "同じ日は2コマまでです";
  return MEMBER_BOOKING_BLOCKED_MESSAGE;
}
export const BOOKING_RULES_ZONE = "Asia/Tokyo";

export type RuleReservation = {
  id?: string;
  start_at: string;
  end_at: string;
  store_id: string;
  session_type?: string | null;
  status?: string | null;
  quota_consumed?: boolean | null;
  notes?: string | null;
  /** 当日の有料枠。月の回数と保持上限には含めない */
  same_day_fee_yen?: number | null;
  /** 来店なしの取り直し元。月の回数と保持上限には含めない */
  same_day_swap_of?: string | null;
};

export type BookingCandidate = {
  start_at: string;
  end_at: string;
  store_id: string;
  session_type?: string | null;
};

export type BookingRuleInput = {
  plan: MembershipPlan | null;
  ticketKoma: number;
  reservations: RuleReservation[];
  blockedDates: string[];
  candidate: BookingCandidate;
  nowIso: string;
  zone?: string;
  excludeReservationId?: string;
  /** 入会日 YYYY-MM-DD。未設定・不正は毎月1日始まり */
  joinedAtYmd?: string | null;
  /** 会員が「チケットを使う」と答えたあとだけ消化する */
  confirmTicketUse?: boolean;
  /** 当日の有料枠・来店なしの取り直し。月の回数・保持上限・チケットは見ない */
  sameDayExtra?: boolean;
};

export type PlanConversionOffer = "monthly_10" | "monthly_20";

export type BookingRuleResult = {
  ok: boolean;
  ticketsToConsume: number;
  reason: string | null;
  offerPlanConversion: PlanConversionOffer | null;
};

export function conversionOfferFor(
  plan: MembershipPlan | null | undefined,
  reason: string | null | undefined
): PlanConversionOffer | null {
  if (reason !== "quota") return null;
  if (plan === "unlimited_30") return "monthly_10";
  if (plan === "session_60") return "monthly_20";
  return null;
}

function blocked(reason: string, plan: MembershipPlan | null): BookingRuleResult {
  return {
    ok: false,
    ticketsToConsume: 0,
    reason,
    offerPlanConversion: conversionOfferFor(plan, reason),
  };
}

function allowed(ticketsToConsume = 0): BookingRuleResult {
  return { ok: true, ticketsToConsume, reason: null, offerPlanConversion: null };
}

export type MemberBookingSnapshot = {
  plan: MembershipPlan | null;
  ticketKoma: number;
  holdKoma: number;
  maxHoldKoma: number | null;
  dailyKomaToday: number;
  maxDailyKoma: number | null;
  weekKoma: number;
  weeklyMaxKoma: number | null;
  mixThisWeek: boolean;
  monthKoma: number;
  nextMonthKoma: number;
  monthlyMaxKoma: number | null;
  monthCycleStartYmd: string | null;
  monthCycleEndExclusiveYmd: string | null;
  blockedDates: string[];
};

/** 月回数プランは各月の上限だけ見る。今月の未消化で翌月分を削らない。今月10コマは一度に持つ上限も残す。 */
export function usesMonthScopedQuota(plan: MembershipPlan | null | undefined): boolean {
  return plan === "monthly_4" || plan === "monthly_8" || plan === "monthly_10" || plan === "monthly_20";
}

export type MembershipCycle = {
  startYmd: string;
  endExclusiveYmd: string;
};

function toDt(iso: string, zone: string): DateTime {
  const dt = DateTime.fromISO(iso, { setZone: true }).setZone(zone);
  return dt.isValid ? dt : DateTime.fromISO(iso, { zone: "utc" }).setZone(zone);
}

export function komaForRange(startAtIso: string, endAtIso: string, zone = BOOKING_RULES_ZONE): number {
  const start = toDt(startAtIso, zone);
  const end = toDt(endAtIso, zone);
  const minutes = end.diff(start, "minutes").minutes;
  if (!Number.isFinite(minutes) || minutes <= 0) return 1;
  return Math.max(1, Math.round(minutes / 30));
}

export function isOnlineSession(sessionType: string | null | undefined): boolean {
  return String(sessionType ?? "").trim().toLowerCase() === "online";
}

export function weekStartYmd(iso: string, zone = BOOKING_RULES_ZONE): string {
  const dt = toDt(iso, zone);
  const monday = dt.minus({ days: dt.weekday - 1 }).startOf("day");
  return monday.toISODate()!;
}

function isConfirmed(row: RuleReservation): boolean {
  const status = String(row.status ?? "confirmed").trim().toLowerCase();
  return status !== "cancelled";
}

function isQuotaConsumedCancel(row: RuleReservation): boolean {
  const status = String(row.status ?? "").trim().toLowerCase();
  return status === "cancelled" && Boolean(row.quota_consumed);
}

/** お金を払った当日枠と、来店なしの取り直しはプランの回数に足さない。 */
export function countsTowardPlanQuota(row: RuleReservation): boolean {
  if (Number(row.same_day_fee_yen ?? 0) > 0) return false;
  if (String(row.same_day_swap_of ?? "").trim()) return false;
  return true;
}

export function visibleReservations(
  reservations: RuleReservation[],
  excludeReservationId?: string
): RuleReservation[] {
  if (!excludeReservationId) return reservations;
  return reservations.filter((r) => String(r.id ?? "") !== String(excludeReservationId));
}

export function usesCrossStoreOrOnline(rows: Array<Pick<RuleReservation, "store_id" | "session_type">>): boolean {
  const storeIds = new Set<string>();
  let hasOnline = false;
  for (const row of rows) {
    if (isOnlineSession(row.session_type)) {
      hasOnline = true;
      continue;
    }
    const storeId = String(row.store_id ?? "").trim();
    if (storeId) storeIds.add(storeId);
  }
  return storeIds.size > 1 || (hasOnline && storeIds.size >= 1);
}

function komaOnLocalDate(rows: RuleReservation[], ymd: string, zone: string): number {
  let total = 0;
  for (const row of rows) {
    if (!isConfirmed(row)) continue;
    if (toDt(row.start_at, zone).toISODate() !== ymd) continue;
    total += komaForRange(row.start_at, row.end_at, zone);
  }
  return total;
}

function komaInWeek(rows: RuleReservation[], weekStart: string, zone: string): number {
  let total = 0;
  for (const row of rows) {
    if (!isConfirmed(row)) continue;
    if (weekStartYmd(row.start_at, zone) !== weekStart) continue;
    total += komaForRange(row.start_at, row.end_at, zone);
  }
  return total;
}

export function parseJoinedAtYmd(raw: string | null | undefined): string | null {
  const ymd = String(raw ?? "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const dt = DateTime.fromISO(ymd, { zone: BOOKING_RULES_ZONE });
  return dt.isValid ? ymd : null;
}

function cycleAnchorDay(joinedAtYmd: string | null | undefined): number {
  const ymd = parseJoinedAtYmd(joinedAtYmd);
  if (!ymd) return 1;
  return DateTime.fromISO(ymd, { zone: BOOKING_RULES_ZONE }).day;
}

function dateOnOrClamped(year: number, month: number, day: number, zone: string): DateTime {
  const dt = DateTime.fromObject({ year, month, day }, { zone });
  if (dt.isValid) return dt.startOf("day");
  return DateTime.fromObject({ year, month, day: 1 }, { zone }).endOf("month").startOf("day");
}

/** 入会日起点の1ヶ月周期。入会日なしは毎月1日〜翌月1日（暦月）。 */
export function membershipCycleContaining(params: {
  joinedAtYmd?: string | null;
  atIso: string;
  zone?: string;
}): MembershipCycle {
  const zone = params.zone ?? BOOKING_RULES_ZONE;
  const at = toDt(params.atIso, zone).startOf("day");
  const day = cycleAnchorDay(params.joinedAtYmd);
  let start = dateOnOrClamped(at.year, at.month, day, zone);
  if (at < start) {
    const prev = at.minus({ months: 1 });
    start = dateOnOrClamped(prev.year, prev.month, day, zone);
  }
  const next = start.plus({ months: 1 });
  const end = dateOnOrClamped(next.year, next.month, day, zone);
  return { startYmd: start.toISODate()!, endExclusiveYmd: end.toISODate()! };
}

function komaInCycle(
  rows: RuleReservation[],
  cycle: MembershipCycle,
  zone: string,
  includeConsumedCancels: boolean
): number {
  const start = DateTime.fromISO(cycle.startYmd, { zone }).startOf("day");
  const end = DateTime.fromISO(cycle.endExclusiveYmd, { zone }).startOf("day");
  let total = 0;
  for (const row of rows) {
    const counts = isConfirmed(row) || (includeConsumedCancels && isQuotaConsumedCancel(row));
    if (!counts) continue;
    if (isConfirmed(row) && !countsTowardPlanQuota(row)) continue;
    const at = toDt(row.start_at, zone);
    if (at < start || at >= end) continue;
    total += komaForRange(row.start_at, row.end_at, zone);
  }
  return total;
}

function holdKoma(rows: RuleReservation[], nowIso: string, zone: string): number {
  const now = toDt(nowIso, zone);
  let total = 0;
  for (const row of rows) {
    if (!isConfirmed(row)) continue;
    if (!countsTowardPlanQuota(row)) continue;
    if (toDt(row.start_at, zone).toMillis() <= now.toMillis()) continue;
    total += komaForRange(row.start_at, row.end_at, zone);
  }
  return total;
}

export function isLateCancelForQuota(params: {
  nowIso: string;
  startAtIso: string;
  zone?: string;
}): boolean {
  const zone = params.zone ?? BOOKING_RULES_ZONE;
  const now = toDt(params.nowIso, zone);
  const start = toDt(params.startAtIso, zone);
  if (!now.isValid || !start.isValid) return false;
  if (now.toISODate() !== start.toISODate()) return false;
  return now.toMillis() >= start.minus({ hours: 2 }).toMillis();
}

export function summarizeMemberBookingState(params: {
  plan: MembershipPlan | null;
  ticketKoma: number;
  reservations: RuleReservation[];
  blockedDates: string[];
  nowIso: string;
  zone?: string;
  joinedAtYmd?: string | null;
}): MemberBookingSnapshot {
  const zone = params.zone ?? BOOKING_RULES_ZONE;
  const limits = params.plan ? limitsForMembershipPlan(params.plan) : null;
  const rows = params.reservations;
  const cycle =
    limits?.monthlyMaxKoma != null
      ? membershipCycleContaining({ joinedAtYmd: params.joinedAtYmd, atIso: params.nowIso, zone })
      : null;
  const nextCycle = cycle
    ? membershipCycleContaining({
        joinedAtYmd: params.joinedAtYmd,
        atIso: DateTime.fromISO(cycle.endExclusiveYmd, { zone }).toUTC().toISO()!,
        zone,
      })
    : null;
  return {
    plan: params.plan,
    ticketKoma: Math.max(0, params.ticketKoma),
    holdKoma: holdKoma(rows, params.nowIso, zone),
    maxHoldKoma: limits?.maxHoldKoma ?? null,
    dailyKomaToday: komaOnLocalDate(rows, toDt(params.nowIso, zone).toISODate()!, zone),
    maxDailyKoma: limits?.maxDailyKoma ?? null,
    weekKoma: komaInWeek(rows, weekStartYmd(params.nowIso, zone), zone),
    weeklyMaxKoma: limits?.weeklyMaxKoma ?? null,
    mixThisWeek: usesCrossStoreOrOnline(
      rows.filter((r) => isConfirmed(r) && weekStartYmd(r.start_at, zone) === weekStartYmd(params.nowIso, zone))
    ),
    monthKoma: cycle ? komaInCycle(rows, cycle, zone, true) : 0,
    nextMonthKoma: nextCycle ? komaInCycle(rows, nextCycle, zone, true) : 0,
    monthlyMaxKoma: limits?.monthlyMaxKoma ?? null,
    monthCycleStartYmd: cycle?.startYmd ?? null,
    monthCycleEndExclusiveYmd: cycle?.endExclusiveYmd ?? null,
    blockedDates: [...params.blockedDates].sort(),
  };
}

/** 上限を超えている分。すでに超えていても、今回のコマ数より多くは請求しない。 */
function ticketsForOverflow(used: number, adding: number, cap: number): number {
  const over = used + adding - cap;
  if (over <= 0) return 0;
  return Math.min(adding, over);
}

/** いま追加で取れるコマ数。月4/8/20・今月10はチケットでも上限を超えない。未設定は制限なし。 */
export function remainingBookableKoma(snap: MemberBookingSnapshot): number | null {
  if (!snap.plan || snap.maxHoldKoma == null) return null;
  const tickets = Math.max(0, snap.ticketKoma);
  if (snap.plan === "ticket") {
    const holdLeft = Math.max(0, snap.maxHoldKoma - snap.holdKoma);
    return Math.min(holdLeft, tickets);
  }
  if (usesMonthScopedQuota(snap.plan) && snap.monthlyMaxKoma != null) {
    const monthLeft = Math.max(0, snap.monthlyMaxKoma - snap.monthKoma);
    const nextMonthKoma = Math.max(0, snap.nextMonthKoma ?? 0);
    const nextMonthLeft = Math.max(0, snap.monthlyMaxKoma - nextMonthKoma);
    // 翌月の予約が始まっているか、今月分を使い切っているときは翌月分も足す
    const includeNextMonth = nextMonthKoma > 0 || monthLeft === 0;
    const planLeft = monthLeft + (includeNextMonth ? nextMonthLeft : 0);
    if (isHardMonthlyCapPlan(snap.plan)) return planLeft;
    return planLeft + tickets;
  }
  const holdLeft = Math.max(0, snap.maxHoldKoma - snap.holdKoma);
  const monthLeft =
    snap.monthlyMaxKoma == null
      ? Number.POSITIVE_INFINITY
      : Math.max(0, snap.monthlyMaxKoma - snap.monthKoma);
  const planLeft = Math.min(holdLeft, monthLeft);
  if (isHardMonthlyCapPlan(snap.plan)) return planLeft;
  return planLeft + tickets;
}

export function evaluateMemberBooking(input: BookingRuleInput): BookingRuleResult {
  const zone = input.zone ?? BOOKING_RULES_ZONE;
  const candidateYmd = toDt(input.candidate.start_at, zone).toISODate();
  if (candidateYmd && input.blockedDates.includes(candidateYmd)) {
    return blocked("staff_date_block", input.plan);
  }

  const plan = input.plan;
  if (!plan) return allowed();

  const rows = visibleReservations(input.reservations, input.excludeReservationId);

  const limits: MemberPlanLimits = limitsForMembershipPlan(plan);
  const newKoma = komaForRange(input.candidate.start_at, input.candidate.end_at, zone);
  const tickets = Math.max(0, Math.floor(input.ticketKoma));
  let ticketsNeeded = 0;

  if (limits.maxDailyKoma != null && candidateYmd) {
    const daily = komaOnLocalDate(rows, candidateYmd, zone);
    if (daily + newKoma > limits.maxDailyKoma) {
      // 30分受け放題は、チケットで同じ日を60分（2コマ）まで伸ばせる
      const dayCapWithTicket = plan === "unlimited_30" ? 2 : limits.maxDailyKoma;
      if (daily + newKoma > dayCapWithTicket) {
        return blocked("daily_limit", plan);
      }
      ticketsNeeded = Math.max(ticketsNeeded, daily + newKoma - limits.maxDailyKoma);
    }
  }

  if (input.sameDayExtra) return allowed(0);

  const nextRows = [...rows, { ...input.candidate, status: "confirmed" }];
  const weekStart = weekStartYmd(input.candidate.start_at, zone);
  const weekRows = nextRows.filter(
    (r) => isConfirmed(r) && weekStartYmd(r.start_at, zone) === weekStart
  );
  const mix = usesCrossStoreOrOnline(weekRows);

  if (limits.requiresTickets) {
    ticketsNeeded = newKoma;
  }

  const enforceHold = !usesMonthScopedQuota(plan);
  const currentHold = enforceHold ? holdKoma(rows, input.nowIso, zone) : 0;
  const holdOverflow = enforceHold && currentHold + newKoma > limits.maxHoldKoma;
  const cycle =
    limits.monthlyMaxKoma != null
      ? membershipCycleContaining({
          joinedAtYmd: input.joinedAtYmd,
          atIso: input.candidate.start_at,
          zone,
        })
      : null;
  const monthly = cycle ? komaInCycle(rows, cycle, zone, true) : 0;
  const monthlyOverflow = limits.monthlyMaxKoma != null && monthly + newKoma > limits.monthlyMaxKoma;
  const hardMonthCap = isHardMonthlyCapPlan(plan);

  if (hardMonthCap && (holdOverflow || monthlyOverflow)) {
    return blocked("quota", plan);
  }

  if (holdOverflow) {
    ticketsNeeded = Math.max(ticketsNeeded, ticketsForOverflow(currentHold, newKoma, limits.maxHoldKoma));
  }

  if (monthlyOverflow && limits.monthlyMaxKoma != null) {
    ticketsNeeded = Math.max(
      ticketsNeeded,
      ticketsForOverflow(monthly, newKoma, limits.monthlyMaxKoma)
    );
  }

  if (mix) {
    const weekly = komaInWeek(rows, weekStart, zone);
    if (weekly + newKoma > limits.weeklyMaxKoma) {
      return blocked("weekly_mix", plan);
    }
  }

  if (ticketsNeeded > tickets) {
    return blocked(limits.requiresTickets ? "tickets" : "quota", plan);
  }

  if (ticketsNeeded > 0 && !limits.requiresTickets && !input.confirmTicketUse) {
    return {
      ok: false,
      ticketsToConsume: ticketsNeeded,
      reason: "confirm_ticket",
      offerPlanConversion: null,
    };
  }

  return allowed(ticketsNeeded);
}

/** カレンダーの×はスタッフ指定日だけ。保持上限は空きを出したまま、予約確定時に案内する。 */
export function isDateUnavailableForMember(params: {
  plan: MembershipPlan | null;
  ticketKoma: number;
  reservations: RuleReservation[];
  blockedDates: string[];
  ymd: string;
  storeId: string;
  sessionType?: string | null;
  nowIso: string;
  zone?: string;
  excludeReservationId?: string;
  joinedAtYmd?: string | null;
}): boolean {
  return params.blockedDates.includes(params.ymd);
}
