import { NextResponse } from "next/server";
import { z } from "zod";
import { findPhase1PilotMemberId } from "@/lib/phase1PilotServer";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { SUPPORT_CATEGORIES } from "@/lib/support/supportAi";
import { hasSupportInboxAccess } from "@/lib/support/supportInboxGate";
import {
  getPilotMemberSupportSummary,
  getPilotSupportThreadForAdmin,
} from "@/lib/support/supportRepository";

const patchSchema = z
  .object({
    status: z.enum(["waiting_staff", "waiting_member", "resolved"]).optional(),
    category: z.enum(SUPPORT_CATEGORIES).optional(),
    priority: z.enum(["normal", "high"]).optional(),
    assigned_trainer_id: z.string().uuid().nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export async function GET(_req: Request, { params }: { params: { threadId: string } }) {
  if (!(await hasSupportInboxAccess())) {
    return NextResponse.json({ error: "support_inbox_unauthorized" }, { status: 401 });
  }
  try {
    const supabase = createSupabaseServiceClient();
    const result = await getPilotSupportThreadForAdmin(supabase, params.threadId);
    if (!result) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const now = new Date().toISOString();
    await (supabase as any)
      .from("support_threads")
      .update({ staff_last_read_at: now, updated_at: now })
      .eq("id", params.threadId);
    const [{ data: aiRuns }, summary] = await Promise.all([
      (supabase as any)
        .from("support_ai_runs")
        .select(
          "id, thread_id, status, category, priority, summary, draft_reply, confidence, model, staff_rating, staff_feedback, created_at"
        )
        .eq("thread_id", params.threadId)
        .order("created_at", { ascending: false })
        .limit(5),
      getPilotMemberSupportSummary(supabase),
    ]);
    return NextResponse.json({ ...result, ai_runs: aiRuns ?? [], summary });
  } catch {
    return NextResponse.json({ error: "support_thread_fetch_failed" }, { status: 500 });
  }
}

export async function PATCH(req: Request, { params }: { params: { threadId: string } }) {
  if (!(await hasSupportInboxAccess())) {
    return NextResponse.json({ error: "support_inbox_unauthorized" }, { status: 401 });
  }
  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  try {
    const supabase = createSupabaseServiceClient();
    const pilotMemberId = await findPhase1PilotMemberId(supabase);
    if (!pilotMemberId) return NextResponse.json({ error: "not_found" }, { status: 404 });

    if (parsed.data.assigned_trainer_id) {
      const { data: trainer } = await (supabase as any)
        .from("trainers")
        .select("id")
        .eq("id", parsed.data.assigned_trainer_id)
        .eq("is_active", true)
        .maybeSingle();
      if (!trainer) return NextResponse.json({ error: "trainer_not_found" }, { status: 404 });
    }

    const now = new Date().toISOString();
    const { data, error } = await (supabase as any)
      .from("support_threads")
      .update({
        ...parsed.data,
        resolved_at: parsed.data.status === "resolved" ? now : parsed.data.status ? null : undefined,
        updated_at: now,
      })
      .eq("id", params.threadId)
      .eq("member_id", pilotMemberId)
      .select("*")
      .maybeSingle();
    if (error) return NextResponse.json({ error: "support_thread_update_failed" }, { status: 500 });
    if (!data) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json({ thread: data });
  } catch {
    return NextResponse.json({ error: "support_thread_update_failed" }, { status: 500 });
  }
}
