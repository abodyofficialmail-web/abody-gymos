/**
 * 空き枠タスクの写真1枚。base64の文字数。
 * 報告LINEのプレビューは1MBまでなので、ファイル本体が約940KBに収まる長さにする。
 */
export const OPEN_SLOT_PHOTO_BASE64_MAX = 1_250_000;

/** 1回の送信に載せられる写真の合計。リクエスト本体の上限に収める。 */
export const OPEN_SLOT_PHOTO_REQUEST_BASE64_BUDGET = 3_400_000;

type BodyIssue = { code: string; path: ReadonlyArray<string | number> };

export function openSlotPhotoBudget(count: number): number {
  const share = Math.floor(OPEN_SLOT_PHOTO_REQUEST_BASE64_BUDGET / Math.max(1, count));
  return Math.min(OPEN_SLOT_PHOTO_BASE64_MAX, share);
}

export function openSlotBodyError(issues: readonly BodyIssue[]): string {
  const issue = issues[0];
  if (!issue) return "入力内容を確認してください";
  const path = issue.path.map(String).join(".");
  if (path.includes("data_base64")) {
    return issue.code === "too_big" ? "写真が大きすぎます。付け直してください" : "写真を付け直してください";
  }
  if (path.includes("operator_trainer_id")) return "担当トレーナーを選び直してください";
  if (path.includes("store_id")) return "店舗を選び直してください";
  if (path.includes("area_key")) return "掃除の場所を選び直してください";
  if (path.includes("note") || path === "detail" || path.endsWith(".detail")) return "メモが長すぎます";
  return "入力内容を確認してください";
}
