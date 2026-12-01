import { DateTime } from "luxon";
import { GET as getAvailableSlots } from "@/app/api/booking-v2/available-slots/route";
import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";
import { deleteUnloggedReservation, insertReservationChangeLog, requestUserAgent } from "@/lib/reservationChangeLog";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { decodeSurveyState, sendsBookingForm, verifySurveyLink } from "@/lib/trialLineSurvey";
import { trainerIdsForStoreSlot } from "@/lib/onShiftTrainers";

export const runtime = "nodejs";
export const maxDuration = 60;

const TZ = "Asia/Tokyo";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    u?: string;
    s?: string;
    sig?: string;
    name?: string;
    start_at?: string;
    end_at?: string;
  } | null;
  const userId = String(body?.u ?? "");
  const encoded = String(body?.s ?? "");
  const sig = String(body?.sig ?? "");
  const secret = process.env.LINE_TRIAL_CHANNEL_SECRET_UENO ?? "";
  const state = decodeSurveyState(encoded);
  if (!verifySurveyLink(userId, encoded, sig, secret) || !state || !sendsBookingForm(state.when)) {
    return Response.json({ error: "無効なリンクです。" }, { status: 400 });
  }
  const name = String(body?.name ?? "").trim().slice(0, 40);
  const startAt = String(body?.start_at ?? "");
  const endAt = String(body?.end_at ?? "");
  const start = DateTime.fromISO(startAt).setZone(TZ);
  const end = DateTime.fromISO(endAt).setZone(TZ);
  if (!name || !start.isValid || !end.isValid || end <= start || start.toISODate() !== end.toISODate()) {
    return Response.json({ error: "お名前と日時を確認してください。" }, { status: 400 });
  }

  const supabase = createSupabaseServiceClient();
  const { data: store, error: storeErr } = await supabase.from("stores").select("id, name").eq("name", "上野").maybeSingle();
  if (storeErr || !store) return Response.json({ error: "上野店を読み込めませんでした。" }, { status: 500 });

  const existing = await supabase
    .from("reservations")
    .select("id")
    .ilike("notes", `%line=${userId}%`)
    .neq("status", "cancelled")
    .gte("start_at", DateTime.now().toUTC().toISO() ?? new Date().toISOString())
    .limit(1);
  if ((existing.data ?? []).length > 0) {
    return Response.json({ error: "すでに体験の予約が入っています。" }, { status: 409 });
  }

  const ymd = start.toISODate()!;
  const slotsRes = await getAvailableSlots(
    new Request(`https://abody-gymos.vercel.app/api/booking-v2/available-slots?store_id=${store.id}&date=${ymd}`)
  );
  const slots = (await slotsRes.json().catch(() => null)) as Array<{ start_at: string; end_at: string }> | null;
  if (!slotsRes.ok || !Array.isArray(slots)) {
    return Response.json({ error: "空き時間を確認できませんでした。" }, { status: 502 });
  }
  const matched = slots.some((slot) => sameInstant(slot.start_at, startAt) && sameInstant(slot.end_at, endAt));
  if (!matched) return Response.json({ error: "この時間は予約できません。別の時間を選んでください。" }, { status: 409 });

  const trainerId = await pickTrainer(supabase, store.id, start.toUTC().toISO()!, end.toUTC().toISO()!);
  if (!trainerId) return Response.json({ error: "この時間の担当が見つかりませんでした。別の時間を選んでください。" }, { status: 409 });

  const notes = `created_from=trial_line_ueno|line=${userId}`;
  const inserted = await supabase
    .from("reservations")
    .insert({
      store_id: store.id,
      member_id: null,
      trainer_id: trainerId,
      guest_name: name,
      blocks_capacity: true,
      start_at: start.toUTC().toISO()!,
      end_at: end.toUTC().toISO()!,
      session_type: "store",
      status: "confirmed",
      notes,
    })
    .select("id, start_at, end_at")
    .single();
  if (inserted.error || !inserted.data) {
    if (inserted.error?.code === "23505") return Response.json({ error: "この時間は予約できません。" }, { status: 409 });
    return Response.json({ error: "予約の保存に失敗しました。" }, { status: 500 });
  }

  try {
    await insertReservationChangeLog(supabase, {
      reservation_id: inserted.data.id,
      member_id: null,
      action: "create",
      source: "member_page",
      actor_type: "member",
      actor_label: `体験 ${name}`,
      after_status: "confirmed",
      after_start_at: inserted.data.start_at,
      after_end_at: inserted.data.end_at,
      after_store_id: store.id,
      user_agent: requestUserAgent(request),
    });
  } catch {
    await deleteUnloggedReservation(supabase, inserted.data.id);
    return Response.json({ error: "予約の記録に失敗しました。もう一度押してください。" }, { status: 500 });
  }

  const when = `${start.setLocale("ja").toFormat("M/d（ccc）")} ${start.toFormat("HH:mm")}〜${end.toFormat("HH:mm")}`;
  const token = getTrialLineChannelConfigs().find((channel) => channel.key === "trial_ueno")?.token;
  if (token) {
    await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        to: userId,
        messages: [
          {
            type: "text",
            text: `ご予約を承りました。\n上野店\n${when}\n${name}`,
          },
        ],
      }),
    });
  }
  return Response.json({ ok: true, when });
}

function sameInstant(a: string, b: string) {
  const left = DateTime.fromISO(a).toMillis();
  const right = DateTime.fromISO(b).toMillis();
  return Number.isFinite(left) && left === right;
}

async function pickTrainer(
  supabase: ReturnType<typeof createSupabaseServiceClient>,
  storeId: string,
  startAt: string,
  endAt: string
) {
  const ids = await trainerIdsForStoreSlot(supabase, storeId, startAt, endAt);
  if (ids.length === 0) return null;
  const busy = await supabase
    .from("reservations")
    .select("trainer_id")
    .eq("store_id", storeId)
    .in("trainer_id", ids)
    .lt("start_at", endAt)
    .gt("end_at", startAt)
    .neq("status", "cancelled");
  const taken = new Set((busy.data ?? []).map((row) => String(row.trainer_id ?? "")));
  return ids.find((id) => !taken.has(id)) ?? null;
}
