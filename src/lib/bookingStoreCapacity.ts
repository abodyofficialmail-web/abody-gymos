import { DateTime } from "luxon";

/** 会員の通常予約。シフトが複数でも同時1枠。 */
const SINGLE_SLOT_STORE_NAMES = new Set(["新宿"]);
/** 体験の新規枠だけ。誰か入っていれば、その時間は取れない。 */
const TRIAL_SINGLE_BOOTH_STORE_NAMES = new Set(["新宿", "恵比寿"]);
/** 体験の新規枠だけ。1人入っていても、もう1枠は取れる。 */
const TRIAL_TWO_BOOTH_STORE_NAMES = new Set(["上野", "桜木町"]);
const TZ = "Asia/Tokyo";

export function storeNameKey(storeName?: string | null): string {
  return String(storeName ?? "")
    .trim()
    .replace(/店$/, "");
}

/**
 * 会員の通常予約の同時枠。
 * 出勤人数どおり。新宿だけは何人いても1枠。上野・桜木町の2ブースは体験の新規枠だけ。
 */
export function effectiveBookingCapacity(params: {
  storeName?: string | null;
  trainerCount: number;
}): number {
  const { storeName, trainerCount } = params;
  if (trainerCount <= 0) return 0;
  const name = storeNameKey(storeName);
  if (SINGLE_SLOT_STORE_NAMES.has(name)) return 1;
  return trainerCount;
}

/**
 * 体験の新規枠だけ。新宿・恵比寿は1、上野・桜木町は2。会員の通常予約には使わない。
 */
export function trialBoothCapacity(params: {
  storeName?: string | null;
  trainerCount: number;
}): number {
  const { storeName, trainerCount } = params;
  if (trainerCount <= 0) return 0;
  const name = storeNameKey(storeName);
  if (TRIAL_SINGLE_BOOTH_STORE_NAMES.has(name)) return 1;
  if (TRIAL_TWO_BOOTH_STORE_NAMES.has(name)) return 2;
  return trainerCount;
}

/**
 * 案内リンクからの同時枠。
 * 招待限定シフト（booking_visibility=invite）は、通常ブースの予約と並行する
 * 追加ブースとして1人分を上乗せする。通常の予約画面には出ないため、
 * 案内した会員だけがこの追加枠を予約できる。
 * 2026-12-07 新宿 20:00〜22:00 は、だいき担当の追加1人（招待限定化前の特例）。
 */
export function inviteSlotCapacity(params: {
  storeName: string;
  shiftDate: string;
  startAt: string;
  endAt: string;
  bookingVisibility?: string | null;
}): number {
  const base = effectiveBookingCapacity({ storeName: params.storeName, trainerCount: 1 });
  if (params.bookingVisibility === "invite") return base + 1;
  if (params.storeName !== "新宿" || params.shiftDate !== "2026-12-07") return base;
  const start = DateTime.fromISO(params.startAt).setZone(TZ);
  const end = DateTime.fromISO(params.endAt).setZone(TZ);
  if (!start.isValid || !end.isValid) return base;
  const startMin = start.hour * 60 + start.minute;
  const endMin = end.hour * 60 + end.minute;
  if (startMin >= 20 * 60 && endMin <= 22 * 60) return base + 1;
  return base;
}

/**
 * 案内枠がまだ予約できるか。
 * 招待限定シフトでは、担当トレーナー自身に既に予約が入っている時間は閉じる。
 * これにより、通常ブースが空いている時間（例: 17:00〜）でも
 * 招待枠の担当が同時に2人を担当することはない。
 */
export function isInviteSlotAvailable(params: {
  bookingVisibility?: string | null;
  totalBooked: number;
  trainerBooked: number;
  capacity: number;
}): boolean {
  if (params.totalBooked >= params.capacity) return false;
  if (params.bookingVisibility === "invite" && params.trainerBooked > 0) return false;
  return true;
}
