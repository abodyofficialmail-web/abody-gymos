import { buildTrialOfferMessages } from "@/lib/trialOfferLine";
import {
  buildTrialOfferDraft,
  buildTrialOfferSlots,
  describeTrialOfferChoices,
  type ProposalBusy,
  type ProposalChoice,
  type ProposalShift,
} from "@/lib/trialOfferProposal";
import { trialChannelKeyFromNotes, trialLineChannelByKey, trialLineSourceTag } from "@/lib/lineTrialChannel";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { trialGuestName, trialLineUserId } from "@/lib/trialBookingInbox";
import { DateTime } from "luxon";

export const runtime = "nodejs";
export const maxDuration = 60;

const TZ = "Asia/Tokyo";

type Row = {
  id: string;
  guest_name: string | null;
  start_at: string;
  end_at: string;
  status: string;
  notes: string | null;
  blocks_capacity: boolean | null;
  store_id: string;
};

function json(body: unknown, status = 200) {
  return Response.json(body, { status });
}

async function loadContext(reservationId: string) {
  const supabase = createSupabaseServiceClient();
  const chosen = await supabase
    .from("reservations")
    .select("id, guest_name, start_at, end_at, status, notes, blocks_capacity, store_id")
    .eq("id", reservationId)
    .maybeSingle();
  if (chosen.error || !chosen.data) return { error: json({ error: "この体験予約は見つかりません。" }, 404) };
  const row = chosen.data as Row;
  const notes = String(row.notes ?? "");
  const channelKey = trialChannelKeyFromNotes(notes);
  const lineUserId = trialLineUserId(notes);
  const channel = trialLineChannelByKey(channelKey);
  if (!channelKey || !channel || !lineUserId) {
    return { error: json({ error: "LINEの体験予約ではないため、カードは送れません。" }, 400) };
  }
  const source = trialLineSourceTag(channelKey);
  const owned = await supabase
    .from("reservations")
    .select("id, guest_name, start_at, end_at, status, notes, blocks_capacity, store_id")
    .ilike("notes", `%line=${lineUserId}|%`)
    .neq("status", "cancelled")
    .limit(30);
  if (owned.error) return { error: json({ error: "体験予約を読み込めませんでした。" }, 500) };
  const mine = ((owned.data ?? []) as Row[]).filter((item) => String(item.notes ?? "").includes(`created_from=${source}`));
  const store = await supabase.from("stores").select("id, name").eq("id", row.store_id).maybeSingle();
  const storeName = String(store.data?.name ?? channel.storeName);
  const choices: ProposalChoice[] = mine
    .map((item) => ({
      rank: Number(String(item.notes ?? "").match(/(?:^|\|)rank=(\d+)/)?.[1] ?? 0) || 99,
      startAt: item.start_at,
      endAt: item.end_at,
    }))
    .sort((a, b) => a.rank - b.rank);
  const dates = [
    ...new Set(
      choices
        .map((choice) => DateTime.fromISO(choice.startAt, { setZone: true }).setZone(TZ).toISODate() ?? "")
        .filter(Boolean)
    ),
  ].sort();
  const shiftsResult = await supabase
    .from("trainer_shifts")
    .select("shift_date, start_local, end_local, status, is_break")
    .eq("store_id", row.store_id)
    .in("shift_date", dates.length > 0 ? dates : ["1970-01-01"])
    .neq("status", "draft");
  if (shiftsResult.error) return { error: json({ error: "シフトを読み込めませんでした。" }, 500) };
  const shifts: ProposalShift[] = (shiftsResult.data ?? [])
    .filter((shift) => shift.is_break !== true)
    .map((shift) => ({
      date: String(shift.shift_date),
      startLocal: String(shift.start_local ?? ""),
      endLocal: String(shift.end_local ?? ""),
    }));
  const rangeStart = dates[0] ? DateTime.fromISO(dates[0], { zone: TZ }).startOf("day").toUTC().toISO() : "";
  const rangeEnd = dates[dates.length - 1]
    ? DateTime.fromISO(dates[dates.length - 1], { zone: TZ }).plus({ days: 1 }).startOf("day").toUTC().toISO()
    : "";
  const ownIds = new Set(mine.map((item) => item.id));
  const busyResult =
    rangeStart && rangeEnd
      ? await supabase
          .from("reservations")
          .select("id, start_at, end_at, blocks_capacity, status")
          .eq("store_id", row.store_id)
          .lt("start_at", rangeEnd)
          .gt("end_at", rangeStart)
          .neq("status", "cancelled")
      : { data: [], error: null };
  if (busyResult.error) return { error: json({ error: "予約を読み込めませんでした。" }, 500) };
  const busy: ProposalBusy[] = (busyResult.data ?? [])
    .filter((item) => item.blocks_capacity !== false && !ownIds.has(String(item.id)))
    .map((item) => ({ startAt: String(item.start_at), endAt: String(item.end_at) }));
  const slots = buildTrialOfferSlots({ storeName, shifts, busy, dates });
  const choiceStatus = describeTrialOfferChoices({ storeName, shifts, busy, choices });
  const name = trialGuestName(mine[0]?.guest_name ?? row.guest_name);
  return { channel, lineUserId, name, storeName, slots, choiceStatus };
}

export async function GET(request: Request) {
  try {
    const reservationId = new URL(request.url).searchParams.get("reservationId")?.trim() ?? "";
    if (!reservationId) return json({ error: "体験予約を選んでください。" }, 400);
    const loaded = await loadContext(reservationId);
    if ("error" in loaded) return loaded.error;
    const selected = loaded.slots.filter((slot) => slot.open).slice(0, 10);
    const draft = buildTrialOfferDraft({
      name: loaded.name,
      storeName: loaded.storeName,
      choices: loaded.choiceStatus,
      slots: selected,
    });
    return json({
      name: loaded.name,
      storeName: loaded.storeName,
      slots: loaded.slots,
      choices: loaded.choiceStatus,
      selected: selected.map((slot) => slot.startAt),
      text: draft.text,
      altText: draft.altText,
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "提案を読み込めませんでした。" }, 500);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as {
      reservationId?: string;
      text?: string;
      altText?: string;
      slots?: string[];
    } | null;
    const reservationId = String(body?.reservationId ?? "").trim();
    const text = String(body?.text ?? "").trim();
    const starts = [...new Set((body?.slots ?? []).map((item) => String(item).trim()).filter(Boolean))];
    if (!reservationId || !text || starts.length === 0 || starts.length > 10) {
      return json({ error: "送る日時を1つから10個まで選んでください。" }, 400);
    }
    const loaded = await loadContext(reservationId);
    if ("error" in loaded) return loaded.error;
    const token = loaded.channel.token?.trim() ?? "";
    if (!token) return json({ error: "体験LINEの送信設定がありません。" }, 500);
    const chosen = starts.map((startAt) => loaded.slots.find((slot) => slot.startAt === startAt && slot.open));
    if (chosen.some((slot) => !slot)) return json({ error: "選べない時間が含まれています。最新の状態にしてください。" }, 409);
    const slots = chosen.filter((slot): slot is NonNullable<typeof slot> => Boolean(slot));
    const draft = buildTrialOfferDraft({
      name: loaded.name,
      storeName: loaded.storeName,
      choices: loaded.choiceStatus,
      slots,
    });
    const messages = buildTrialOfferMessages({
      text,
      altText: String(body?.altText ?? "").trim() || draft.altText,
      storeName: `${loaded.storeName}店`,
      cards: slots.map((slot) => ({
        dateLabel: slot.dateLabel,
        timeLabel: slot.timeLabel,
        startAt: slot.startAt,
        endAt: slot.endAt,
      })),
    });
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ to: loaded.lineUserId, messages }),
    });
    if (!res.ok) return json({ error: "LINEを送れませんでした。" }, 502);
    return json({ ok: true, cards: slots.length });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "提案を送れませんでした。" }, 500);
  }
}
