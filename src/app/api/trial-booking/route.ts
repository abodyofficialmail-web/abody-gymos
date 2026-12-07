import { randomUUID } from "crypto";
import { DateTime } from "luxon";
import { trialIgStore, trialLineChannelByKey, trialLineSourceTag } from "@/lib/lineTrialChannel";
import { insertReservationChangeLog, requestUserAgent } from "@/lib/reservationChangeLog";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { sendPlainEmail } from "@/lib/email";
import { trialBookingReceiptLine, trialBookingThanksEmail } from "@/lib/trialBookingReceipt";
import { isTrialEmail, makeTrialJoinCode, normalizeTrialEmail, trialJoinLinks } from "@/lib/trialBookingJoin";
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
    ch?: string;
    from?: string;
    store?: string;
    name?: string;
    phone?: string;
    email?: string;
    kind?: string;
    choices?: ChoiceInput[];
  } | null;
  const fromInstagram = body?.from === "ig";
  const igStore = fromInstagram ? trialIgStore(body?.store) : null;
  const userId = String(body?.u ?? "");
  const encoded = String(body?.s ?? "");
  const sig = String(body?.sig ?? "");
  const channel = fromInstagram ? trialLineChannelByKey(igStore?.key) : trialLineChannelByKey(body?.ch);
  const secret = channel?.secret ?? "";
  const state = decodeSurveyState(encoded);
  if (!channel || (fromInstagram ? !igStore : !verifySurveyLink(userId, encoded, sig, secret) || !state || !sendsBookingForm(state.when))) {
    return Response.json({ error: "無効なリンクです。" }, { status: 400 });
  }
  const igId = fromInstagram ? randomUUID() : "";
  const joinCode = fromInstagram ? makeTrialJoinCode() : "";

  const name = String(body?.name ?? "").trim().slice(0, 40);
  const phone = String(body?.phone ?? "").trim().replace(/[^\d]/g, "").slice(0, 13);
  const email = normalizeTrialEmail(String(body?.email ?? ""));
  const kind = body?.kind === "stretch" || body?.kind === "both" || body?.kind === "either" ? body.kind : body?.kind === "training" ? "training" : "";
  const kindText = kind === "stretch" ? "ストレッチ" : kind === "both" || kind === "either" ? "トレーニングとストレッチ" : kind === "training" ? "トレーニング" : "";
  const parsed = (Array.isArray(body?.choices) ? body.choices : []).slice(0, 3).map(parseChoice);
  if (!name || !kindText || parsed.length !== 3 || parsed.some((choice) => !choice)) {
    return Response.json({ error: "お名前、体験内容、第1希望から第3希望までの日時を確認してください。" }, { status: 400 });
  }
  if (fromInstagram ? phone.length < 10 || phone.length > 13 : String(body?.phone ?? "").trim() && phone.length < 10) {
    return Response.json({ error: "電話番号を確認してください。" }, { status: 400 });
  }
  if (fromInstagram && !isTrialEmail(email)) {
    return Response.json({ error: "メールアドレスを確認してください。" }, { status: 400 });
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
    return Response.json({ error: `${channel.storeName}店を読み込めませんでした。` }, { status: 500 });
  }
  const { data: store, error: storeErr } = await supabase.from("stores").select("id, name").eq("name", channel.storeName).maybeSingle();
  if (storeErr || !store) return Response.json({ error: `${channel.storeName}店を読み込めませんでした。` }, { status: 500 });

  // reservation_status に requested は無い。枠を押さえない confirmed で候補を残す。
  if (!fromInstagram) {
  const prior = await supabase
    .from("reservations")
    .select("id, notes, blocks_capacity")
    .ilike("notes", `*line=${userId}*`)
    .eq("blocks_capacity", false)
    .neq("status", "cancelled");
  if (prior.error) {
    console.error("trial-booking prior", prior.error.code, prior.error.message);
    return Response.json({ error: "候補の確認に失敗しました。" }, { status: 500 });
  }
  const priorIds = (prior.data ?? [])
    .filter((row) => {
      const notes = String(row.notes ?? "");
      return notes.includes(`created_from=${trialLineSourceTag(channel.key)}`) && notes.includes(`line=${userId}|`) && row.blocks_capacity === false;
    })
    .map((row) => String(row.id));
  if (priorIds.length > 0) {
    const removed = await supabase.from("reservations").delete().in("id", priorIds);
    if (removed.error) return Response.json({ error: "前の候補を更新できませんでした。" }, { status: 500 });
  }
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
        status: "confirmed",
        notes: `created_from=${trialLineSourceTag(channel.key)}|${fromInstagram ? `ig=${igId}` : `line=${userId}`}|rank=${index + 1}|kind=${kind}|phone=${phone}|${fromInstagram ? `email=${email}|join=${joinCode}|` : ""}choices=${choiceStamp}`,
      })
      .select("id")
      .single();
    if (inserted.error || !inserted.data) {
      console.error("trial-booking insert", inserted.error?.code, inserted.error?.message);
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
        after_status: "confirmed",
        after_start_at: choice.start.toUTC().toISO(),
        after_end_at: choice.end.toUTC().toISO(),
        after_store_id: store.id,
        user_agent: requestUserAgent(request),
      });
    } catch (error) {
      console.error("trial-booking log", error instanceof Error ? error.message : error);
      await supabase.from("reservations").delete().in("id", created);
      return Response.json({ error: "候補の記録に失敗しました。もう一度押してください。" }, { status: 500 });
    }
  }

  if (!fromInstagram && channel.token) {
    const receipt = trialBookingReceiptLine({
      name,
      storeName: channel.storeName,
      kindText,
      choices: [
        choices[0].start.setLocale("ja").toFormat("M月d日（ccc）HH:mm"),
        choices[1].start.setLocale("ja").toFormat("M月d日（ccc）HH:mm"),
        choices[2].start.setLocale("ja").toFormat("M月d日（ccc）HH:mm"),
      ],
    });
    await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: { Authorization: `Bearer ${channel.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        to: userId,
        messages: [
          {
            type: "text",
            text: receipt,
          },
        ],
      }),
    });
  }
  let lineUrl = "";
  if (fromInstagram) {
    const thanks = trialBookingThanksEmail({
      name,
      storeName: channel.storeName,
      kindText,
      choices: [
        choices[0].start.setLocale("ja").toFormat("M月d日（ccc）HH:mm"),
        choices[1].start.setLocale("ja").toFormat("M月d日（ccc）HH:mm"),
        choices[2].start.setLocale("ja").toFormat("M月d日（ccc）HH:mm"),
      ],
    });
    await sendPlainEmail({ to: email, subject: thanks.subject, text: thanks.text });
    lineUrl = (await trialJoinLinks(channel.token ?? null, joinCode))?.messageUrl ?? "";
  }
  return Response.json({ ok: true, choices: labels, lineUrl });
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
