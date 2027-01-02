import { NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { generateSupportAiDraft } from "@/lib/support/supportAi";
import { hasSupportInboxAccess } from "@/lib/support/supportInboxGate";
import {
  getPilotMemberSupportSummary,
  getPilotSupportThreadForAdmin,
} from "@/lib/support/supportRepository";

export async function POST(_req: Request, { params }: { params: { threadId: string } }) {
  if (!(await hasSupportInboxAccess())) {
    return NextResponse.json({ error: "support_inbox_unauthorized" }, { status: 401 });
  }
  try {
    const supabase = createSupabaseServiceClient();
    const existing = await getPilotSupportThreadForAdmin(supabase, params.threadId);
    if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const summary = await getPilotMemberSupportSummary(supabase);
    const trigger = [...existing.messages].reverse().find((message) => message.sender_type === "member") ?? null;

    const generated = await generateSupportAiDraft({
      messages: existing.messages,
      category: existing.thread.category,
      storeName: summary?.store_name ?? null,
      nextReservationAt: summary?.next_reservation?.start_at ?? null,
      latestKarteSummary: summary?.latest_karte?.summary ?? null,
      planLabel: summary?.plan_label ?? null,
    });

    const now = new Date().toISOString();
    const { data: run, error } = await (supabase as any)
      .from("support_ai_runs")
      .insert({
        thread_id: params.threadId,
        trigger_message_id: trigger?.id ?? null,
        status: generated ? "completed" : "failed",
        category: generated?.result.category ?? null,
        priority: generated?.result.priority ?? null,
        summary: generated?.result.summary ?? null,
        draft_reply: generated?.result.draft_reply ?? null,
        confidence: generated?.result.confidence ?? null,
        model: generated?.model ?? null,
        prompt_version: "phase1-v1",
        input_hash: generated?.inputHash ?? null,
        error_code: generated ? null : "ai_not_configured_or_failed",
        completed_at: now,
      })
      .select(
        "id, thread_id, status, category, priority, summary, draft_reply, confidence, model, staff_rating, staff_feedback, created_at"
      )
      .single();
    if (error || !run) return NextResponse.json({ error: "support_ai_run_save_failed" }, { status: 500 });
    if (!generated) {
      return NextResponse.json({ error: "ai_not_configured_or_failed", ai_run: run }, { status: 503 });
    }

    await (supabase as any)
      .from("support_threads")
      .update({
        category: generated.result.category,
        priority: generated.result.priority,
        updated_at: now,
      })
      .eq("id", params.threadId);
    return NextResponse.json({ ai_run: run });
  } catch {
    return NextResponse.json({ error: "support_ai_draft_failed" }, { status: 500 });
  }
}
