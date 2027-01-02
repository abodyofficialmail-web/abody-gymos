import { NextResponse } from "next/server";
import { z } from "zod";
import { sendPhase1Push } from "@/lib/notifications/sendSupportReplyPush";
import { findPhase1PilotMemberId } from "@/lib/phase1PilotServer";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { hasSupportInboxAccess } from "@/lib/support/supportInboxGate";
import { getPilotSupportThreadForAdmin } from "@/lib/support/supportRepository";

const schema = z.object({
  body: z.string().trim().min(1).max(4000),
  sender_trainer_id: z.string().uuid().nullable().optional(),
  ai_run_id: z.string().uuid().optional(),
});

export async function POST(req: Request, { params }: { params: { threadId: string } }) {
  if (!(await hasSupportInboxAccess())) {
    return NextResponse.json({ error: "support_inbox_unauthorized" }, { status: 401 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  try {
    const supabase = createSupabaseServiceClient();
    const existing = await getPilotSupportThreadForAdmin(supabase, params.threadId);
    if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

    let senderLabel = "Abodyスタッフ";
    if (parsed.data.sender_trainer_id) {
      const { data: trainer } = await (supabase as any)
        .from("trainers")
        .select("display_name")
        .eq("id", parsed.data.sender_trainer_id)
        .eq("is_active", true)
        .maybeSingle();
      if (!trainer) return NextResponse.json({ error: "trainer_not_found" }, { status: 404 });
      senderLabel = String(trainer.display_name || senderLabel);
    }

    const now = new Date().toISOString();
    const { data: message, error } = await (supabase as any)
      .from("support_messages")
      .insert({
        thread_id: params.threadId,
        sender_type: "staff",
        sender_trainer_id: parsed.data.sender_trainer_id ?? null,
        sender_label: senderLabel,
        body: parsed.data.body,
      })
      .select("id, thread_id, sender_type, sender_trainer_id, sender_label, body, created_at")
      .single();
    if (error || !message) return NextResponse.json({ error: "support_reply_failed" }, { status: 500 });

    await (supabase as any)
      .from("support_threads")
      .update({
        status: "waiting_member",
        resolved_at: null,
        last_message_at: now,
        last_staff_message_at: now,
        staff_last_read_at: now,
        first_response_at: existing.thread.first_response_at ?? now,
        updated_at: now,
      })
      .eq("id", params.threadId);

    if (parsed.data.ai_run_id) {
      await (supabase as any)
        .from("support_ai_runs")
        .update({ final_message_id: message.id })
        .eq("id", parsed.data.ai_run_id)
        .eq("thread_id", params.threadId);
    }

    const pilotMemberId = await findPhase1PilotMemberId(supabase);
    let push: { status: string; sent: number } | null = null;
    if (pilotMemberId) {
      try {
        push = await sendPhase1Push({
          supabase,
          memberId: pilotMemberId,
          memberCode: "EBI020",
          category: "support_reply",
          dedupeKey: `support-reply:${message.id}`,
          title: "ABODY LAB",
          body: "相談への返信が届きました",
          deepLink: `/member/support?thread=${params.threadId}`,
        });
      } catch {
        push = { status: "failed", sent: 0 };
      }
    }
    return NextResponse.json({ message, push }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "support_reply_failed" }, { status: 500 });
  }
}
