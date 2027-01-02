import { NextResponse } from "next/server";
import { z } from "zod";
import { resolvePhase1PilotMember } from "@/lib/phase1PilotServer";
import { getSupportThreadForMember } from "@/lib/support/supportRepository";

const schema = z.object({
  body: z.string().trim().min(1).max(4000),
  client_message_id: z.string().uuid().optional(),
});

export async function POST(req: Request, { params }: { params: { threadId: string } }) {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return NextResponse.json({ error: pilot.error }, { status: pilot.status });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  try {
    const existing = await getSupportThreadForMember(pilot.supabase, pilot.member.id, params.threadId);
    if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

    if (parsed.data.client_message_id) {
      const { data: duplicate } = await (pilot.supabase as any)
        .from("support_messages")
        .select("id, thread_id, sender_type, sender_label, body, created_at")
        .eq("thread_id", params.threadId)
        .eq("client_message_id", parsed.data.client_message_id)
        .maybeSingle();
      if (duplicate) return NextResponse.json({ message: duplicate, duplicate: true });
    }

    const now = new Date().toISOString();
    const { data: message, error } = await (pilot.supabase as any)
      .from("support_messages")
      .insert({
        thread_id: params.threadId,
        sender_type: "member",
        body: parsed.data.body,
        client_message_id: parsed.data.client_message_id ?? null,
      })
      .select("id, thread_id, sender_type, sender_label, body, created_at")
      .single();
    if (error || !message) return NextResponse.json({ error: "support_message_create_failed" }, { status: 500 });

    await (pilot.supabase as any)
      .from("support_threads")
      .update({
        status: "waiting_staff",
        resolved_at: null,
        last_message_at: now,
        last_member_message_at: now,
        member_last_read_at: now,
        updated_at: now,
      })
      .eq("id", params.threadId)
      .eq("member_id", pilot.member.id);
    return NextResponse.json({ message }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "support_message_create_failed" }, { status: 500 });
  }
}
