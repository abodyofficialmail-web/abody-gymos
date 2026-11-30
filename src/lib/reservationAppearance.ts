import { DateTime } from "luxon";
import { isConsumedCancelNote } from "./karteConsumedCancel";

const TZ = "Asia/Tokyo";

export type ReservationMark = "upcoming" | "visited" | "cancel" | "same_day" | "no_show";

export const RESERVATION_MARK_LABEL: Record<ReservationMark, string> = {
  upcoming: "予定",
  visited: "来店",
  cancel: "キャンセル",
  same_day: "当日キャンセル",
  no_show: "未来店",
};

export function reservationMarkClass(mark: ReservationMark): { card: string; badge: string } {
  if (mark === "visited") {
    return { card: "border-emerald-200 bg-emerald-50/70", badge: "bg-emerald-100 text-emerald-900" };
  }
  if (mark === "same_day") {
    return { card: "border-amber-300 bg-amber-50", badge: "bg-amber-200 text-amber-950" };
  }
  if (mark === "no_show") {
    return { card: "border-rose-300 bg-rose-50", badge: "bg-rose-200 text-rose-950" };
  }
  if (mark === "cancel") {
    return { card: "border-slate-300 bg-slate-100", badge: "bg-slate-300 text-slate-800" };
  }
  return { card: "border-slate-200 bg-white", badge: "bg-sky-100 text-sky-900" };
}

function officialMark(notes: string | null | undefined): ReservationMark | null {
  const text = String(notes ?? "");
  if (/karte_consumed_cancel=no_show|same_day_cancel=no_show/.test(text)) return "no_show";
  if (/karte_consumed_cancel=same_day|same_day_cancel=after_visit/.test(text)) return "same_day";
  return null;
}

/** 予約一覧の色。キャンセル済みは、当日・未来店・それ以前で分ける。 */
export function reservationMark(
  row: { status?: string | null; notes?: string | null; start_at: string; updated_at?: string | null },
  nowIso = new Date().toISOString()
): ReservationMark {
  const status = String(row.status ?? "confirmed").trim().toLowerCase();
  if (status !== "cancelled" && status !== "canceled") {
    const start = DateTime.fromISO(row.start_at).setZone(TZ);
    const now = DateTime.fromISO(nowIso).setZone(TZ);
    if (start.isValid && now.isValid && start.toMillis() > now.toMillis()) return "upcoming";
    return "visited";
  }
  const marked = officialMark(row.notes);
  if (marked) return marked;
  const start = DateTime.fromISO(row.start_at).setZone(TZ);
  const updated = row.updated_at ? DateTime.fromISO(row.updated_at).setZone(TZ) : null;
  if (start.isValid && updated?.isValid && updated.toISODate() === start.toISODate()) {
    return updated.toMillis() >= start.toMillis() ? "no_show" : "same_day";
  }
  return "cancel";
}

/** 操作ログの色。当日に消した予約は当日キャンセル、開始後の当日は未来店。 */
export function changeLogMark(row: {
  action: string;
  created_at: string;
  before_start_at?: string | null;
}): ReservationMark | "reschedule" | "create" {
  if (row.action === "create") return "create";
  if (row.action === "reschedule") return "reschedule";
  const start = row.before_start_at ? DateTime.fromISO(row.before_start_at).setZone(TZ) : null;
  const at = DateTime.fromISO(row.created_at).setZone(TZ);
  if (row.action === "cancel" && start?.isValid && at.isValid && start.toISODate() === at.toISODate()) {
    return at.toMillis() >= start.toMillis() ? "no_show" : "same_day";
  }
  return "cancel";
}

/** カルテに残った予約消化を、当日キャンセルと未来店に分ける。 */
export function consumedCancelMark(note: { content?: string | null; note_kind?: string | null }): "same_day" | "no_show" | null {
  if (!isConsumedCancelNote(note)) return null;
  return String(note.content ?? "").includes("未来店") ? "no_show" : "same_day";
}
