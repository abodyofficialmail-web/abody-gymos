import { pushKarteReportToTrainerGroup } from "@/lib/dailyKarteGroupSend";
import { getTrialLineChannelConfigs, trialChannelKeyFromNotes } from "@/lib/lineTrialChannel";
import { pushLineTextAsChunks } from "@/lib/lineMessagingPush";
import { insertReservationChangeLog, requestUserAgent } from "@/lib/reservationChangeLog";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import {
  noteField,
  rowsToRelease,
  trialConfirmCustomerLine,
  trialConfirmTrainerGroupLine,
} from "@/lib/trialBookingConfirm";
import { trialGuestName, trialIgBookingId, trialKindLabel, trialLineUserId } from "@/lib/trialBookingInbox";
import { sendTrialJoinEmail } from "@/lib/trialBookingJoin";

export const runtime = "nodejs";
export const maxDuration = 60;

type ReservationRow = {
  id: string;
  guest_name: string | null;
  start_at: string;
  end_at: string;
  status: string;
  notes: string | null;
  blocks_capacity: boolean | null;
  store_id: string;
  trainer_id: string | null;
};

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { reservationId?: string; trainerId?: string } | null;
  const reservationId = String(body?.reservationId ?? "");
  const trainerId = String(body?.trainerId ?? "");
  if (!reservationId || !trainerId) {
    return Response.json({ error: "日時と担当を選んでください。" }, { status: 400 });
  }

  let supabase: ReturnType<typeof createSupabaseServiceClient>;
  try {
    supabase = createSupabaseServiceClient();
  } catch {
    return Response.json({ error: "体験予約を読み込めませんでした。" }, { status: 500 });
  }

  const chosen = await supabase
    .from("reservations")
    .select("id, guest_name, start_at, end_at, status, notes, blocks_capacity, store_id, trainer_id")
    .eq("id", reservationId)
    .maybeSingle();
  if (chosen.error || !chosen.data) return Response.json({ error: "この体験予約は見つかりません。" }, { status: 404 });
  const row = chosen.data as ReservationRow;
  const notes = String(row.notes ?? "");
  const lineUserId = trialLineUserId(notes);
  const igId = trialIgBookingId(notes);
  const personId = igId || lineUserId;
  const channelKey = trialChannelKeyFromNotes(notes);
  if (!channelKey || !personId) {
    return Response.json({ error: "この体験予約は見つかりません。" }, { status: 404 });
  }
  if (String(row.status) === "cancelled") return Response.json({ error: "この希望は取り消されています。" }, { status: 409 });
  if (row.blocks_capacity === true) return Response.json({ error: "すでに確定しています。" }, { status: 409 });

  const trainer = await supabase.from("trainers").select("id, display_name, is_active").eq("id", trainerId).maybeSingle();
  if (trainer.error || !trainer.data || trainer.data.is_active === false) {
    return Response.json({ error: "担当トレーナーを選んでください。" }, { status: 400 });
  }
  const trainerName = String(trainer.data.display_name ?? "").trim() || "担当";

  const overlap = await supabase
    .from("reservations")
    .select("id, blocks_capacity, status")
    .eq("trainer_id", trainerId)
    .neq("id", reservationId)
    .lt("start_at", row.end_at)
    .gt("end_at", row.start_at);
  if (overlap.error) return Response.json({ error: "担当の予定を確認できませんでした。" }, { status: 500 });
  const blocked = (overlap.data ?? []).some((item) => item.blocks_capacity !== false && String(item.status) !== "cancelled");
  if (blocked) return Response.json({ error: "この時間は担当トレーナーの別の予約と重なっています。" }, { status: 409 });

  const store = await supabase.from("stores").select("id, name").eq("id", row.store_id).maybeSingle();
  const channel = getTrialLineChannelConfigs().find((item) => item.key === channelKey);
  const storeName = String(store.data?.name ?? channel?.storeName ?? "").trim();
  const name = trialGuestName(row.guest_name);
  const kind = trialKindLabel(noteField(notes, "kind"));
  const phone = noteField(notes, "phone");
  const email = noteField(notes, "email");
  const joinCode = noteField(notes, "join");

  const held = await supabase
    .from("reservations")
    .update({ trainer_id: trainerId, blocks_capacity: true, guest_name: name.slice(0, 80) })
    .eq("id", reservationId)
    .eq("blocks_capacity", false)
    .select("id");
  if (held.error || (held.data ?? []).length === 0) {
    return Response.json({ error: "すでに確定しています。" }, { status: 409 });
  }

  const siblings = await supabase
    .from("reservations")
    .select("id, notes, status, blocks_capacity")
    .ilike("notes", igId ? `*ig=${igId}*` : `*line=${lineUserId}*`)
    .neq("status", "cancelled");
  const releaseIds = siblings.error ? [] : rowsToRelease(siblings.data ?? [], reservationId, personId);
  if (siblings.error) {
    await restoreChoice(supabase, reservationId, row.guest_name);
    return Response.json({ error: "ほかの希望を確認できませんでした。" }, { status: 500 });
  }
  if (releaseIds.length > 0) {
    const released = await supabase.from("reservations").update({ status: "cancelled" }).in("id", releaseIds);
    if (released.error) {
      await restoreChoice(supabase, reservationId, row.guest_name);
      return Response.json({ error: "ほかの希望を取り消せませんでした。" }, { status: 500 });
    }
  }

  try {
    await insertReservationChangeLog(supabase, {
      reservation_id: reservationId,
      member_id: null,
      action: "create",
      source: "admin_dashboard",
      actor_type: "trainer",
      actor_id: trainerId,
      actor_label: trainerName,
      after_status: "confirmed",
      after_start_at: row.start_at,
      after_end_at: row.end_at,
      after_store_id: row.store_id,
      user_agent: requestUserAgent(request),
    });
    for (const id of releaseIds) {
      await insertReservationChangeLog(supabase, {
        reservation_id: id,
        member_id: null,
        action: "cancel",
        source: "admin_dashboard",
        actor_type: "trainer",
        actor_id: trainerId,
        actor_label: trainerName,
        before_status: "confirmed",
        after_status: "cancelled",
        user_agent: requestUserAgent(request),
      });
    }
  } catch (error) {
    console.error("trial-booking confirm log", error instanceof Error ? error.message : error);
    if (releaseIds.length > 0) await supabase.from("reservations").update({ status: "confirmed" }).in("id", releaseIds);
    await restoreChoice(supabase, reservationId, row.guest_name);
    return Response.json({ error: "操作の記録に失敗したため、確定を取り消しました。" }, { status: 500 });
  }

  const customerText = trialConfirmCustomerLine({
    name,
    storeName,
    startAt: row.start_at,
    endAt: row.end_at,
  });
  const token = channel?.token ?? null;
  const customer = lineUserId ? await pushLineTextAsChunks(token, lineUserId, customerText) : null;
  const join = !lineUserId && email && joinCode
    ? await sendTrialJoinEmail({
        to: email,
        name,
        storeName,
        startAt: row.start_at,
        endAt: row.end_at,
        trainerName,
        code: joinCode,
        token,
      })
    : null;
  const groupText = [
    trialConfirmTrainerGroupLine({
      storeName,
      name,
      phone,
      email,
      kind,
      startAt: row.start_at,
      endAt: row.end_at,
      trainerName,
    }),
    join ? (join.ok ? "公式LINE案内：メールで送りました" : "公式LINE案内：メールを送れませんでした") : "",
    join?.addUrl ? `公式LINE：${join.addUrl}` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const group = await pushKarteReportToTrainerGroup(groupText);
  return Response.json({
    ok: true,
    customerLine: customer ? customer.ok : null,
    trainerGroup: group.ok,
    contact: lineUserId ? "line" : "phone",
    emailSent: join ? join.ok : null,
  });
}

async function restoreChoice(
  supabase: ReturnType<typeof createSupabaseServiceClient>,
  reservationId: string,
  guestName: string | null
) {
  await supabase
    .from("reservations")
    .update({ trainer_id: null, blocks_capacity: false, guest_name: guestName })
    .eq("id", reservationId);
}
