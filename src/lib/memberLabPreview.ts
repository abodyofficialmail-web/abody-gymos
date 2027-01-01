/** 食事パーソナル専用アカウント以外の会員に、新しいマイページを出す。 */
export function normalizeMemberCode(memberCode: string | null | undefined): string {
  return String(memberCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[\s_-]/g, "");
}

export function isMemberLabPreview(memberCode: string | null | undefined): boolean {
  const code = normalizeMemberCode(memberCode);
  if (!code) return false;
  return !/^MPS\d{3}$/u.test(code);
}
