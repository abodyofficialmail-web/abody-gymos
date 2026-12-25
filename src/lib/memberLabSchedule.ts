import { DateTime } from "luxon";

export const LAB_SCHEDULE_TZ = "Asia/Tokyo";

export type LabScheduleReservation = {
  id: string;
  start_at: string;
  end_at: string;
  session_type: string;
  store_id: string;
  store_name: string;
  trainer_name: string;
  on_shift_trainer_names?: string;
  status: string;
  reschedule_count: number;
};

export type LabHistoryStatus = "cancelled" | "visited" | "past";

export function isCancelledStatus(status: string | null | undefined): boolean {
  return String(status ?? "")
    .trim()
    .toLowerCase() === "cancelled";
}

export function reservationYmd(startAt: string): string {
  return DateTime.fromISO(startAt).setZone(LAB_SCHEDULE_TZ).toISODate() ?? "";
}

export function upcomingReservations(rows: LabScheduleReservation[], nowIso: string): LabScheduleReservation[] {
  const now = DateTime.fromISO(nowIso).toMillis();
  return rows
    .filter((row) => !isCancelledStatus(row.status) && DateTime.fromISO(row.start_at).toMillis() > now)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
}

export function historyReservations(rows: LabScheduleReservation[], nowIso: string): LabScheduleReservation[] {
  const now = DateTime.fromISO(nowIso).toMillis();
  return rows
    .filter((row) => isCancelledStatus(row.status) || DateTime.fromISO(row.start_at).toMillis() <= now)
    .sort((a, b) => b.start_at.localeCompare(a.start_at));
}

export function historyStatus(
  row: LabScheduleReservation,
  visitDates: string[],
  nowIso: string
): LabHistoryStatus {
  if (isCancelledStatus(row.status)) return "cancelled";
  const ymd = reservationYmd(row.start_at);
  const started = DateTime.fromISO(row.start_at).toMillis() <= DateTime.fromISO(nowIso).toMillis();
  if (started && ymd && visitDates.includes(ymd)) return "visited";
  return "past";
}

export function reservedDatesInMonth(rows: LabScheduleReservation[], monthKey: string): string[] {
  const dates = new Set<string>();
  for (const row of rows) {
    if (isCancelledStatus(row.status)) continue;
    const ymd = reservationYmd(row.start_at);
    if (ymd.startsWith(`${monthKey}-`)) dates.add(ymd);
  }
  return [...dates].sort();
}

/** 月曜始まりの月間カレンダー。前後の月の日は null。 */
export function mondayCalendarCells(month: DateTime): Array<string | null> {
  const start = month.startOf("month");
  const lead = start.weekday - 1;
  const days = start.daysInMonth ?? 0;
  const cells: Array<string | null> = [];
  for (let i = 0; i < lead; i += 1) cells.push(null);
  for (let day = 1; day <= days; day += 1) {
    cells.push(start.set({ day }).toISODate());
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function sessionMinutes(startAt: string, endAt: string): number | null {
  const start = DateTime.fromISO(startAt);
  const end = DateTime.fromISO(endAt);
  if (!start.isValid || !end.isValid) return null;
  const minutes = Math.round(end.diff(start, "minutes").minutes);
  return minutes > 0 ? minutes : null;
}

export function trainerLabel(row: Pick<LabScheduleReservation, "trainer_name" | "on_shift_trainer_names">): string {
  return String(row.on_shift_trainer_names || row.trainer_name || "").trim() || "当日ご案内";
}

export function sameSlot(
  left: { start_at: string; end_at: string },
  right: { start_at: string; end_at: string }
): boolean {
  return (
    DateTime.fromISO(left.start_at).toMillis() === DateTime.fromISO(right.start_at).toMillis() &&
    DateTime.fromISO(left.end_at).toMillis() === DateTime.fromISO(right.end_at).toMillis()
  );
}
