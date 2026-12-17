/** 会員マイページの新しい画面を出す会員。ここ以外には出さない。 */
export const MEMBER_LAB_PREVIEW_CODE = "SAK004";

export function normalizeMemberCode(memberCode: string | null | undefined): string {
  return String(memberCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[\s_-]/g, "");
}

export function isMemberLabPreview(memberCode: string | null | undefined): boolean {
  return normalizeMemberCode(memberCode) === MEMBER_LAB_PREVIEW_CODE;
}
