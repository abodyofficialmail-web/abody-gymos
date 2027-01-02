import { NextResponse } from "next/server";
import { resolvePhase1PilotMember } from "@/lib/phase1PilotServer";

export async function POST(_req: Request, { params }: { params: { eventId: string } }) {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return NextResponse.json({ error: pilot.error }, { status: pilot.status });
  const { data, error } = await (pilot.supabase as any)
    .from("notification_events")
    .update({ opened_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq("id", params.eventId)
    .eq("member_id", pilot.member.id)
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: "notification_open_failed" }, { status: 500 });
  if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
