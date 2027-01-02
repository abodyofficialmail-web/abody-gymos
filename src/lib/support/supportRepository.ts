import { findPhase1PilotMemberId } from "@/lib/phase1PilotServer";
import type { createSupabaseServiceClient } from "@/lib/supabase/admin";

type Supabase = ReturnType<typeof createSupabaseServiceClient>;

export type SupportThreadRow = {
  id: string;
  member_id: string;
  store_id: string | null;
  assigned_trainer_id: string | null;
  status: "waiting_staff" | "waiting_member" | "resolved";
  category: string;
  priority: string;
  subject: string | null;
  last_message_at: string;
  last_member_message_at: string | null;
  last_staff_message_at: string | null;
  member_last_read_at: string | null;
  staff_last_read_at: string | null;
  first_response_at: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
};

export type SupportMessageRow = {
  id: string;
  thread_id: string;
  sender_type: "member" | "staff" | "system";
  sender_trainer_id: string | null;
  sender_label: string | null;
  body: string;
  created_at: string;
};

function summarizeKarte(content: string): string {
  const lines = content
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const feedbackIndex = lines.findIndex((line) => line.includes("【トレーナーからのフィードバック】"));
  const feedback = feedbackIndex >= 0 ? lines.slice(feedbackIndex + 1).find((line) => !line.startsWith("【")) : null;
  const menu = lines.filter((line) => line.startsWith("■")).slice(0, 3).join(" / ");
  const part = lines.find((line) => line.startsWith("部位:")) ?? null;
  const summary = [part, menu, feedback].filter(Boolean).join("。");
  return (summary || lines.find((line) => !line.startsWith("【")) || "カルテ記録があります").slice(0, 240);
}

export async function listSupportThreads(
  supabase: Supabase,
  memberId: string,
  status?: string | null
): Promise<Array<SupportThreadRow & { last_message: string | null; unread: boolean }>> {
  let query = (supabase as any)
    .from("support_threads")
    .select("*")
    .eq("member_id", memberId)
    .order("last_message_at", { ascending: false })
    .limit(50);
  if (status && ["waiting_staff", "waiting_member", "resolved"].includes(status)) {
    query = query.eq("status", status);
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const threads = (data ?? []) as SupportThreadRow[];
  if (threads.length === 0) return [];

  const { data: messages, error: messageError } = await (supabase as any)
    .from("support_messages")
    .select("thread_id, body, sender_type, created_at")
    .in(
      "thread_id",
      threads.map((thread) => thread.id)
    )
    .order("created_at", { ascending: false })
    .limit(200);
  if (messageError) throw new Error(messageError.message);

  const lastByThread = new Map<string, { body: string; sender_type: string; created_at: string }>();
  for (const message of messages ?? []) {
    if (!lastByThread.has(message.thread_id)) lastByThread.set(message.thread_id, message);
  }

  return threads.map((thread) => {
    const last = lastByThread.get(thread.id);
    const unreadForMember =
      Boolean(thread.last_staff_message_at) &&
      (!thread.member_last_read_at || thread.last_staff_message_at! > thread.member_last_read_at);
    return {
      ...thread,
      last_message: last?.body?.slice(0, 160) ?? null,
      unread: unreadForMember,
    };
  });
}

export async function getSupportThreadForMember(
  supabase: Supabase,
  memberId: string,
  threadId: string
): Promise<{ thread: SupportThreadRow; messages: SupportMessageRow[] } | null> {
  const { data: thread, error } = await (supabase as any)
    .from("support_threads")
    .select("*")
    .eq("id", threadId)
    .eq("member_id", memberId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!thread) return null;
  const { data: messages, error: messageError } = await (supabase as any)
    .from("support_messages")
    .select("id, thread_id, sender_type, sender_trainer_id, sender_label, body, created_at")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true })
    .limit(200);
  if (messageError) throw new Error(messageError.message);
  return { thread: thread as SupportThreadRow, messages: (messages ?? []) as SupportMessageRow[] };
}

export async function getPilotSupportThreadForAdmin(
  supabase: Supabase,
  threadId: string
): Promise<{ thread: SupportThreadRow; messages: SupportMessageRow[] } | null> {
  const pilotMemberId = await findPhase1PilotMemberId(supabase);
  if (!pilotMemberId) return null;
  return getSupportThreadForMember(supabase, pilotMemberId, threadId);
}

export async function listPilotSupportThreadsForAdmin(
  supabase: Supabase,
  status?: string | null
): Promise<Array<SupportThreadRow & { last_message: string | null; unread: boolean }>> {
  const pilotMemberId = await findPhase1PilotMemberId(supabase);
  if (!pilotMemberId) return [];
  const threads = await listSupportThreads(supabase, pilotMemberId, status);
  return threads.map((thread) => ({
    ...thread,
    unread:
      Boolean(thread.last_member_message_at) &&
      (!thread.staff_last_read_at || thread.last_member_message_at! > thread.staff_last_read_at),
  }));
}

export async function getPilotMemberSupportSummary(supabase: Supabase) {
  const pilotMemberId = await findPhase1PilotMemberId(supabase);
  if (!pilotMemberId) return null;

  const [{ data: member }, { data: reservations }, { data: notes }, { data: trainers }] = await Promise.all([
    (supabase as any)
      .from("members")
      .select("member_code, store_id, membership_plan, plan")
      .eq("id", pilotMemberId)
      .maybeSingle(),
    (supabase as any)
      .from("reservations")
      .select("start_at, end_at, store_id, status")
      .eq("member_id", pilotMemberId)
      .neq("status", "cancelled")
      .order("start_at", { ascending: false })
      .limit(50),
    (supabase as any)
      .from("client_notes")
      .select("date, store_id, trainer_id, content")
      .eq("member_id", pilotMemberId)
      .order("date", { ascending: false })
      .limit(1),
    (supabase as any)
      .from("trainers")
      .select("id, display_name")
      .eq("is_active", true)
      .order("display_name", { ascending: true })
      .limit(100),
  ]);

  const storeIds = Array.from(
    new Set(
      [member?.store_id, ...(reservations ?? []).map((row: any) => row.store_id), notes?.[0]?.store_id].filter(Boolean)
    )
  );
  const { data: stores } = storeIds.length
    ? await (supabase as any).from("stores").select("id, name").in("id", storeIds)
    : { data: [] };
  const storeName = (id: string | null | undefined) =>
    (stores ?? []).find((store: any) => store.id === id)?.name ?? null;
  const trainerName = (id: string | null | undefined) =>
    (trainers ?? []).find((trainer: any) => trainer.id === id)?.display_name ?? null;

  const now = Date.now();
  const sortedReservations = [...(reservations ?? [])].sort(
    (a: any, b: any) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime()
  );
  const next = sortedReservations.find((row: any) => new Date(row.start_at).getTime() >= now) ?? null;
  const lastVisit =
    [...sortedReservations].reverse().find((row: any) => new Date(row.start_at).getTime() < now) ?? null;
  const latestNote = notes?.[0] ?? null;

  return {
    member_code: member?.member_code ?? "EBI020",
    store_name: storeName(member?.store_id),
    plan_label: member?.membership_plan ?? member?.plan ?? null,
    next_reservation: next
      ? { start_at: next.start_at, end_at: next.end_at, store_name: storeName(next.store_id) }
      : null,
    last_visit_at: lastVisit?.start_at ?? null,
    latest_karte: latestNote
      ? {
          date: latestNote.date,
          store_name: storeName(latestNote.store_id),
          trainer_name: trainerName(latestNote.trainer_id),
          summary: summarizeKarte(String(latestNote.content ?? "")),
        }
      : null,
    trainers: (trainers ?? []).map((trainer: any) => ({
      id: trainer.id,
      display_name: trainer.display_name,
    })),
  };
}
