import { NextResponse } from "next/server";
import { resolvePhase1PilotMember } from "@/lib/phase1PilotServer";
import { getSupportThreadForMember } from "@/lib/support/supportRepository";

export async function GET(_req: Request, { params }: { params: { threadId: string } }) {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return NextResponse.json({ error: pilot.error }, { status: pilot.status });
  try {
    const result = await getSupportThreadForMember(pilot.supabase, pilot.member.id, params.threadId);
    if (!result) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "support_thread_fetch_failed" }, { status: 500 });
  }
}
