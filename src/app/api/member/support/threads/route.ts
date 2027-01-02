import { NextResponse } from "next/server";
import { z } from "zod";
import { resolvePhase1PilotMember } from "@/lib/phase1PilotServer";
import { SUPPORT_CATEGORIES } from "@/lib/support/supportAi";
import { listSupportThreads } from "@/lib/support/supportRepository";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status });
}

const createSchema = z.object({
  category: z.enum(SUPPORT_CATEGORIES).default("other"),
  subject: z.string().trim().min(1).max(120).optional(),
  body: z.string().trim().min(1).max(4000),
  client_message_id: z.string().uuid().optional(),
});

export async function GET(req: Request) {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return json({ error: pilot.error }, pilot.status);
  try {
    const status = new URL(req.url).searchParams.get("status");
    const threads = await listSupportThreads(pilot.supabase, pilot.member.id, status);
    return json({ threads });
  } catch {
    return json({ error: "support_threads_fetch_failed" }, 500);
  }
}

export async function POST(req: Request) {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return json({ error: pilot.error }, pilot.status);
  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);

  const now = new Date().toISOString();
  const { data: thread, error: threadError } = await (pilot.supabase as any)
    .from("support_threads")
    .insert({
      member_id: pilot.member.id,
      store_id: pilot.member.storeId,
      category: parsed.data.category,
      subject: parsed.data.subject ?? null,
      status: "waiting_staff",
      last_message_at: now,
      last_member_message_at: now,
      member_last_read_at: now,
      updated_at: now,
    })
    .select("*")
    .single();
  if (threadError || !thread) return json({ error: "support_thread_create_failed" }, 500);

  const { data: message, error: messageError } = await (pilot.supabase as any)
    .from("support_messages")
    .insert({
      thread_id: thread.id,
      sender_type: "member",
      body: parsed.data.body,
      client_message_id: parsed.data.client_message_id ?? null,
    })
    .select("id, thread_id, sender_type, sender_label, body, created_at")
    .single();
  if (messageError || !message) {
    await (pilot.supabase as any).from("support_threads").delete().eq("id", thread.id);
    return json({ error: "support_message_create_failed" }, 500);
  }
  return json({ thread, message }, 201);
}
