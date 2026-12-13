import type { SupabaseClient } from "@supabase/supabase-js";
import { effectiveBookingCapacity } from "./bookingStoreCapacity";
import { trialOfferShiftContext } from "./onShiftTrainers";
import { trialLineSourceTag, type TrialLineChannelKey } from "./lineTrialChannel";
import { insertReservationChangeLog } from "./reservationChangeLog";
import { trialGuestName, trialKindLabel } from "./trialBookingInbox";
import {
  noteField,
  trialConfirmCustomerLine,
  trialConfirmTrainerGroupLine,
} from "./trialBookingConfirm";

type OfferRow = {
  id: string;
  guest_name: string | null;
  notes: string | null;
  status: string;
  blocks_capacity: boolean | null;
  start_at: string;
  end_at: string;
  trainer_id: string | null;
};

export async function confirmTrialOfferSlot(params: {
  supabase: SupabaseClient;
  channelKey: TrialLineChannelKey;
  storeName: string;
  lineUserId: string;
  displayName: string;
  startAt: string;
  endAt: string;
  /** 会員の空きを塞がず、このカードからだけ詳細を返す。 */
  test?: boolean;
}): Promise<{ ok: true; customerText: string; groupText: string } | { ok: false; text: string }> {
  const source = trialLineSourceTag(params.channelKey);
  const storeResult = await params.supabase.from("stores").select("id, name").eq("name", params.storeName).maybeSingle();
  if (storeResult.error || !storeResult.data) return { ok: false, text: "店舗を確認できませんでした。もう一度押してください。" };
  const storeId = String(storeResult.data.id);

  const owned = await params.supabase
    .from("reservations")
    .select("id, guest_name, notes, status, blocks_capacity, start_at, end_at, trainer_id")
    .ilike("notes", `%line=${params.lineUserId}|%`)
    .neq("status", "cancelled")
    .limit(30);
  if (owned.error) return { ok: false, text: "予約を確認できませんでした。もう一度押してください。" };
  const mine = ((owned.data ?? []) as OfferRow[]).filter((row) => String(row.notes ?? "").includes(`created_from=${source}`));
  if (params.test) return confirmTestOffer({ ...params, source, storeId, mine });
  const held = mine.find((row) => row.blocks_capacity === true);
  if (held && sameInstant(held.start_at, params.startAt) && sameInstant(held.end_at, params.endAt)) {
    return {
      ok: true,
      customerText: `すでにこの内容で確定しています。\n\n${heldCustomerText(held, params.storeName, params.displayName)}`,
      groupText: "",
    };
  }

  const overlap = await params.supabase
    .from("reservations")
    .select("id, status, blocks_capacity, trainer_id")
    .eq("store_id", storeId)
    .lt("start_at", params.endAt)
    .gt("end_at", params.startAt)
    .neq("status", "cancelled");
  if (overlap.error) return { ok: false, text: "空きを確認できませんでした。もう一度押してください。" };
  const ownIds = new Set(mine.map((row) => row.id));
  const blockingCount = (overlap.data ?? []).filter(
    (row) => row.blocks_capacity !== false && !ownIds.has(String(row.id))
  ).length;
  const shift = await trialOfferShiftContext(params.supabase, storeId, params.startAt, params.endAt);
  if (shift.windowTrainerIds.length === 0) {
    return { ok: false, text: "この時間は店舗の営業時間外のため、確定できません。別のカードを選んでください。" };
  }
  const capacity = effectiveBookingCapacity({
    storeName: params.storeName,
    trainerCount: shift.windowTrainerIds.length,
  });
  if (blockingCount >= capacity) {
    return { ok: false, text: "この時間はすでに予約が入っています。別のカードを選んでください。" };
  }
  const duringBreak = shift.freeTrainerIds.length === 0;
  const cover = duringBreak ? await daikiTrainer(params.supabase) : null;
  const trainerId = shift.freeTrainerIds[0] ?? cover?.id ?? null;
  const trainerName = duringBreak ? "だいき" : "";

  const sample = mine[0];
  const notes = String(sample?.notes ?? "");
  const name = trialGuestName(sample?.guest_name ?? null);
  const guestName = name !== "名前なし" ? name : params.displayName.trim() || "お客";
  const phone = noteField(notes, "phone");
  const email = noteField(notes, "email");
  const kindKey = noteField(notes, "kind");
  const kind = trialKindLabel(kindKey);

  const inserted = await params.supabase
    .from("reservations")
    .insert({
      store_id: storeId,
      member_id: null,
      trainer_id: trainerId,
      guest_name: guestName.slice(0, 80),
      blocks_capacity: true,
      start_at: params.startAt,
      end_at: params.endAt,
      session_type: "store",
      status: "confirmed",
      notes: `created_from=${source}|line=${params.lineUserId}|rank=1|kind=${kindKey}|phone=${phone}|email=${email}|offer=card`,
    })
    .select("id")
    .single();
  if (inserted.error || !inserted.data) return { ok: false, text: "予約を保存できませんでした。もう一度押してください。" };
  const reservationId = String(inserted.data.id);

  try {
    await insertReservationChangeLog(params.supabase, {
      reservation_id: reservationId,
      member_id: null,
      action: "create",
      source: "member_page",
      actor_type: "member",
      actor_label: `体験確定 ${guestName}`,
      after_status: "confirmed",
      after_start_at: params.startAt,
      after_end_at: params.endAt,
      after_store_id: storeId,
    });
  } catch (error) {
    console.error("trial offer log", error instanceof Error ? error.message : error);
  }

  const releaseIds = mine.map((row) => row.id);
  if (releaseIds.length > 0) {
    await params.supabase.from("reservations").update({ status: "cancelled" }).in("id", releaseIds);
  }

  const customerText = trialConfirmCustomerLine({
    name: guestName,
    storeName: params.storeName,
    startAt: params.startAt,
    endAt: params.endAt,
  });
  const groupText = trialConfirmTrainerGroupLine({
    storeName: params.storeName,
    name: guestName,
    phone,
    email,
    kind,
    startAt: params.startAt,
    endAt: params.endAt,
    trainerName,
  });
  return { ok: true, customerText, groupText };
}

async function confirmTestOffer(params: {
  supabase: SupabaseClient;
  source: string;
  storeId: string;
  storeName: string;
  lineUserId: string;
  displayName: string;
  startAt: string;
  endAt: string;
  mine: OfferRow[];
}): Promise<{ ok: true; customerText: string; groupText: string } | { ok: false; text: string }> {
  const guestName = params.displayName.trim() || "お客";
  const customerText = trialConfirmCustomerLine({
    name: guestName,
    storeName: params.storeName,
    startAt: params.startAt,
    endAt: params.endAt,
  });
  const existing = params.mine.find(
    (row) =>
      String(row.notes ?? "").includes("offer=test") &&
      sameInstant(row.start_at, params.startAt) &&
      sameInstant(row.end_at, params.endAt)
  );
  if (existing) return { ok: true, customerText, groupText: "" };

  const inserted = await params.supabase
    .from("reservations")
    .insert({
      store_id: params.storeId,
      member_id: null,
      trainer_id: null,
      guest_name: guestName.slice(0, 80),
      blocks_capacity: false,
      start_at: params.startAt,
      end_at: params.endAt,
      session_type: "store",
      status: "confirmed",
      notes: `created_from=${params.source}|line=${params.lineUserId}|rank=1|kind=|phone=|email=|offer=test`,
    })
    .select("id")
    .single();
  if (inserted.error || !inserted.data) return { ok: false, text: "予約を保存できませんでした。もう一度押してください。" };

  try {
    await insertReservationChangeLog(params.supabase, {
      reservation_id: String(inserted.data.id),
      member_id: null,
      action: "create",
      source: "member_page",
      actor_type: "member",
      actor_label: `体験テスト ${guestName}`,
      after_status: "confirmed",
      after_start_at: params.startAt,
      after_end_at: params.endAt,
      after_store_id: params.storeId,
    });
  } catch (error) {
    console.error("trial offer test log", error instanceof Error ? error.message : error);
  }
  return { ok: true, customerText, groupText: "" };
}

async function daikiTrainer(supabase: SupabaseClient): Promise<{ id: string } | null> {
  const listed = await supabase
    .from("trainers")
    .select("id, display_name")
    .eq("is_active", true)
    .or("display_name.ilike.%ダイキ%,display_name.ilike.%だいき%")
    .limit(8);
  const rows = (listed.data ?? []) as Array<{ id: string; display_name: string | null }>;
  const exact = rows.find((row) => {
    const name = String(row.display_name ?? "").trim();
    return name === "だいき" || name === "ダイキ";
  });
  const id = String((exact ?? rows[0])?.id ?? "");
  return id ? { id } : null;
}

function sameInstant(left: string, right: string): boolean {
  const a = Date.parse(left);
  const b = Date.parse(right);
  return Number.isFinite(a) && a === b;
}

function heldCustomerText(row: OfferRow, storeName: string, displayName: string): string {
  const name = trialGuestName(row.guest_name);
  return trialConfirmCustomerLine({
    name: name !== "名前なし" ? name : displayName || "お客",
    storeName,
    startAt: row.start_at,
    endAt: row.end_at,
  });
}


