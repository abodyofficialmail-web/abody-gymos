import { DateTime } from "luxon";
import { reservationMark, type ReservationMark } from "./reservationAppearance";

const TZ = "Asia/Tokyo";

export const BOOKING_HABIT_MONTHS = 6;

export type BookingSlotHabit = { time: string; count: number };

export type MemberBookingHabits = {
  settled: number;
  sameDay: number;
  sameDayRate: number | null;
  slots: BookingSlotHabit[];
};

type HabitRow = {
  start_at: string;
  status?: string | null;
  notes?: string | null;
  updated_at?: string | null;
};

export function bookingHabitMonthKeys(nowIso = new Date().toISOString(), months = BOOKING_HABIT_MONTHS): string[] {
  const start = DateTime.fromISO(nowIso).setZone(TZ).startOf("month");
  return Array.from({ length: months }, (_, i) => start.minus({ months: i }).toFormat("yyyy-MM"));
}

/** 当日キャンセル率は、まだ来ていない予定を除いた件数に対する割合。時間帯は予約した開始時刻。 */
export function summarizeMemberBookingHabits(rows: HabitRow[], nowIso = new Date().toISOString()): MemberBookingHabits {
  let settled = 0;
  let sameDay = 0;
  const byTime = new Map<string, number>();
  for (const row of rows) {
    const start = DateTime.fromISO(row.start_at).setZone(TZ);
    if (!start.isValid) continue;
    const time = start.toFormat("HH:mm");
    byTime.set(time, (byTime.get(time) ?? 0) + 1);
    const mark: ReservationMark = reservationMark(row, nowIso);
    if (mark === "upcoming") continue;
    settled += 1;
    if (mark === "same_day") sameDay += 1;
  }
  const slots = [...byTime.entries()]
    .map(([time, count]) => ({ time, count }))
    .sort((a, b) => b.count - a.count || a.time.localeCompare(b.time))
    .slice(0, 3);
  return {
    settled,
    sameDay,
    sameDayRate: settled === 0 ? null : Math.round((sameDay / settled) * 100),
    slots,
  };
}

export function sameDayRateTone(rate: number | null): "none" | "low" | "mid" | "high" {
  if (rate == null) return "none";
  if (rate < 10) return "low";
  if (rate < 25) return "mid";
  return "high";
}
