import { createClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";
import timezone from "dayjs/plugin/timezone";
import { z } from "zod";
import type { Database } from "@/types/database";
import type { SupabaseClient } from "@supabase/supabase-js";
import { jsonResponse } from "../_cors";
import { effectiveBookingCapacity } from "@/lib/bookingStoreCapacity";
import { isBookingClosedDate } from "@/lib/bookingClosedDates";
import { sendBookingConfirmation } from "@/lib/email";
import { linePushTokenForMember, normalizeLineChannelKey } from "@/lib/lineChannel";
import { lineMessageWithReservationDetails } from "@/lib/lineReservationMessage";
import { canBookOrLogin, pickBookableMember } from "@/lib/memberMembershipStatus";
import { isMealPersonalStandaloneAccount } from "@/lib/memberMealPersonalRollout";
import { consumeMealSessionTicket, readMealSessionTickets, restoreMealSessionTicket } from "@/lib/mealSessionTicket";
import { isMissingBookingVisibilityColumn } from "@/lib/inviteShiftBooking";
import { getMemberIdFromCookie } from "@/app/api/member/_cookies";
import {
  evaluateMemberBooking,
  memberBookingBlockedMessage,
} from "@/lib/booking/memberBookingRules";
import {
  applyTicketDelta,
  evaluateLoadedMemberBooking,
  loadMemberBookingRuleContext,
} from "@/lib/booking/memberBookingRulesDb";
import { bookingStopCountQueryRange, summarizeBookingStopCounts } from "@/lib/booking/bookingStopGlance";
import { isOctoberEarlyAccessCode, isOctoberEarlyAccessDate } from "@/lib/booking/octoberEarlyAccess";
import { novemberBookingOpenForMember, shouldIncludeNovemberDrafts } from "@/lib/booking/novemberEarlyAccess";
import { decemberBookingOpenForMember, shouldIncludeDecemberDrafts } from "@/lib/booking/decemberEarlyAccess";
import { januaryBookingOpenForMember, shouldIncludeJanuaryDrafts } from "@/lib/booking/januaryEarlyAccess";
import { fetchPreSessionHearingByReservationIds } from "@/lib/preSessionSurveyForKarte";

dayjs.extend(utc);
dayjs.extend(timezone);

function parseHHMMToParts(v: string): { h: number; m: number } | null {
  const s = String(v ?? "").trim();
  if (!/^\d{2}:\d{2}$/u.test(s)) return null;
  const h = Number(s.slice(0, 2));
  const m = Number(s.slice(3, 5));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return { h, m };
}

function isPastBookingCutoff(params: { zone: string; bookingYmd: string; cutoffHHMM: string }): boolean {
  const { zone, bookingYmd, cutoffHHMM } = params;
  const t = parseHHMMToParts(cutoffHHMM) ?? { h: 22, m: 0 };
  const cutoff = DateTime.fromISO(`${bookingYmd}T${String(t.h).padStart(2, "0")}:${String(t.m).padStart(2, "0")}:00`, { zone })
    .minus({ days: 1 });
  const now = DateTime.now().setZone(zone);
  return now.toMillis() > cutoff.toMillis();
}

async function pushLineMessage(params: { to: string; text: string; token: string | null; debug?: any }) {
  const { to, text, token, debug } = params;
  if (!token) {
    console.error("LINE access token is not set", debug ?? {});
    return;
  }
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      to,
      messages: [{ type: "text", text }],
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    console.error("LINE push failed", { status: res.status, body: t, debug });
  }
}

function parseTimeToMinutesLoose(t: string): number {
  const s = String(t ?? "").trim();
  if (!s) return NaN;
  // "HH:mm" or "HH:mm:ss"
  const hh = s.slice(0, 2);
  const mm = s.slice(3, 5);
  const h = Number(hh);
  const m = Number(mm);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return NaN;
  return h * 60 + m;
}

async function trainerCandidatesForSlot(params: {
  supabase: SupabaseClient<Database>;
  store_id: string;
  start_at: string;
  end_at: string;
}): Promise<string[]> {
  const { supabase, store_id, start_at, end_at } = params;
  const start = dayjs(start_at).tz("Asia/Tokyo");
  const end = dayjs(end_at).tz("Asia/Tokyo");
  const dateYmd = start.format("YYYY-MM-DD");
  const startMin = start.hour() * 60 + start.minute();
  const endMin = end.hour() * 60 + end.minute();
  if (!dateYmd || !Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) return [];

  let shifts: Array<{ trainer_id: string; start_min: number; end_min: number; is_break?: boolean | null }> = [];
  try {
    shifts = await fetchShiftsForCapacityCheck({ supabase, store_id, dateYmd });
  } catch {
    return [];
  }

  const candidateIds = Array.from(
    new Set(
      shifts
        .filter((s) => !s.is_break && s.start_min <= startMin && s.end_min >= endMin)
        .map((s) => s.trainer_id)
    )
  );
  if (candidateIds.length === 0) return [];

  const { data: trainers, error } = await (supabase as any)
    .from("trainers")
    .select("id, display_name")
    .in("id", candidateIds);
  if (error) return [];
  const nameById = new Map((trainers ?? []).map((t: any) => [t.id, t.display_name]));
  return candidateIds.map((id) => String(nameById.get(id) ?? "")).filter(Boolean);
}

async function fetchShiftsForCapacityCheck(params: {
  supabase: SupabaseClient<Database>;
  store_id: string;
  dateYmd: string;
  /** 10月先行会員だけ、下書きシフトも容量に含める */
  includeOctoberDraft?: boolean;
  /** 11月の公開ルールを満たす会員だけ、東京4店舗の下書きも容量に含める */
  includeNovemberDraft?: boolean;
  /** 12月の先行公開を満たす会員だけ、東京4店舗の下書きも容量に含める */
  includeDecemberDraft?: boolean;
  /** 1月の先行公開を満たす会員だけ、東京4店舗の下書きも容量に含める */
  includeJanuaryDraft?: boolean;
}): Promise<
  Array<{ trainer_id: string; start_min: number; end_min: number; is_break?: boolean | null }>
> {
  const { supabase, store_id, dateYmd, includeOctoberDraft, includeNovemberDraft, includeDecemberDraft, includeJanuaryDraft } = params;
  // shift_date が date 型 or timestamp 系どちらでも動くように
  // まず date 文字列で一致（date型に強い）→ 0件なら timestamp 範囲（timestamp型に強い）へフォールバック
  const dayStartTs = `${dateYmd}T00:00:00`;
  const dayEndTs = `${dateYmd}T23:59:59`;

  // schema A: shift_date / start_local / end_local
  const selectA = "trainer_id, start_local, end_local, is_break, status, booking_visibility";
  const selectANoVis = "trainer_id, start_local, end_local, is_break, status";
  let qAeq = await (supabase as any)
    .from("trainer_shifts")
    .select(selectA)
    .eq("store_id", store_id)
    .eq("shift_date", dateYmd)
    .neq("status", "draft");
  if (qAeq?.error && isMissingBookingVisibilityColumn(qAeq.error)) {
    qAeq = await (supabase as any)
      .from("trainer_shifts")
      .select(selectANoVis)
      .eq("store_id", store_id)
      .eq("shift_date", dateYmd)
      .neq("status", "draft");
  }

  let rows: any[] = [];
  let useSchemaB = false;
  let schemaAFailed = false;
  if (qAeq?.error) {
    // カラムがない/型が違う等
    useSchemaB = true;
    schemaAFailed = true;
  } else {
    rows = qAeq.data ?? [];
    // A が空（または時刻が全部取れない）場合は B も試す
    const hasAnyTimeA = rows.some((r) => (r as any)?.start_local && (r as any)?.end_local);
    if (!hasAnyTimeA) {
      // timestamp型の可能性があるので範囲検索も試す
      const qArange = await (supabase as any)
        .from("trainer_shifts")
        .select("trainer_id, start_local, end_local, is_break, status, booking_visibility")
        .eq("store_id", store_id)
        .gte("shift_date", dayStartTs)
        .lt("shift_date", dayEndTs)
        .neq("status", "draft");
      if (!qArange?.error) {
        const rows2 = qArange.data ?? [];
        const hasAnyTimeA2 = rows2.some((r: any) => (r as any)?.start_local && (r as any)?.end_local);
        if (hasAnyTimeA2) rows = rows2;
      }
      // それでも無ければ B を試す
      useSchemaB = true;
    }
  }

  // schema B: date / start_time / end_time
  if (useSchemaB) {
    const qBeq = await (supabase as any)
      .from("trainer_shifts")
      .select("trainer_id, start_time, end_time, is_break, status")
      .eq("store_id", store_id)
      .eq("date", dateYmd)
      .neq("status", "draft");
    if (qBeq?.error) {
      // 10月先行は公開シフトが0件。schema A は成功しているので、無い列のエラーでは落とさない
      if (schemaAFailed) throw qBeq.error;
    } else {
      rows = qBeq.data ?? [];
      const hasAnyTimeB = rows.some((r) => (r as any)?.start_time && (r as any)?.end_time);
      if (!hasAnyTimeB) {
        const qBrange = await (supabase as any)
          .from("trainer_shifts")
          .select("trainer_id, start_time, end_time, is_break, status")
          .eq("store_id", store_id)
          .gte("date", dayStartTs)
          .lt("date", dayEndTs)
          .neq("status", "draft");
        if (!qBrange?.error) rows = qBrange.data ?? [];
      }
    }
  }

  if (includeOctoberDraft || includeNovemberDraft || includeDecemberDraft || includeJanuaryDraft) {
    let draftQ = await (supabase as any)
      .from("trainer_shifts")
      .select("trainer_id, start_local, end_local, is_break, status, booking_visibility")
      .eq("store_id", store_id)
      .eq("shift_date", dateYmd)
      .eq("status", "draft");
    if (draftQ?.error && isMissingBookingVisibilityColumn(draftQ.error)) {
      draftQ = await (supabase as any)
        .from("trainer_shifts")
        .select("trainer_id, start_local, end_local, is_break, status")
        .eq("store_id", store_id)
        .eq("shift_date", dateYmd)
        .eq("status", "draft");
    }
    if (!draftQ?.error) {
      rows = rows.concat(draftQ.data ?? []);
    }
  }

  return (rows ?? [])
    .filter((r) => String((r as any).booking_visibility ?? "public") !== "invite")
    .map((r) => {
      const startRaw = r.start_local ?? r.start_time ?? "";
      const endRaw = r.end_local ?? r.end_time ?? "";
      const start_min = parseTimeToMinutesLoose(String(startRaw));
      const end_min = parseTimeToMinutesLoose(String(endRaw));
      return {
        trainer_id: String(r.trainer_id ?? ""),
        start_min,
        end_min,
        is_break: (r as any).is_break ?? null,
      };
    })
    .filter((r) => r.trainer_id && Number.isFinite(r.start_min) && Number.isFinite(r.end_min) && r.end_min > r.start_min);
}
const bodySchema = z.object({
  store_id: z.string().uuid("store_id は有効なUUIDである必要があります"),
  trainer_id: z.string().uuid("trainer_id は有効なUUIDである必要があります").optional(),
  email: z.string().min(1, "email は必須です").email("メールアドレスの形式が不正です"),
  start_at: z.string().min(1, "start_at は必須です"),
  end_at: z.string().min(1, "end_at は必須です"),
  session_type: z.enum(["store", "online"]).optional().default("store"),
  convert_to_plan: z.enum(["monthly_10", "monthly_20"]).optional(),
  convert_to_monthly_10: z.boolean().optional(),
  use_ticket: z.boolean().optional(),
});

const getQuerySchema = z.object({
  trainer_id: z.string().uuid("trainer_id は有効なUUIDである必要があります").optional(),
  member_id: z.string().uuid("member_id は有効なUUIDである必要があります").optional(),
  store_id: z.string().uuid("store_id は有効なUUIDである必要があります").optional(),
  month: z.string().regex(/^\d{4}-\d{2}$/u, "month は YYYY-MM 形式である必要があります").optional(),
  /** 単日フィルタ（YYYY-MM-DD）。指定時は month より優先 */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "date は YYYY-MM-DD 形式である必要があります").optional(),
  /**
   * 未割当予約のトレーナー候補を付与するか。
   * 既定は false（カレンダー月次一覧の N+1 を避ける）。日付詳細など必要なときだけ true。
   */
  include_candidates: z
    .union([z.literal("0"), z.literal("1"), z.literal("true"), z.literal("false")])
    .optional()
    .transform((v) => v === "1" || v === "true"),
  /** 会員カルテ用。指定会員のキャンセル済み予約も返す */
  include_cancelled: z
    .union([z.literal("0"), z.literal("1"), z.literal("true"), z.literal("false")])
    .optional()
    .transform((v) => v === "1" || v === "true"),
});

async function loadMembersForReservationList(supabase: SupabaseClient<Database>, memberIds: string[]) {
  if (memberIds.length === 0) return { data: [] as any[], error: null };
  const first = await (supabase as any)
    .from("members")
    .select("id, member_code, name, booking_stop_proposed")
    .in("id", memberIds);
  if (first.error && /booking_stop_proposed|does not exist|schema cache/i.test(String(first.error.message ?? ""))) {
    return (supabase as any).from("members").select("id, member_code, name").in("id", memberIds);
  }
  return first;
}

/** reservations はスカラーのみ取得し、店舗・トレーナー・会員名は別クエリで付与（PostgREST の embed 関係エラーを避ける） */
async function enrichReservationRowsFromScalars(
  supabase: SupabaseClient<Database>,
  rows: Array<{
    id: string;
    start_at: string;
    end_at: string;
    session_type?: string | null;
    trainer_id: string | null;
    member_id: string | null;
    guest_name?: string | null;
    blocks_capacity?: boolean | null;
    store_id: string;
    status: string;
    created_at: string;
    notes?: string | null;
    updated_at?: string | null;
  }>
) {
  const storeIds = Array.from(new Set(rows.map((r) => r.store_id).filter(Boolean)));
  const trainerIds = Array.from(new Set(rows.map((r) => r.trainer_id).filter(Boolean))) as string[];
  const memberIds = Array.from(new Set(rows.map((r) => r.member_id).filter(Boolean))) as string[];

  const todayYmd = DateTime.now().setZone("Asia/Tokyo").toISODate() ?? "";
  const countRange = bookingStopCountQueryRange(todayYmd);
  const [storesRes, trainersRes, membersRes, blocksRes, countRes] = await Promise.all([
    storeIds.length
      ? (supabase as any).from("stores").select("id, name").in("id", storeIds)
      : Promise.resolve({ data: [] as any[], error: null }),
    trainerIds.length
      ? (supabase as any).from("trainers").select("id, display_name").in("id", trainerIds)
      : Promise.resolve({ data: [] as any[], error: null }),
    loadMembersForReservationList(supabase, memberIds),
    memberIds.length
      ? (supabase as any)
          .from("member_booking_date_blocks")
          .select("member_id, blocked_date")
          .in("member_id", memberIds)
          .gte("blocked_date", todayYmd)
      : Promise.resolve({ data: [] as any[], error: null }),
    memberIds.length
      ? (supabase as any)
          .from("reservations")
          .select("member_id, start_at, end_at, status")
          .in("member_id", memberIds)
          .neq("status", "cancelled")
          .gte("start_at", countRange.queryStartIso)
          .lt("start_at", countRange.queryEndIso)
      : Promise.resolve({ data: [] as any[], error: null }),
  ]);

  const storeById = new Map<string, string>((storesRes.data ?? []).map((s: any) => [s.id, String(s.name ?? "")]));
  const trainerById = new Map<string, string>((trainersRes.data ?? []).map((t: any) => [t.id, String(t.display_name ?? "")]));
  const memberById = new Map<string, { member_code: string; name: string; booking_stop_proposed: boolean }>(
    (membersRes.data ?? []).map((m: any) => [
      m.id,
      {
        member_code: String(m.member_code ?? ""),
        name: String(m.name ?? ""),
        booking_stop_proposed: Boolean(m.booking_stop_proposed),
      },
    ])
  );
  const countsByMember = new Map<string, { lastMonthVisits: number; firstWeekKoma: number }>();
  if (!countRes.error) {
    const byMember = new Map<string, Array<{ start_at: string; end_at: string; status?: string | null }>>();
    for (const row of countRes.data ?? []) {
      const memberId = String(row.member_id ?? "");
      if (!memberId) continue;
      const list = byMember.get(memberId) ?? [];
      list.push(row);
      byMember.set(memberId, list);
    }
    for (const [memberId, list] of byMember) {
      countsByMember.set(memberId, summarizeBookingStopCounts({ reservations: list, todayYmd }));
    }
  }
  const stopDatesByMember = new Map<string, string[]>();
  if (!blocksRes.error) {
    for (const row of blocksRes.data ?? []) {
      const memberId = String(row.member_id ?? "");
      const ymd = String(row.blocked_date ?? "").slice(0, 10);
      if (!memberId || !ymd) continue;
      const list = stopDatesByMember.get(memberId) ?? [];
      list.push(ymd);
      stopDatesByMember.set(memberId, list);
    }
  }

  return rows.map((r) => {
    const mem = r.member_id ? memberById.get(r.member_id) : undefined;
    return {
      id: r.id,
      store_id: r.store_id,
      trainer_id: r.trainer_id,
      member_id: r.member_id,
      guest_name: r.guest_name ?? null,
      blocks_capacity: r.blocks_capacity ?? true,
      start_at: r.start_at,
      end_at: r.end_at,
      session_type: r.session_type ?? "store",
      status: r.status,
      created_at: r.created_at,
      notes: r.notes ?? null,
      updated_at: r.updated_at ?? null,
      store_name: storeById.get(r.store_id) ?? "",
      trainer_name: r.trainer_id ? trainerById.get(r.trainer_id) ?? "" : "",
      member_code: mem?.member_code ?? "",
      member_name: mem?.name ?? "",
      booking_stop_proposed: mem?.booking_stop_proposed ?? false,
      booking_stop_dates: r.member_id ? stopDatesByMember.get(r.member_id) ?? [] : [],
      booking_stop_last_month_visits: r.member_id ? countsByMember.get(r.member_id)?.lastMonthVisits ?? 0 : 0,
      booking_stop_first_week_koma: r.member_id ? countsByMember.get(r.member_id)?.firstWeekKoma ?? 0 : 0,
      member: mem && r.member_id ? { id: r.member_id, name: mem.name } : null,
    };
  });
}

function createServiceSupabase(): SupabaseClient<Database> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_URL または SUPABASE_SERVICE_ROLE_KEY が未設定です。"
    );
  }
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export async function OPTIONS() {
  return jsonResponse({}, 200);
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const parsed = getQuerySchema.safeParse({
      trainer_id: url.searchParams.get("trainer_id") ?? undefined,
      member_id: url.searchParams.get("member_id") ?? undefined,
      store_id: url.searchParams.get("store_id") ?? undefined,
      month: url.searchParams.get("month") ?? undefined,
      date: url.searchParams.get("date") ?? undefined,
      include_candidates: url.searchParams.get("include_candidates") ?? undefined,
      include_cancelled: url.searchParams.get("include_cancelled") ?? undefined,
    });
    if (!parsed.success) {
      return jsonResponse({ error: "クエリが不正です", detail: parsed.error.flatten() }, 400);
    }
    const { trainer_id, member_id, store_id, month, date, include_candidates: includeCandidates } = parsed.data;
    const includeCancelled = Boolean(parsed.data.include_cancelled) && Boolean(member_id);
    let supabase: SupabaseClient<Database>;
    try {
      supabase = createServiceSupabase();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return jsonResponse({ error: "サーバー設定エラー", detail: message }, 500);
    }
    const zone = "Asia/Tokyo";
    let start: DateTime;
    let end: DateTime;
    if (date) {
      start = DateTime.fromISO(date, { zone }).startOf("day");
      end = start.plus({ days: 1 });
    } else {
      const monthKey = month ?? DateTime.now().setZone(zone).toFormat("yyyy-MM");
      start = DateTime.fromISO(`${monthKey}-01`, { zone }).startOf("month");
      end = start.plus({ months: 1 });
    }

    const selectFlatExtended =
      "id, start_at, end_at, session_type, trainer_id, member_id, guest_name, blocks_capacity, store_id, status, created_at";
    const selectFlatLegacy =
      "id, start_at, end_at, session_type, trainer_id, member_id, store_id, status, created_at";
    const selectWithCancelMeta = `${selectFlatExtended}, notes, updated_at`;

    const runList = async (selectStr: string, withCancelled = false) => {
      let q = (supabase as any)
        .from("reservations")
        .select(selectStr)
        .gte("start_at", start.toUTC().toISO()!)
        .lt("start_at", end.toUTC().toISO()!)
        .order("start_at", { ascending: true });
      if (!withCancelled) q = q.neq("status", "cancelled");
      if (trainer_id) q = q.eq("trainer_id", trainer_id);
      if (member_id) q = q.eq("member_id", member_id);
      if (store_id) q = q.eq("store_id", store_id);
      return q;
    };

    let first = await runList(includeCancelled ? selectWithCancelMeta : selectFlatExtended, includeCancelled);
    let data = first.data;
    let error = first.error;
    if (includeCancelled && error && /notes|updated_at|column|schema cache/i.test(String(error.message ?? ""))) {
      const retry = await runList(selectFlatExtended, true);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      const msg = String(error.message ?? "");
      const retryAsLegacy =
        /does not exist/i.test(msg) ||
        /guest_name|blocks_capacity/i.test(msg) ||
        (/column/i.test(msg) && (/unknown|schema/i.test(msg) || /PGRST/i.test(msg)));
      if (retryAsLegacy) {
        const second = await runList(selectFlatLegacy, includeCancelled);
        data = second.data;
        error = second.error;
      }
    }

    if (error) {
      return jsonResponse({ error: "予約一覧の取得に失敗しました", detail: error.message }, 500);
    }

    const rows = (data ?? []) as Array<{
      id: string;
      start_at: string;
      end_at: string;
      session_type?: string | null;
      trainer_id: string | null;
      member_id: string | null;
      guest_name?: string | null;
      blocks_capacity?: boolean | null;
      store_id: string;
      status: string;
      created_at: string;
    }>;
    const enrichedBase = await enrichReservationRowsFromScalars(supabase, rows);
    const hearingByReservation = await fetchPreSessionHearingByReservationIds(
      supabase,
      enrichedBase.map((r) => r.id)
    );
    const withHearing = enrichedBase.map((r) => {
      const hearing = hearingByReservation.get(r.id);
      return hearing ? { ...r, pre_session: hearing } : r;
    });

    // カレンダー月次などでは候補計算をスキップ（未割当1件ごとのシフト N+1 を避ける）
    if (!includeCandidates) {
      return jsonResponse({ reservations: withHearing }, 200);
    }

    const enriched = await Promise.all(
      withHearing.map(async (r) => {
        if (r.trainer_id) return r;
        const candidates = await trainerCandidatesForSlot({
          supabase,
          store_id: r.store_id,
          start_at: r.start_at,
          end_at: r.end_at,
        });
        return { ...r, trainer_candidates: candidates };
      })
    );

    return jsonResponse({ reservations: enriched }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return jsonResponse({ error: "予約一覧の取得でエラーが発生しました", detail: message }, 500);
  }
}

/**
 * リクエスト body: { store_id, trainer_id, member_code, start_at, end_at }
 * DBの reservations は member_id 必須のため、member_code から members を引いてから insert します。
 */
export async function POST(request: Request) {
  console.log("① API入った");
  try {
    const raw = await request.json().catch(() => null);
    console.log("② body取得", raw);
    const parsed = bodySchema.safeParse(raw);
    if (!parsed.success) {
      return jsonResponse(
        { error: "リクエストが不正です", detail: parsed.error.flatten() },
        400
      );
    }
    const { store_id, trainer_id: trainerIdInput, email, start_at, end_at, session_type, convert_to_plan, convert_to_monthly_10, use_ticket } =
      parsed.data;
    const requestedConvertPlan = convert_to_plan ?? (convert_to_monthly_10 ? "monthly_10" : undefined);
    const normalizedEmail = email.trim();
    console.log({ store_id, new_start_at: start_at, new_end_at: end_at });
    let supabase: SupabaseClient<Database>;
    try {
      supabase = createServiceSupabase();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return jsonResponse({ error: "サーバー設定エラー", detail: message }, 500);
    }
    let member: Record<string, unknown> | null = null;
    let memberErr: { message: string } | null = null;
    const memberSelectFull =
      "id, member_code, name, email, store_id, is_active, membership_status, line_user_id, line_channel_key";
    const memberSelectNoStatus =
      "id, member_code, name, email, store_id, is_active, line_user_id, line_channel_key";
    const memberSelectSlim = "id, member_code, name, email, store_id, is_active, line_user_id";

    async function fetchMemberById(selectStr: string, memberId: string) {
      return (await (supabase as any).from("members").select(selectStr).eq("id", memberId).maybeSingle()) as {
        data: any | null;
        error: any | null;
      };
    }

    const cookieMemberId = getMemberIdFromCookie();
    if (cookieMemberId) {
      let byId = await fetchMemberById(memberSelectFull, cookieMemberId);
      if (byId.error && /membership_status/i.test(byId.error.message ?? "")) {
        byId = await fetchMemberById(memberSelectNoStatus, cookieMemberId);
      }
      if (byId.error && /line_channel_key/i.test(byId.error.message ?? "")) {
        byId = await fetchMemberById(memberSelectSlim, cookieMemberId);
      }
      if (!byId.error) {
        member = (byId.data ?? null) as Record<string, unknown> | null;
      }
    }

    async function fetchMembersByEmail(selectStr: string) {
      const r = await (supabase as any)
        .from("members")
        .select(selectStr)
        .ilike("email", normalizedEmail)
        .limit(10);
      return r as { data: any[] | null; error: any | null };
    }
    if (!member) {
      const memberFullList = await fetchMembersByEmail(memberSelectFull);
      if (memberFullList.error && /membership_status/i.test(memberFullList.error.message ?? "")) {
        const retry = await fetchMembersByEmail(memberSelectNoStatus);
        memberErr = retry.error;
        member = pickBookableMember(retry.data ?? [], store_id) as Record<string, unknown> | null;
      } else if (memberFullList.error && /line_channel_key/i.test(memberFullList.error.message ?? "")) {
        const memberSlimList = await fetchMembersByEmail(memberSelectSlim);
        memberErr = memberSlimList.error;
        member = pickBookableMember(memberSlimList.data ?? [], store_id) as Record<string, unknown> | null;
      } else {
        memberErr = memberFullList.error;
        member = pickBookableMember(memberFullList.data ?? [], store_id) as Record<string, unknown> | null;
      }
    }
    if (memberErr) {
      return jsonResponse(
        { error: "会員の照会に失敗しました", detail: memberErr.message },
        500
      );
    }
    // 他店舗利用を許可（所属店舗と予約店舗は一致しなくてよい）。入会中・休会・退会いずれも予約可。
    if (!member || !canBookOrLogin({ membershipStatus: member.membership_status as string | null, isActive: member.is_active as boolean })) {
      return jsonResponse({ error: "会員が見つかりません", detail: { email: normalizedEmail } }, 404);
    }
    const memberId = String(member.id);
    const memberCode = String(member.member_code ?? "");
    const mealTicketBooking = isMealPersonalStandaloneAccount(memberCode);
    if (mealTicketBooking && (await readMealSessionTickets(supabase, memberId)) < 1) {
      return jsonResponse({ error: "パーソナルチケットを買うと、1回予約できます" }, 403);
    }

    // 2026年4月の予約は一旦閉じる（UI回避・直叩き回避）
    {
      const bookingYmd = dayjs(start_at).tz("Asia/Tokyo").format("YYYY-MM-DD");
      if (!bookingYmd) return jsonResponse({ error: "start_at の日付解釈に失敗しました" }, 400);
      if (isBookingClosedDate(bookingYmd)) {
        return jsonResponse({ error: "この日付の予約は現在受け付けていません" }, 400);
      }
      const novemberOpen = await novemberBookingOpenForMember({
        supabase,
        storeId: store_id,
        ymd: bookingYmd,
        memberId,
      });
      if (!novemberOpen) {
        return jsonResponse({ error: "11月のご予約はまだ公開前です" }, 400);
      }
      const decemberOpen = await decemberBookingOpenForMember({
        supabase,
        storeId: store_id,
        ymd: bookingYmd,
        memberId,
      });
      if (!decemberOpen) {
        return jsonResponse({ error: "12月のご予約は、11月の利用が8回以下の方から先に開いています" }, 400);
      }
      const januaryOpen = await januaryBookingOpenForMember({
        supabase,
        storeId: store_id,
        ymd: bookingYmd,
        memberId,
      });
      if (!januaryOpen) {
        return jsonResponse({ error: "1月のご予約は、対象の会員様から先に開いています" }, 400);
      }
    }
    // trainer_id は未指定でも予約を成立させる（将来的に管理画面で後から割当）
    // - trainer_id 指定がある場合のみ、そのトレーナーに対してバリデーション/重複チェックを行う
    // - trainer_id 未指定の場合は「シフト（枠の受け皿）があるか」と「同時刻の予約数が容量を超えていないか」だけ確認する
    const trainer_id = trainerIdInput ?? null;
    if (trainer_id) {
      const { data: trainerRow, error: trainerErr } = await supabase
        .from("trainers")
        .select("id, store_id, is_active")
        .eq("id", trainer_id)
        .maybeSingle();
      if (trainerErr) {
        return jsonResponse({ error: "トレーナーの照会に失敗しました", detail: trainerErr.message }, 500);
      }
      if (!trainerRow || !trainerRow.is_active || trainerRow.store_id !== store_id) {
        return jsonResponse({ error: "トレーナーが不正です", detail: { trainer_id } }, 400);
      }
    }

    // trainer 未指定の場合の「シフトベース」判定（容量チェック）
    if (!trainer_id) {
      const { data: storeRow, error: storeErr } = await supabase
        .from("stores")
        .select("id, name, timezone, booking_cutoff_prev_day_time")
        .eq("id", store_id)
        .maybeSingle();
      if (storeErr) {
        return jsonResponse({ error: "店舗の取得に失敗しました", detail: storeErr.message }, 500);
      }
      if (!storeRow) {
        return jsonResponse({ error: "店舗が見つかりません" }, 404);
      }
      const zone = storeRow.timezone?.trim() || "Asia/Tokyo";

      const startMs = DateTime.fromISO(start_at).toMillis();
      const endMs = DateTime.fromISO(end_at).toMillis();
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || !(endMs > startMs)) {
        return jsonResponse({ error: "start_at / end_at が不正です" }, 400);
      }
      // start_at / end_at をJSTに変換（シフトもJST前提のため、比較をJSTに統一）
      const newStart = dayjs(start_at).tz("Asia/Tokyo");
      const newEnd = dayjs(end_at).tz("Asia/Tokyo");

      // デバッグ（絶対入れる）
      console.log("JST変換", {
        raw_start: start_at,
        jst_start: newStart.format(),
        jst_hour: newStart.hour(),
      });

      // 日付もJSTで揃える（UTC基準だと shift_date/date とズレる）
      const targetDate = dayjs(start_at).tz("Asia/Tokyo").format("YYYY-MM-DD");
      console.log("targetDate", targetDate);
      if (!targetDate) {
        return jsonResponse({ error: "start_at の日付解釈に失敗しました" }, 400);
      }

      // 予約締切（前日 HH:MM）チェック
      const cutoff = String((storeRow as any)?.booking_cutoff_prev_day_time ?? "22:00");
      if (isPastBookingCutoff({ zone, bookingYmd: targetDate, cutoffHHMM: cutoff })) {
        return jsonResponse({ error: `この予約は締切（前日${cutoff}）を過ぎています` }, 409);
      }

      const newStartMinutes = newStart.hour() * 60 + newStart.minute();
      const newEndMinutes = newEnd.hour() * 60 + newEnd.minute();
      if (
        !Number.isFinite(newStartMinutes) ||
        !Number.isFinite(newEndMinutes) ||
        newEndMinutes <= newStartMinutes
      ) {
        return jsonResponse({ error: "start_at / end_at の時刻解釈に失敗しました" }, 400);
      }

      let shifts: Array<{ trainer_id: string; start_min: number; end_min: number; is_break?: boolean | null }> = [];
      try {
        // trainers は参照せず、store_id + 日付 のシフトのみで容量を判定する
        shifts = await fetchShiftsForCapacityCheck({
          supabase,
          store_id,
          dateYmd: targetDate,
          includeOctoberDraft:
            isOctoberEarlyAccessDate(targetDate) &&
            isOctoberEarlyAccessCode(String((member as { member_code?: string } | null)?.member_code ?? "")),
          includeNovemberDraft: await shouldIncludeNovemberDrafts({
            supabase,
            storeName: storeRow.name,
            ymdOrMonth: targetDate,
            memberId,
          }),
          includeDecemberDraft: await shouldIncludeDecemberDrafts({
            supabase,
            storeName: storeRow.name,
            ymdOrMonth: targetDate,
            memberId,
          }),
          includeJanuaryDraft: await shouldIncludeJanuaryDrafts({
            supabase,
            storeName: storeRow.name,
            ymdOrMonth: targetDate,
            memberId,
          }),
        });
      } catch (e: any) {
        return jsonResponse(
          { error: "シフトの取得に失敗しました", detail: String(e?.message ?? e) },
          500
        );
      }
      console.log("shift取得結果", {
        store_id,
        targetDate,
        shiftsCount: shifts.length,
        shifts,
      });

      // capacity = その時間帯をカバーできるシフト数（=同時に捌ける人数）
      const availableTrainerSet = new Set<string>();
      for (const s of shifts) {
        if (s.is_break) continue;
        if (s.start_min <= newStartMinutes && s.end_min >= newEndMinutes) {
          availableTrainerSet.add(s.trainer_id);
        }
      }
      const capacity = effectiveBookingCapacity({
        storeName: storeRow.name,
        trainerCount: availableTrainerSet.size,
      });
      if (capacity === 0) {
        return jsonResponse({ error: "この時間は予約できません" }, 409);
      }

      // 既存予約数（枠を潰す予約のみ）を見て、容量を超えるなら不可
      // blocks_capacity 列が無い・型エラー等で第1クエリが失敗したら、列を使わない件数にフォールバック
      async function countOverlappingBlockingCapacity(): Promise<{ count: number | null; error: any }> {
        const run = (onlyBlockingCapacity: boolean) => {
          let q = supabase
            .from("reservations")
            .select("id", { count: "exact", head: true })
            .eq("store_id", store_id)
            .lt("start_at", end_at)
            .gt("end_at", start_at)
            .neq("status", "cancelled");
          if (onlyBlockingCapacity) q = q.eq("blocks_capacity", true);
          return q;
        };
        const primary = await run(true);
        if (!primary.error) return { count: primary.count ?? 0, error: null };
        const fallback = await run(false);
        if (!fallback.error) return { count: fallback.count ?? 0, error: null };
        return { count: null, error: fallback.error ?? primary.error };
      }
      const { count: bookedCount, error: bookedErr } = await countOverlappingBlockingCapacity();
      if (bookedErr) {
        return jsonResponse({ error: "予約状況の確認に失敗しました", detail: bookedErr.message }, 500);
      }
      if ((bookedCount ?? 0) >= capacity) {
        return jsonResponse({ error: "この時間は予約できません" }, 409);
      }
    }

    // 予約重複チェック（insert前に必ず実行）
    // 1) 同一 store_id + trainer_id + 時間帯が重なる予約が存在すれば拒否
    if (trainer_id) {
      const { count, error: dupErr } = await supabase
        .from("reservations")
        .select("id", { count: "exact", head: true })
        .eq("store_id", store_id)
        .eq("trainer_id", trainer_id)
        .lt("start_at", end_at)
        .gt("end_at", start_at)
        .neq("status", "cancelled");
      if (dupErr) {
        return jsonResponse(
          { error: "予約の重複確認に失敗しました", detail: dupErr.message },
          500
        );
      }
      if ((count ?? 0) > 0) {
        return jsonResponse({ error: "この時間は予約できません" }, 409);
      }
    }
    // 2) 同一 member_code + 時間帯が重なる予約が存在すれば拒否
    // reservations には member_code がないため、member_id で二重予約を判定する
    {
      const { count, error: dupErr } = await supabase
        .from("reservations")
        .select("id", { count: "exact", head: true })
        .eq("member_id", memberId)
        .lt("start_at", end_at)
        .gt("end_at", start_at)
        .neq("status", "cancelled");
      if (dupErr) {
        return jsonResponse(
          { error: "予約の重複確認に失敗しました", detail: dupErr.message },
          500
        );
      }
      if ((count ?? 0) > 0) {
        return jsonResponse({ error: "この時間は既に予約されています" }, 409);
      }
    }

    let ticketsToConsume = 0;
    if (!mealTicketBooking) {
      const ctx = await loadMemberBookingRuleContext(supabase, { memberId });
      let verdict = await evaluateLoadedMemberBooking(
        ctx,
        { start_at, end_at, store_id, session_type },
        { confirmTicketUse: Boolean(use_ticket) }
      );
      if (!verdict.ok && verdict.reason === "confirm_ticket") {
        return jsonResponse(
          {
            error: memberBookingBlockedMessage("confirm_ticket"),
            confirm_ticket: true,
            tickets_to_consume: verdict.ticketsToConsume,
          },
          409
        );
      }
      if (!verdict.ok) {
        const loggedInSelf = Boolean(cookieMemberId) && cookieMemberId === memberId;
        const offeredPlan = verdict.offerPlanConversion;
        const canConvert = loggedInSelf && Boolean(offeredPlan);
        if (requestedConvertPlan && canConvert && requestedConvertPlan === offeredPlan) {
          const preview = evaluateMemberBooking({
            plan: offeredPlan,
            ticketKoma: ctx.ticketKoma,
            reservations: ctx.reservations,
            blockedDates: ctx.blockedDates,
            candidate: { start_at, end_at, store_id, session_type },
            nowIso: new Date().toISOString(),
            confirmTicketUse: true,
          });
          if (!preview.ok) {
            return jsonResponse({ error: memberBookingBlockedMessage(preview.reason, offeredPlan) }, 409);
          }
          const upd = await (supabase as any)
            .from("members")
            .update({ membership_plan: offeredPlan, updated_at: new Date().toISOString() })
            .eq("id", memberId);
          if (upd.error) {
            const msg = String(upd.error.message ?? "");
            if (/membership_plan|does not exist|schema cache|check constraint/i.test(msg)) {
              return jsonResponse({ error: memberBookingBlockedMessage(verdict.reason, ctx.plan) }, 409);
            }
            return jsonResponse({ error: "プラン変更に失敗しました", detail: upd.error.message }, 500);
          }
          verdict = preview;
        } else if (canConvert && !requestedConvertPlan) {
          return jsonResponse(
            { error: memberBookingBlockedMessage(verdict.reason, ctx.plan), offer_plan: offeredPlan },
            409
          );
        } else {
          return jsonResponse({ error: memberBookingBlockedMessage(verdict.reason, ctx.plan) }, 409);
        }
      }
      ticketsToConsume = verdict.ticketsToConsume;
    }

    let consumedMealTicket = false;
    if (mealTicketBooking) {
      consumedMealTicket = await consumeMealSessionTicket(supabase, memberId);
      if (!consumedMealTicket) {
        return jsonResponse({ error: "パーソナルチケットを買うと、1回予約できます" }, 403);
      }
    }

    console.log("③ DB前（reservations insert）");
    const insertRow: Database["public"]["Tables"]["reservations"]["Insert"] = {
      store_id,
      member_id: memberId,
      start_at,
      end_at,
      session_type,
      status: "confirmed",
      notes: mealTicketBooking ? "created_from=meal_personal_ticket" : "created_from=member_booking_site",
      blocks_capacity: true,
    };
    (insertRow as any).tickets_consumed = ticketsToConsume;
    if (trainer_id) {
      (insertRow as any).trainer_id = trainer_id;
    } else {
      (insertRow as any).trainer_id = null;
    }
    const selectFull =
      "id, store_id, member_id, trainer_id, guest_name, blocks_capacity, start_at, end_at, session_type, status, notes, created_at, updated_at";
    const selectLegacy = "id, store_id, member_id, trainer_id, start_at, end_at, session_type, status, notes, created_at, updated_at";

    let inserted: any = null;
    let insErr: any = null;
    {
      const first = await supabase.from("reservations").insert(insertRow).select(selectFull).single();
      inserted = first.data;
      insErr = first.error;
      if (insErr) {
        const msg = String(insErr.message ?? "");
        const retryCols =
          /guest_name|blocks_capacity|tickets_consumed|quota_consumed|does not exist|column/i.test(msg) ||
          (/PGRST/i.test(msg) && /column/i.test(msg));
        if (retryCols) {
          const rowMinimal = { ...insertRow } as Record<string, unknown>;
          delete rowMinimal.blocks_capacity;
          delete rowMinimal.guest_name;
          delete rowMinimal.tickets_consumed;
          const second = await supabase.from("reservations").insert(rowMinimal as any).select(selectLegacy).single();
          inserted = second.data;
          insErr = second.error;
        }
      }
    }
    if (insErr) {
      if (consumedMealTicket) await restoreMealSessionTicket(supabase, memberId);
      // partial unique index による二重予約防止（Postgres unique_violation）
      if ((insErr as any)?.code === "23505") {
        return jsonResponse({ error: "既に予約されています" }, 409);
      }
      return jsonResponse(
        { error: "予約の保存に失敗しました", detail: insErr.message },
        500
      );
    }

    if (ticketsToConsume > 0 && inserted?.id) {
      const ticketRes = await applyTicketDelta(supabase, {
        memberId,
        delta: -ticketsToConsume,
        reason: "booking",
        note: "予約消化",
        reservationId: String(inserted.id),
      });
      if (!ticketRes.ok) {
        console.error("ticket consume after booking failed", ticketRes.error);
      }
    }

    // 予約確定後にLINEへ自動送信（line_user_id がある場合のみ）
    try {
      const lineUserId = (member as any)?.line_user_id as string | null | undefined;
      if (lineUserId) {
        const { data: storeRow, error: storeErr } = await supabase
          .from("stores")
          .select("id, name")
          .eq("id", store_id)
          .maybeSingle();
        if (storeErr) {
          console.error("store lookup failed for LINE push", storeErr);
        } else {
          const st = ((inserted as any)?.session_type as string | null | undefined) ?? session_type ?? "store";
          const sessionTypeNormalized: "store" | "online" = st === "online" ? "online" : "store";
          const text = lineMessageWithReservationDetails({
            storeName: storeRow?.name ?? "",
            startAtUtcIso: inserted.start_at,
            endAtUtcIso: inserted.end_at,
            sessionType: sessionTypeNormalized,
          });
          const line = linePushTokenForMember({
            lineChannelKey: normalizeLineChannelKey(member.line_channel_key),
            memberCode,
            fallbackStoreName: storeRow?.name ?? "",
          });
          await pushLineMessage({
            to: lineUserId,
            text,
            token: line.token,
            debug: {
              storeName: storeRow?.name ?? "",
              memberCode: (member as any)?.member_code ?? "",
              lineChannelSource: line.source,
              lineChannelKey: line.channelKey,
              hasToken: Boolean(line.token),
            },
          });
        }
      }
    } catch (e) {
      console.error("LINE push unexpected error", e);
    }

    // 特定会員（SAK023）のみ予約確定メール送信
    try {
      const memberCode = String((member as any)?.member_code ?? "");
      const memberName = String((member as any)?.name ?? "");
      const memberEmail = String((member as any)?.email ?? "");
      const isTargetMember = memberCode === "SAK023";
      if (isTargetMember && memberEmail) {
        const start = DateTime.fromISO(inserted.start_at).setZone("Asia/Tokyo");
        const end = DateTime.fromISO(inserted.end_at).setZone("Asia/Tokyo");
        const dateStr = start.setLocale("ja").toFormat("yyyy年M月d日（ccc）");
        const timeStr = `${start.toFormat("HH:mm")}〜${end.toFormat("HH:mm")}`;
        await sendBookingConfirmation({
          to: memberEmail,
          memberName: memberName || "会員様",
          dateStr,
          timeStr,
        });
      }
    } catch (e) {
      console.error("confirmation email unexpected error", e);
    }

    return jsonResponse(
      {
        reservation: inserted,
        /** リクエストで渡したメール（DB行には email カラムがないため別フィールド） */
        member_email: normalizedEmail,
      },
      200
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.log("POST reservations: 予期しないエラー", message);
    return jsonResponse({ error: "予約処理でエラーが発生しました", detail: message }, 500);
  }
}
