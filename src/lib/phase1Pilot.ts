function normalizeMemberCode(memberCode: string | null | undefined): string {
  return String(memberCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[\s_-]/g, "");
}

export const PHASE1_PILOT_MEMBER_CODES = new Set(["EBI020"]);

export function isPhase1PilotEnabled(envValue: string | undefined = process.env.PHASE1_PILOT_ENABLED): boolean {
  return String(envValue ?? "").trim().toLowerCase() !== "false";
}

export function isPhase1PilotMemberCode(
  memberCode: string | null | undefined,
  envValue: string | undefined = process.env.PHASE1_PILOT_ENABLED
): boolean {
  if (!isPhase1PilotEnabled(envValue)) return false;
  const code = normalizeMemberCode(memberCode);
  return Boolean(code) && PHASE1_PILOT_MEMBER_CODES.has(code);
}
