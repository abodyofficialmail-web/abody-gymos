import { DateTime } from "luxon";

const ZONE = "Asia/Tokyo";

export const SAKURAGICHO_STORE_NAME = "桜木町";
/** この日だけ、桜木町の当日予約と、その日の予約変更を止める。 */
export const SAKURAGICHO_SAME_DAY_FREEZE_YMD = "2026-10-19";

export const SAKURAGICHO_SAME_DAY_CLOSED_MESSAGE =
  "桜木町は本日、当日予約と予約変更を受け付けていません";

function tokyoYmd(nowIso?: string): string {
  const now = nowIso
    ? DateTime.fromISO(nowIso, { setZone: true }).setZone(ZONE)
    : DateTime.now().setZone(ZONE);
  return now.isValid ? (now.toISODate() ?? "") : "";
}

/** 桜木町かつ対象日が停止日で、いまがその日のときだけ true。翌日以降は自動で解除される。 */
export function isSakuragichoSameDayFreeze(params: {
  storeName: string | null | undefined;
  dateYmd: string | null | undefined;
  nowIso?: string;
}): boolean {
  if (String(params.storeName ?? "").trim() !== SAKURAGICHO_STORE_NAME) return false;
  const ymd = String(params.dateYmd ?? "").slice(0, 10);
  if (ymd !== SAKURAGICHO_SAME_DAY_FREEZE_YMD) return false;
  return tokyoYmd(params.nowIso) === SAKURAGICHO_SAME_DAY_FREEZE_YMD;
}
