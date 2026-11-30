import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveMembershipStatus } from "@/lib/memberMembershipStatus";
import { parseMembershipPlan, type MembershipPlan } from "@/lib/memberPlans";

export const MIDNIGHT_UNLIMITED_START_ISO = "2026-12-01T00:00:00+09:00";
export const MIDNIGHT_UNLIMITED_END_ISO = "2026-12-01T03:00:00+09:00";

const START_MS = Date.parse(MIDNIGHT_UNLIMITED_START_ISO);
const END_MS = Date.parse(MIDNIGHT_UNLIMITED_END_ISO);
const PAGE = 1000;

export type MidnightPlanMember = {
  id: string;
  member_code?: string | null;
  name?: string | null;
  membership_status?: string | null;
  is_active?: boolean | null;
  membership_plan?: string | null;
};

export function midnightUnlimitedWindow(now: Date): "before" | "open" | "after" {
  const ms = now.getTime();
  if (!Number.isFinite(ms) || ms < START_MS) return "before";
  if (ms >= END_MS) return "after";
  return "open";
}

/** 月10回は30分通い放題、月20回は60分通い放題。月4回・退会・それ以外はそのまま。 */
export function midnightUnlimitedPlan(member: MidnightPlanMember): "unlimited_30" | "session_60" | null {
  if (!member.id) return null;
  const raw = member.membership_status;
  const status = resolveMembershipStatus(
    raw === "active" || raw === "hiatus" || raw === "withdrawn" ? raw : null,
    member.is_active !== false
  );
  if (status === "withdrawn") return null;
  const plan = parseMembershipPlan(member.membership_plan);
  if (plan === "monthly_10") return "unlimited_30";
  if (plan === "monthly_20") return "session_60";
  return null;
}

export function selectMidnightUnlimitedChanges<T extends MidnightPlanMember>(
  members: T[]
): Array<T & { nextPlan: "unlimited_30" | "session_60" }> {
  const selected: Array<T & { nextPlan: "unlimited_30" | "session_60" }> = [];
  for (const member of members) {
    const nextPlan = midnightUnlimitedPlan(member);
    if (!nextPlan) continue;
    selected.push({ ...member, nextPlan });
  }
  selected.sort((a, b) => String(a.member_code ?? "").localeCompare(String(b.member_code ?? ""), "ja"));
  return selected;
}

async function loadMembers(supabase: SupabaseClient): Promise<MidnightPlanMember[]> {
  const out: MidnightPlanMember[] = [];
  let from = 0;
  const select = "id, member_code, name, membership_status, is_active, membership_plan";
  for (;;) {
    const { data, error } = await (supabase as any)
      .from("members")
      .select(select)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...((data ?? []) as MidnightPlanMember[]));
    if (!data || data.length < PAGE) break;
    from += PAGE;
  }
  const { count, error } = await (supabase as any).from("members").select("id", { count: "exact", head: true });
  if (error) throw error;
  if (count == null || count !== out.length) {
    throw new Error(`members count=${count ?? "null"} fetched=${out.length}`);
  }
  return out;
}

async function updatePlans(
  supabase: SupabaseClient,
  ids: string[],
  fromPlan: MembershipPlan,
  toPlan: "unlimited_30" | "session_60"
): Promise<Array<{ id: string; member_code: string | null }>> {
  const updated: Array<{ id: string; member_code: string | null }> = [];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    const { data, error } = await (supabase as any)
      .from("members")
      .update({ membership_plan: toPlan, updated_at: new Date().toISOString() })
      .in("id", chunk)
      .eq("membership_plan", fromPlan)
      .select("id, member_code");
    if (error) throw error;
    for (const row of data ?? []) {
      updated.push({ id: String(row.id), member_code: row.member_code ?? null });
    }
  }
  return updated;
}

export async function applyMidnightUnlimitedPlans(
  supabase: SupabaseClient,
  opts: { dryRun: boolean }
): Promise<{
  ok: boolean;
  dryRun: boolean;
  monthly10: number;
  monthly20: number;
  updated30: number;
  updated60: number;
  memberCodes: string[];
}> {
  const members = await loadMembers(supabase);
  const changes = selectMidnightUnlimitedChanges(members);
  const to30 = changes.filter((member) => member.nextPlan === "unlimited_30");
  const to60 = changes.filter((member) => member.nextPlan === "session_60");
  const summary = {
    ok: true,
    dryRun: opts.dryRun,
    monthly10: to30.length,
    monthly20: to60.length,
    updated30: 0,
    updated60: 0,
    memberCodes: changes.map((member) => String(member.member_code ?? "").trim().toUpperCase()).filter(Boolean),
  };
  if (opts.dryRun) return summary;

  const updated30 = await updatePlans(
    supabase,
    to30.map((member) => member.id),
    "monthly_10",
    "unlimited_30"
  );
  const updated60 = await updatePlans(
    supabase,
    to60.map((member) => member.id),
    "monthly_20",
    "session_60"
  );
  summary.updated30 = updated30.length;
  summary.updated60 = updated60.length;
  summary.memberCodes = [...updated30, ...updated60]
    .map((row) => String(row.member_code ?? "").trim().toUpperCase())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "ja"));
  return summary;
}
