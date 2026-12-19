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
  filterInviteSlotsByStarts,
  listOpenInviteSlots,
  loadInviteContext,
  signInviteShiftQuery,
  type InviteSlot,
} from "@/lib/inviteShiftBooking";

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
}): Promise<ResolveOpenSlotResult> {
  const { supabase, store, date } = params;
  const starts = await listOpenSlotStarts(store.id, date);
  if (starts.length === 0) return { ok: false, error: "no_open_slots", openStarts: [] };

  const { data: shiftRows, error: shiftErr } = await supabase
    .from("trainer_shifts")
    .select("id, trainer_id, start_local, end_local, status, is_break")
    .eq("store_id", store.id)
    .eq("shift_date", date)
    .neq("status", "draft");
  if (shiftErr) return { ok: false, error: shiftErr.message, openStarts: starts };

  const shifts = (shiftRows ?? []).filter((row) => row.is_break !== true);
  const wanted = starts.map(toMinutes);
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

  const coveredStarts = starts.filter((s) => {
    const m = toMinutes(s);
    if (!(m >= best.startMin && m + 30 <= best.endMin)) return false;
    return !breaks.some((b) => m < b.end && m + 30 > b.start);
  });
  const coveredSet = new Set(coveredStarts);
  const uncoveredStarts = starts.filter((s) => !coveredSet.has(s));
  if (coveredStarts.length === 0) {
    return { ok: false, error: "shift_not_found", openStarts: starts };
  }

  const { data: trainer } = shift.trainer_id
    ? await supabase.from("trainers").select("display_name").eq("id", shift.trainer_id).maybeSingle()
    : { data: null };

  const endMin = Math.max(...wanted) + 30;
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
    ctx.openStarts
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
  });
  return { ok: true, slots, messages };
}
