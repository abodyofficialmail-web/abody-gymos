import { NextResponse } from "next/server";
import { sendPhase1Push } from "@/lib/notifications/sendSupportReplyPush";
import { isPushConfigured } from "@/lib/notifications/webPush";
import { resolvePhase1PilotMember } from "@/lib/phase1PilotServer";

export async function POST() {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return NextResponse.json({ error: pilot.error }, { status: pilot.status });
  if (!isPushConfigured()) return NextResponse.json({ error: "push_not_configured" }, { status: 503 });
  try {
    const result = await sendPhase1Push({
      supabase: pilot.supabase,
      memberId: pilot.member.id,
      memberCode: pilot.member.memberCode,
      category: "test",
      dedupeKey: `phase1-test:${pilot.member.id}:${Date.now()}`,
      title: "ABODY LAB",
      body: "テスト通知です",
      deepLink: "/member/support",
    });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "push_test_failed" }, { status: 500 });
  }
}
