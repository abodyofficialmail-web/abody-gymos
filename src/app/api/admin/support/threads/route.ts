import { NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { hasSupportInboxAccess } from "@/lib/support/supportInboxGate";
import {
  getPilotMemberSupportSummary,
  listPilotSupportThreadsForAdmin,
} from "@/lib/support/supportRepository";

export async function GET(req: Request) {
  if (!(await hasSupportInboxAccess())) {
    return NextResponse.json({ error: "support_inbox_unauthorized" }, { status: 401 });
  }
  try {
    const supabase = createSupabaseServiceClient();
    const status = new URL(req.url).searchParams.get("status");
    const [threads, summary] = await Promise.all([
      listPilotSupportThreadsForAdmin(supabase, status),
      getPilotMemberSupportSummary(supabase),
    ]);
    return NextResponse.json({ threads, summary });
  } catch {
    return NextResponse.json({ error: "support_inbox_fetch_failed" }, { status: 500 });
  }
}
