import { getMemberIdFromCookie } from "@/app/api/member/_cookies";
import { canBookOrLogin } from "@/lib/memberMembershipStatus";
import { isPhase1PilotEnabled, isPhase1PilotMemberCode } from "@/lib/phase1Pilot";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export type Phase1PilotMember = {
  id: string;
  memberCode: string;
  storeId: string | null;
  planLabel: string | null;
};

export async function resolvePhase1PilotMember(): Promise<
  | { ok: true; member: Phase1PilotMember; supabase: ReturnType<typeof createSupabaseServiceClient> }
  | { ok: false; status: 401 | 403 | 503; error: string }
> {
  if (!isPhase1PilotEnabled()) return { ok: false, status: 403, error: "phase1_pilot_disabled" };
  const memberId = getMemberIdFromCookie();
  if (!memberId) return { ok: false, status: 401, error: "unauthorized" };

  let supabase: ReturnType<typeof createSupabaseServiceClient>;
  try {
    supabase = createSupabaseServiceClient();
  } catch {
    return { ok: false, status: 503, error: "supabase_not_configured" };
  }

  const { data, error } = await (supabase as any)
    .from("members")
    .select("id, member_code, store_id, is_active, membership_status, membership_plan, plan")
    .eq("id", memberId)
    .maybeSingle();
  if (error || !data) return { ok: false, status: 401, error: "unauthorized" };
  if (!canBookOrLogin({ membershipStatus: data.membership_status, isActive: data.is_active })) {
    return { ok: false, status: 401, error: "unauthorized" };
  }
  if (!isPhase1PilotMemberCode(data.member_code)) {
    return { ok: false, status: 403, error: "phase1_pilot_only" };
  }
  return {
    ok: true,
    supabase,
    member: {
      id: String(data.id),
      memberCode: String(data.member_code),
      storeId: data.store_id ? String(data.store_id) : null,
      planLabel: data.membership_plan ? String(data.membership_plan) : data.plan ? String(data.plan) : null,
    },
  };
}

export async function findPhase1PilotMemberId(
  supabase: ReturnType<typeof createSupabaseServiceClient>
): Promise<string | null> {
  if (!isPhase1PilotEnabled()) return null;
  const { data, error } = await (supabase as any)
    .from("members")
    .select("id, member_code, is_active, membership_status")
    .eq("member_code", "EBI020")
    .maybeSingle();
  if (error || !data) return null;
  if (!canBookOrLogin({ membershipStatus: data.membership_status, isActive: data.is_active })) return null;
  return isPhase1PilotMemberCode(data.member_code) ? String(data.id) : null;
}
