import { DateTime } from "luxon";
import { isConsumedCancelNote } from "./karteConsumedCancel";

const TZ = "Asia/Tokyo";

export function isTrainingVisitNote(note: { content?: string | null; note_kind?: string | null }): boolean {
  if (isConsumedCancelNote(note)) return false;
  return String(note.content ?? "").includes("【本日のトレーニング内容】");
}

/** 未来店・当日キャンセルとして残した予約は来店にしない。 */
export function isOfficialConsumedCancel(notes: string | null | undefined): boolean {
  const text = String(notes ?? "");
  return /karte_consumed_cancel=(no_show|same_day)/.test(text) || /same_day_cancel=no_show/.test(text);
}

export type VisitReservation = {
  start_at: string;
  status?: string | null;
};

export type VisitNote = {
  date?: string | null;
  content?: string | null;
  note_kind?: string | null;
};

/**
 * 来店回数。開始済みでキャンセルされていない予約を1回とし、
 * 予約がキャンセルされて一覧から消えていても、その日のトレーニングカルテがあれば1回足す。
 * 同じ日に予約が残っているときはカルテでは足さない。
 */
export function countAttendedVisits(params: {
  reservations: VisitReservation[];
  notes: VisitNote[];
  monthKey: string;
  nowIso: string;
  zone?: string;
}): number {
  const zone = params.zone ?? TZ;
  const monthStart = DateTime.fromISO(`${params.monthKey}-01`, { zone }).startOf("month");
  const monthEnd = monthStart.plus({ months: 1 });
  const now = DateTime.fromISO(params.nowIso).setZone(zone);
  const today = now.toISODate() ?? "";
  if (!monthStart.isValid || !now.isValid) return 0;

  const datesWithReservation = new Set<string>();
  let count = 0;
  for (const row of params.reservations) {
    if (String(row.status ?? "confirmed").trim().toLowerCase() === "cancelled") continue;
    const start = DateTime.fromISO(row.start_at).setZone(zone);
    if (!start.isValid || start < monthStart || start >= monthEnd) continue;
    if (start.toMillis() > now.toMillis()) continue;
    count += 1;
    const ymd = start.toISODate();
    if (ymd) datesWithReservation.add(ymd);
  }

  const noteDates = new Set<string>();
  for (const note of params.notes) {
    if (!isTrainingVisitNote(note)) continue;
    const ymd = String(note.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(ymd) || !ymd.startsWith(`${params.monthKey}-`)) continue;
    if (ymd > today) continue;
    noteDates.add(ymd);
  }
  for (const ymd of noteDates) {
    if (!datesWithReservation.has(ymd)) count += 1;
  }
  return count;
}

/** 期間内に来店した日。未来の予約は含めない。同じ日は1回。 */
export function listAttendedVisitDates(params: {
  reservations: VisitReservation[];
  notes: VisitNote[];
  fromYmd: string;
  toYmd: string;
  nowIso: string;
  zone?: string;
}): string[] {
  const zone = params.zone ?? TZ;
  const now = DateTime.fromISO(params.nowIso).setZone(zone);
  const today = now.toISODate() ?? "";
  if (!now.isValid || !params.fromYmd || !params.toYmd) return [];
  const end = params.toYmd < today ? params.toYmd : today;
  const dates = new Set<string>();

  for (const row of params.reservations) {
    if (String(row.status ?? "confirmed").trim().toLowerCase() === "cancelled") continue;
    const start = DateTime.fromISO(row.start_at).setZone(zone);
    if (!start.isValid || start.toMillis() > now.toMillis()) continue;
    const ymd = start.toISODate();
    if (!ymd || ymd < params.fromYmd || ymd > end) continue;
    dates.add(ymd);
  }

  for (const note of params.notes) {
    if (!isTrainingVisitNote(note)) continue;
    const ymd = String(note.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(ymd) || ymd < params.fromYmd || ymd > end) continue;
    dates.add(ymd);
  }

  return [...dates].sort();
}
