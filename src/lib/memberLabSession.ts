import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getMemberIdFromCookie } from "@/app/api/member/_cookies";
import { canBookOrLogin } from "@/lib/memberMembershipStatus";
import { isMemberLabPreview } from "@/lib/memberLabPreview";
import { isPhase1PilotMemberCode } from "@/lib/phase1Pilot";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export const LAB_HINT_COOKIE = "abody_lab";

export type MemberLabSession = {
  authed: boolean;
  lab: boolean;
  memberCode: string | null;
  phase1Pilot: boolean;
};

export function labHintCookie(lab: boolean) {
  return {
    name: LAB_HINT_COOKIE,
    value: lab ? "1" : "",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: lab ? 60 * 60 * 24 * 90 : 0,
  };
}

export function hasLabHintCookie(): boolean {
  return cookies().get(LAB_HINT_COOKIE)?.value === "1";
}

function isLabSurface(path: string): boolean {
  return path.startsWith("/member") || path.startsWith("/booking") || path.startsWith("/login");
}

export const resolveMemberLabSession = cache(async (): Promise<MemberLabSession> => {
  const hint = hasLabHintCookie();
  const memberId = getMemberIdFromCookie();
  if (!memberId) return { authed: false, lab: hint, memberCode: null, phase1Pilot: false };

  try {
    const supabase = createSupabaseServiceClient();
    const { data, error } = await (supabase as any)
      .from("members")
      .select("member_code, is_active, membership_status")
      .eq("id", memberId)
      .maybeSingle();
    if (
      error ||
      !data ||
      !canBookOrLogin({ membershipStatus: data.membership_status, isActive: data.is_active })
    ) {
      return { authed: false, lab: hint, memberCode: null, phase1Pilot: false };
    }
    const memberCode = String(data.member_code ?? "");
    return {
      authed: true,
      lab: isMemberLabPreview(memberCode),
      memberCode,
      phase1Pilot: isPhase1PilotMemberCode(memberCode),
    };
  } catch {
    return { authed: true, lab: hint, memberCode: null, phase1Pilot: false };
  }
});

export const shouldUseLabChrome = cache(async (): Promise<boolean> => {
  const path = headers().get("x-abody-path") ?? "";
  if (path && !isLabSurface(path)) return false;
  if (headers().get("x-abody-lab-query") === "1") return true;
  if (!getMemberIdFromCookie()) return true;
  const session = await resolveMemberLabSession();
  return session.lab;
});
