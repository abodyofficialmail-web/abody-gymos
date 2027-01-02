import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { hasSupportInboxAccess } from "@/lib/support/supportInboxGate";
import { getPilotSupportThreadForAdmin } from "@/lib/support/supportRepository";

const schema = z.object({
  staff_rating: z.union([z.literal(-1), z.literal(1)]),
  staff_feedback: z.string().trim().min(1).max(1000).optional(),
});

export async function POST(req: Request, { params }: { params: { runId: string } }) {
  if (!(await hasSupportInboxAccess())) {
    return NextResponse.json({ error: "support_inbox_unauthorized" }, { status: 401 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  try {
    const supabase = createSupabaseServiceClient();
    const { data: run } = await (supabase as any)
      .from("support_ai_runs")
      .select("id, thread_id")
      .eq("id", params.runId)
      .maybeSingle();
    if (!run) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const thread = await getPilotSupportThreadForAdmin(supabase, run.thread_id);
    if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });

    const { data, error } = await (supabase as any)
      .from("support_ai_runs")
      .update({
        staff_rating: parsed.data.staff_rating,
        staff_feedback: parsed.data.staff_feedback ?? null,
      })
      .eq("id", params.runId)
      .select("id, staff_rating, staff_feedback")
      .single();
    if (error || !data) return NextResponse.json({ error: "support_ai_feedback_failed" }, { status: 500 });
    return NextResponse.json({ ai_run: data });
  } catch {
    return NextResponse.json({ error: "support_ai_feedback_failed" }, { status: 500 });
  }
}
