import { NextResponse } from "next/server";
import { resolvePhase1PilotMember } from "@/lib/phase1PilotServer";

export async function POST(_req: Request, { params }: { params: { threadId: string } }) {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return NextResponse.json({ error: pilot.error }, { status: pilot.status });
  const now = new Date().toISOString();
  const { data, error } = await (pilot.supabase as any)
    .from("support_threads")
    .update({ member_last_read_at: now, updated_at: now })
    .eq("id", params.threadId)
    .eq("member_id", pilot.member.id)
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: "support_read_failed" }, { status: 500 });
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
