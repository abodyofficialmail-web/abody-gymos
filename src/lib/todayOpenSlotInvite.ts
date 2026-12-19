/**
 * 「その日の空き枠をまとめて LINE カルーセルで案内する」共通処理。
 * 管理画面 API（send-today-open-slots-line）と Muse API（open-slot-invites）が共用する。
 *
 * 制約（既存仕様）:
 * - 招待はトレーナーのシフト単位。空き枠を最も多くカバーするシフトを1つ選ぶため、
 *   複数トレーナーの枠が混ざる日は、そのシフト外の枠は案内に載らない
 *   （uncoveredStarts として返すので呼び出し側で警告できる）。
 * - 開始まで60分以内の枠は案内しない。
 * - カードは最大11枠＋一覧カード（buildInviteShiftLineMessages 側の仕様）。
 */
import { DateTime } from "luxon";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GET as getAvailableSlots } from "@/app/api/booking-v2/available-slots/route";
import {
  buildInviteShiftLineMessages,
  ensureInviteShift,
  filterInviteSlotsByStarts,
  INVITE_VISIBILITY,
  listOpenInviteSlots,
  loadInviteContext,
  signInviteShiftQuery,
  type InviteSlot,
} from "@/lib/inviteShiftBooking";
import { inviteSlotCapacity, isInviteSlotAvailable } from "@/lib/bookingStoreCapacity";

const TZ = "Asia/Tokyo";
export const OPEN_SLOT_MIN_LEAD_MINUTES = 60;

function toMinutes(t: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? "").trim());
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function hhmmJst(iso: string): string {
  return DateTime.fromISO(iso).setZone(TZ).toFormat("HH:mm");
}

export function inviteDateLabel(date: string): string {
  return DateTime.fromISO(date, { zone: TZ }).setLocale("ja").toFormat("M月d日（ccc）");
}

/** その日の空き開始時刻（HH:mm、開始まで60分超のみ、重複なし・昇順） */
export async function listOpenSlotStarts(storeId: string, date: string): Promise<string[]> {
  const req = new Request(
    `http://open-slots.internal/api/booking-v2/available-slots?store_id=${encodeURIComponent(storeId)}&date=${encodeURIComponent(date)}&ignore_cutoff=1`
  );
  const res = await getAvailableSlots(req);
  const body = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(body)) return [];
  const now = DateTime.now().setZone(TZ);
  const starts = (body as Array<{ start_at?: string }>)
    .map((slot) => String(slot.start_at ?? ""))
    .filter(Boolean)
    .filter((iso) => {
      const start = DateTime.fromISO(iso).setZone(TZ);
      return start.isValid && start > now.plus({ minutes: OPEN_SLOT_MIN_LEAD_MINUTES });
    })
    .map(hhmmJst);
  return [...new Set(starts)].sort();
}

export type OpenSlotShiftContext = {
  store: { id: string; name: string };
  date: string;
  dateLabel: string;
  /** その日の空き開始時刻すべて */
  openStarts: string[];
  /** 選ばれたシフトで案内できる開始時刻（休憩と重なる枠を除く） */
  coveredStarts: string[];
  /** シフト外で案内に載らない空き開始時刻 */
  uncoveredStarts: string[];
  shiftId: string;
  trainerName: string | null;
  expiresAtMs: number;
};

export type ResolveOpenSlotResult =
  | { ok: true; ctx: OpenSlotShiftContext }
  | { ok: false; error: string; openStarts: string[] };

/**
 * 店舗・日付から空き枠と案内対象シフトを解決する。
 * store は呼び出し側で取得済みの {id, name} を渡す。
 */
export async function resolveOpenSlotShift(params: {
  supabase: SupabaseClient;
  store: { id: string; name: string };
  date: string;
  /** 指定時はこの開始時刻だけをカードに載せる（空きでない時刻は uncoveredStarts に入る） */
  slotStarts?: string[];
}): Promise<ResolveOpenSlotResult> {
  const { supabase, store, date } = params;
  const starts = await listOpenSlotStarts(store.id, date);
  if (starts.length === 0) return { ok: false, error: "no_open_slots", openStarts: [] };
  const requestedStarts = params.slotStarts?.length
    ? [...new Set(params.slotStarts)].sort()
    : null;
  const targetStarts = requestedStarts
    ? requestedStarts.filter((start) => starts.includes(start))
    : starts;
  if (targetStarts.length === 0) {
    return { ok: false, error: "slot_starts_not_open", openStarts: starts };
  }

  const { data: shiftRows, error: shiftErr } = await supabase
    .from("trainer_shifts")
    .select("id, trainer_id, start_local, end_local, status, is_break")
    .eq("store_id", store.id)
    .eq("shift_date", date)
    .neq("status", "draft");
  if (shiftErr) return { ok: false, error: shiftErr.message, openStarts: starts };

  const shifts = (shiftRows ?? []).filter((row) => row.is_break !== true);
  const wanted = targetStarts.map(toMinutes);
  const ranked = shifts
    .map((row) => {
      const a = toMinutes(String(row.start_local));
      const b = toMinutes(String(row.end_local));
      const covered = wanted.filter((m) => m >= a && m + 30 <= b).length;
      return { row, covered, span: b - a, startMin: a, endMin: b };
    })
    .filter((item) => item.covered > 0)
    .sort((a, b) => b.covered - a.covered || b.span - a.span);
  const best = ranked[0];
  if (!best) return { ok: false, error: "shift_not_found", openStarts: starts };
  const shift = best.row;

  // 休憩と重なる枠は案内プレビューからも外す（実際の送信時判定と同じ考え方）
  const { data: breakRows } = await supabase
    .from("trainer_shift_breaks")
    .select("start_time, end_time")
    .eq("shift_id", shift.id);
  const breaks = (breakRows ?? [])
    .map((b) => ({
      start: toMinutes(String((b as { start_time?: string }).start_time ?? "")),
      end: toMinutes(String((b as { end_time?: string }).end_time ?? "")),
    }))
    .filter((b) => Number.isFinite(b.start) && Number.isFinite(b.end) && b.end > b.start);

  const coveredStarts = targetStarts.filter((s) => {
    const m = toMinutes(s);
    if (!(m >= best.startMin && m + 30 <= best.endMin)) return false;
    return !breaks.some((b) => m < b.end && m + 30 > b.start);
  });
  const coveredSet = new Set(coveredStarts);
  const uncoveredStarts = (requestedStarts ?? starts).filter((s) => !coveredSet.has(s));
  if (coveredStarts.length === 0) {
    return { ok: false, error: "shift_not_found", openStarts: starts };
  }

  const { data: trainer } = shift.trainer_id
    ? await supabase.from("trainers").select("display_name").eq("id", shift.trainer_id).maybeSingle()
    : { data: null };

  const endMin = Math.max(...coveredStarts.map(toMinutes)) + 30;
  const expiresAt = DateTime.fromISO(date, { zone: TZ }).startOf("day").plus({ minutes: endMin });

  return {
    ok: true,
    ctx: {
      store,
      date,
      dateLabel: inviteDateLabel(date),
      openStarts: starts,
      coveredStarts,
      uncoveredStarts,
      shiftId: shift.id,
      trainerName: trainer?.display_name ?? null,
      expiresAtMs: expiresAt.toMillis(),
    },
  };
}

export type MemberInviteBuildResult =
  | { ok: true; slots: InviteSlot[]; messages: object[] }
  | { ok: false; error: string; slots: InviteSlot[] };

/**
 * 会員1人分の招待メッセージ（本文＋カルーセル）を組み立てる。送信はしない。
 * intro は会員ごとに実際に載る枠が決まってから生成できるようコールバックで受ける。
 */
export async function buildMemberOpenSlotInvite(params: {
  supabase: SupabaseClient;
  ctx: OpenSlotShiftContext;
  memberId: string;
  introForSlots: (slots: InviteSlot[]) => string;
  altTextForSlots?: (slots: InviteSlot[]) => string;
  slotLabels?: Record<string, string>;
}): Promise<MemberInviteBuildResult> {
  const { supabase, ctx, memberId } = params;
  const signed = signInviteShiftQuery({
    memberId,
    shiftId: ctx.shiftId,
    slotMinutes: 30,
    expiresAtMs: ctx.expiresAtMs,
  });
  if (!signed) return { ok: false, error: "sign_secret_missing", slots: [] };
  const loaded = await loadInviteContext(supabase, signed);
  if (!loaded.ok) return { ok: false, error: loaded.error, slots: [] };
  const slots = filterInviteSlotsByStarts(
    await listOpenInviteSlots(supabase, loaded.ctx),
    ctx.coveredStarts
  );
  if (slots.length === 0) return { ok: false, error: "no_slots_for_member", slots: [] };
  const messages = buildInviteShiftLineMessages({
    storeName: ctx.store.name,
    query: signed,
    slotMinutes: 30,
    slots,
    dateLabel: ctx.dateLabel,
    timeRangeLabel: slots.map((slot) => hhmmJst(slot.start_at)).join(" / "),
    intro: params.introForSlots(slots),
    altText: params.altTextForSlots?.(slots),
    slotLabels: params.slotLabels,
  });
  return { ok: true, slots, messages };
}

export type InviteOnlyShiftInfo = {
  trainerName: string;
  start: string;
  end: string;
  visibility: typeof INVITE_VISIBILITY;
  /** 既に同じシフトが登録されているか */
  exists: boolean;
  /** この呼び出しでシフトを作成・招待限定化したか（dry_run では常に false） */
  ensured: boolean;
  unavailableStarts: string[];
};

export type ResolveInviteOnlyShiftResult =
  | { ok: true; ctx: OpenSlotShiftContext; inviteShift: InviteOnlyShiftInfo }
  | { ok: false; error: string; openStarts: string[]; unavailableStarts: string[] };

function expandStarts(start: string, end: string): string[] {
  const out: string[] = [];
  for (let m = toMinutes(start); m + 30 <= toMinutes(end); m += 30) {
    out.push(
      `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
    );
  }
  return out;
}

/**
 * 招待した会員だけが予約できる追加シフト（booking_visibility=invite）を解決する。
 * 通常ブースの予約と並行できるが、担当トレーナー自身の二重予約は防ぐ。
 * createShift=false（dry_run）では DB を変更しない。
 */
export async function resolveInviteOnlyShift(params: {
  supabase: SupabaseClient;
  store: { id: string; name: string };
  date: string;
  trainerName: string;
  start: string;
  end: string;
  slotStarts?: string[];
  createShift: boolean;
}): Promise<ResolveInviteOnlyShiftResult> {
  const { supabase, store, date } = params;
  const requestedStarts = params.slotStarts?.length
    ? [...new Set(params.slotStarts)].sort()
    : expandStarts(params.start, params.end);

  const { data: trainer, error: trainerErr } = await supabase
    .from("trainers")
    .select("id, display_name")
    .eq("display_name", params.trainerName)
    .maybeSingle();
  if (trainerErr) {
    return { ok: false, error: trainerErr.message, openStarts: [], unavailableStarts: requestedStarts };
  }
  if (!trainer) {
    return { ok: false, error: "trainer_not_found", openStarts: [], unavailableStarts: requestedStarts };
  }

  const dayStart = DateTime.fromISO(date, { zone: TZ }).startOf("day");
  const dayEnd = dayStart.plus({ days: 1 });
  const reservationQuery = (withBlocksCapacity: boolean) =>
    supabase
      .from("reservations")
      .select(
        withBlocksCapacity
          ? "trainer_id, start_at, end_at, blocks_capacity"
          : "trainer_id, start_at, end_at"
      )
      .eq("store_id", store.id)
      .gte("start_at", dayStart.toUTC().toISO())
      .lt("start_at", dayEnd.toUTC().toISO())
      .neq("status", "cancelled");
  let reservationResult = await reservationQuery(true);
  if (reservationResult.error && /blocks_capacity/i.test(reservationResult.error.message)) {
    reservationResult = await reservationQuery(false);
  }
  if (reservationResult.error) {
    return {
      ok: false,
      error: reservationResult.error.message,
      openStarts: [],
      unavailableStarts: requestedStarts,
    };
  }
  const reservations = (reservationResult.data ?? []) as unknown as Array<{
    trainer_id: string | null;
    start_at: string;
    end_at: string;
    blocks_capacity?: boolean | null;
  }>;

  const now = DateTime.now().setZone(TZ);
  const availableStarts = requestedStarts.filter((start) => {
    const slotStart = dayStart.plus({ minutes: toMinutes(start) });
    const slotEnd = slotStart.plus({ minutes: 30 });
    if (slotStart <= now.plus({ minutes: OPEN_SLOT_MIN_LEAD_MINUTES })) return false;
    let totalBooked = 0;
    let trainerBooked = 0;
    for (const r of reservations) {
      if (r.blocks_capacity === false) continue;
      const rStart = DateTime.fromISO(r.start_at);
      const rEnd = DateTime.fromISO(r.end_at);
      if (!rStart.isValid || !rEnd.isValid) continue;
      if (rStart < slotEnd && rEnd > slotStart) {
        totalBooked += 1;
        if (r.trainer_id === trainer.id) trainerBooked += 1;
      }
    }
    const capacity = inviteSlotCapacity({
      storeName: store.name,
      shiftDate: date,
      startAt: slotStart.toUTC().toISO() ?? "",
      endAt: slotEnd.toUTC().toISO() ?? "",
      bookingVisibility: INVITE_VISIBILITY,
    });
    return isInviteSlotAvailable({
      bookingVisibility: INVITE_VISIBILITY,
      totalBooked,
      trainerBooked,
      capacity,
    });
  });
  const unavailableStarts = requestedStarts.filter((s) => !availableStarts.includes(s));
  if (availableStarts.length === 0) {
    return { ok: false, error: "no_open_slots", openStarts: [], unavailableStarts };
  }

  const startLocal = `${params.start}:00`;
  const endLocal = `${params.end}:00`;
  const { data: existing } = await supabase
    .from("trainer_shifts")
    .select("id")
    .eq("trainer_id", trainer.id)
    .eq("store_id", store.id)
    .eq("shift_date", date)
    .eq("start_local", startLocal)
    .eq("end_local", endLocal)
    .maybeSingle();

  let shiftId = existing?.id ?? "";
  let ensured = false;
  if (params.createShift) {
    const created = await ensureInviteShift({
      supabase,
      storeName: store.name,
      trainerName: params.trainerName,
      dateYmd: date,
      startLocal: params.start,
      endLocal: params.end,
    });
    shiftId = created.shiftId;
    ensured = true;
    if (created.visibility !== INVITE_VISIBILITY) {
      return {
        ok: false,
        error: "invite_visibility_unavailable",
        openStarts: availableStarts,
        unavailableStarts,
      };
    }
  }

  return {
    ok: true,
    ctx: {
      store,
      date,
      dateLabel: inviteDateLabel(date),
      openStarts: availableStarts,
      coveredStarts: availableStarts,
      uncoveredStarts: unavailableStarts,
      shiftId,
      trainerName: trainer.display_name ?? params.trainerName,
      expiresAtMs: dayStart.plus({ minutes: toMinutes(params.end) }).toMillis(),
    },
    inviteShift: {
      trainerName: params.trainerName,
      start: params.start,
      end: params.end,
      visibility: INVITE_VISIBILITY,
      exists: Boolean(existing?.id),
      ensured,
      unavailableStarts,
    },
  };
}
