import { DateTime } from "luxon";
import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";
import { insertReservationChangeLog, requestUserAgent } from "@/lib/reservationChangeLog";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { decodeSurveyState, sendsBookingForm, verifySurveyLink } from "@/lib/trialLineSurvey";

export const runtime = "nodejs";
export const maxDuration = 60;

const TZ = "Asia/Tokyo";

type ChoiceInput = { date?: string; time?: string };

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    u?: string;
    s?: string;
    sig?: string;
    name?: string;
    phone?: string;
    kind?: string;
    choices?: ChoiceInput[];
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
  const phone = String(body?.phone ?? "").trim().replace(/[^\d]/g, "").slice(0, 13);
  const kind = body?.kind === "stretch" || body?.kind === "either" ? body.kind : body?.kind === "training" ? "training" : "";
  const kindText = kind === "stretch" ? "ストレッチ" : kind === "either" ? "どちらでも良い" : kind === "training" ? "トレーニング" : "";
  const parsed = (Array.isArray(body?.choices) ? body.choices : []).slice(0, 3).map(parseChoice);
  if (!name || !kindText || parsed.length !== 3 || parsed.some((choice) => !choice)) {
    return Response.json({ error: "お名前、体験内容、第1希望から第3希望までの日時を確認してください。" }, { status: 400 });
  }
  if (String(body?.phone ?? "").trim() && phone.length < 10) {
    return Response.json({ error: "電話番号を確認してください。" }, { status: 400 });
  }
  const choices = parsed as NonNullable<(typeof parsed)[number]>[];
  const now = DateTime.now().setZone(TZ);
  if (choices.some((choice) => choice.start < now)) {
    return Response.json({ error: "過ぎた日時は選べません。" }, { status: 400 });
  }
  const keys = choices.map((choice) => choice.start.toMillis());
  if (new Set(keys).size !== keys.length) {
    return Response.json({ error: "同じ日時は1つにしてください。" }, { status: 400 });
  }

  const labels = choices.map((choice, index) => `第${index + 1}希望 ${choice.label}`);
  const choiceStamp = choices.map((choice) => choice.start.toUTC().toISO()).join(",");
  let supabase: ReturnType<typeof createSupabaseServiceClient>;
  try {
    supabase = createSupabaseServiceClient();
  } catch {
    return Response.json({ error: "上野店を読み込めませんでした。" }, { status: 500 });
  }
  const { data: store, error: storeErr } = await supabase.from("stores").select("id, name").eq("name", "上野").maybeSingle();
  if (storeErr || !store) return Response.json({ error: "上野店を読み込めませんでした。" }, { status: 500 });

  const prior = await supabase.from("reservations").select("id").ilike("notes", `%line=${userId}%`).eq("status", "requested");
  if (prior.error) return Response.json({ error: "候補の確認に失敗しました。" }, { status: 500 });
  const priorIds = (prior.data ?? []).map((row) => String(row.id));
  if (priorIds.length > 0) {
    const removed = await supabase.from("reservations").delete().in("id", priorIds);
    if (removed.error) return Response.json({ error: "前の候補を更新できませんでした。" }, { status: 500 });
  }

  const created: string[] = [];
  for (const [index, choice] of choices.entries()) {
    const inserted = await supabase
      .from("reservations")
      .insert({
        store_id: store.id,
        member_id: null,
        trainer_id: null,
        guest_name: `${name}・第${index + 1}希望`.slice(0, 80),
        blocks_capacity: false,
        start_at: choice.start.toUTC().toISO()!,
        end_at: choice.end.toUTC().toISO()!,
        session_type: "store",
        status: "requested",
        notes: `created_from=trial_line_ueno|line=${userId}|rank=${index + 1}|kind=${kind}|phone=${phone}|choices=${choiceStamp}`,
      })
      .select("id")
      .single();
    if (inserted.error || !inserted.data) {
      if (created.length > 0) await supabase.from("reservations").delete().in("id", created);
      return Response.json({ error: "候補の保存に失敗しました。" }, { status: 500 });
    }
    const reservationId = String(inserted.data.id);
    created.push(reservationId);
    try {
      await insertReservationChangeLog(supabase, {
        reservation_id: reservationId,
        member_id: null,
        action: "create",
        source: "member_page",
        actor_type: "member",
        actor_label: `体験候補 ${name}`,
        after_status: "requested",
        after_start_at: choice.start.toUTC().toISO(),
        after_end_at: choice.end.toUTC().toISO(),
        after_store_id: store.id,
        user_agent: requestUserAgent(request),
      });
    } catch {
      await supabase.from("reservations").delete().in("id", created);
      return Response.json({ error: "候補の記録に失敗しました。もう一度押してください。" }, { status: 500 });
    }
  }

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
            text: `希望日時を受け付けました。\n上野店\n${name}\n体験内容: ${kindText}\n${labels.join("\n")}\n\nこの中から1つ確定して、ご連絡します。`,
          },
        ],
      }),
    });
  }
  return Response.json({ ok: true, choices: labels });
}

function parseChoice(input: ChoiceInput) {
  const date = String(input?.date ?? "");
  const time = String(input?.time ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const start = DateTime.fromFormat(`${date} ${time}`, "yyyy-MM-dd HH:mm", { zone: TZ });
  if (!start.isValid) return null;
  const end = start.plus({ minutes: 30 });
  return { start, end, label: start.setLocale("ja").toFormat("M/d（ccc） HH:mm") };
}
