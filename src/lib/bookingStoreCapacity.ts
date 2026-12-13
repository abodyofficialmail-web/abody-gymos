import { DateTime } from "luxon";

/** ブースが1つの店舗。誰か入っていれば、その時間は取れない。 */
const SINGLE_BOOTH_STORE_NAMES = new Set(["新宿", "恵比寿"]);
/** ブースが2つの店舗。1人入っていても、もう1枠は取れる。 */
const TWO_BOOTH_STORE_NAMES = new Set(["上野", "桜木町"]);
const TZ = "Asia/Tokyo";

export function storeNameKey(storeName?: string | null): string {
  return String(storeName ?? "")
    .trim()
    .replace(/店$/, "");
}

/**
 * 店舗ごとの同時予約可能数を返す。
 * 新宿・恵比寿は1。上野・桜木町は2。それ以外はシフト人数。
 */
export function effectiveBookingCapacity(params: {
  storeName?: string | null;
  trainerCount: number;
}): number {
  const { storeName, trainerCount } = params;
  if (trainerCount <= 0) return 0;
  const name = storeNameKey(storeName);
  if (SINGLE_BOOTH_STORE_NAMES.has(name)) return 1;
  if (TWO_BOOTH_STORE_NAMES.has(name)) return 2;
  return trainerCount;
}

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
