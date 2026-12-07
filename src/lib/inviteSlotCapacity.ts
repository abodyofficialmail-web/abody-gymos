import { DateTime } from "luxon";
import { effectiveBookingCapacity } from "./bookingStoreCapacity.ts";

const TZ = "Asia/Tokyo";

/** 2026-12-07 新宿 20:00〜22:00 は、だいき担当の追加1人。案内リンクからだけ、同時2人まで。 */
export function inviteSlotCapacity(params: {
  storeName: string;
  shiftDate: string;
  startAt: string;
  endAt: string;
}): number {
  const base = effectiveBookingCapacity({ storeName: params.storeName, trainerCount: 1 });
  if (params.storeName !== "新宿" || params.shiftDate !== "2026-12-07") return base;
  const start = DateTime.fromISO(params.startAt).setZone(TZ);
  const end = DateTime.fromISO(params.endAt).setZone(TZ);
  if (!start.isValid || !end.isValid) return base;
  const startMin = start.hour * 60 + start.minute;
  const endMin = end.hour * 60 + end.minute;
  if (startMin >= 20 * 60 && endMin <= 22 * 60) return base + 1;
  return base;
}
