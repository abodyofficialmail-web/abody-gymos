import { DateTime } from "luxon";
import { trialChannelKeyFromNotes } from "./lineTrialChannel";

const TZ = "Asia/Tokyo";

const KIND_LABEL: Record<string, string> = {
  training: "トレーニング",
  stretch: "ストレッチ",
  both: "トレーニングとストレッチ",
  either: "トレーニングとストレッチ",
  personal: "パーソナルの無料体験のみ予約する",
  coupon: "クーポンを利用して予約する（ストレッチ30分 1,100円）",
};

export type TrialBookingRow = {
  id: string;
  guest_name: string | null;
  start_at: string;
  end_at: string;
  status: string;
  notes: string | null;
  blocks_capacity?: boolean | null;
  trainer_id?: string | null;
  created_at: string;
  store_id: string;
};

export type TrialBookingChoice = {
  reservationId: string;
  rank: number;
  label: string;
  held: boolean;
};

export type TrialBookingCard = {
  id: string;
  name: string;
  phone: string;
  email: string;
  kind: string;
  storeName: string;
  trainerName: string;
  via: "line" | "instagram";
  receivedLabel: string;
  receivedAt: string;
  held: boolean;
  choices: TrialBookingChoice[];
};

export function trialKindLabel(kindKey: string): string {
  return KIND_LABEL[kindKey] ?? (kindKey || "未選択");
}

export function trialGuestName(value: string | null): string {
  const text = String(value ?? "").trim();
  const name = text.split(/・第[123]希望/)[0]?.trim() ?? "";
  return name || "名前なし";
}

export function trialLineUserId(notes: string | null): string {
  return String(notes ?? "").match(/(?:^|\|)line=([^|]+)/)?.[1] ?? "";
}

export function trialIgBookingId(notes: string | null): string {
  return String(notes ?? "").match(/(?:^|\|)ig=([^|]+)/)?.[1] ?? "";
}

export function groupTrialBookingRows(
  rows: TrialBookingRow[],
  storeNames: ReadonlyMap<string, string>,
  trainerNames: ReadonlyMap<string, string> = new Map()
): TrialBookingCard[] {
  const groups = new Map<
    string,
    {
      name: string;
      phone: string;
      email: string;
      kind: string;
      storeName: string;
      trainerName: string;
      via: "line" | "instagram";
      receivedAt: string;
      choices: TrialBookingChoice[];
    }
  >();

  for (const row of rows) {
    const notes = String(row.notes ?? "");
    const channelKey = trialChannelKeyFromNotes(notes);
    if (!channelKey) continue;
    if (String(row.status ?? "") === "cancelled") continue;
    const igId = trialIgBookingId(notes);
    const lineUserId = trialLineUserId(notes);
    const personKey = igId ? `ig:${igId}` : lineUserId || row.id;
    const groupKey = `${channelKey}:${personKey}`;
    const rank = Number(notes.match(/(?:^|\|)rank=(\d+)/)?.[1] ?? 0);
    const phone = notes.match(/(?:^|\|)phone=([^|]*)/)?.[1] ?? "";
    const email = notes.match(/(?:^|\|)email=([^|]*)/)?.[1] ?? "";
    const kindKey = notes.match(/(?:^|\|)kind=([^|]+)/)?.[1] ?? "";
    const current = groups.get(groupKey) ?? {
      name: trialGuestName(row.guest_name),
      phone,
      email,
      kind: trialKindLabel(kindKey),
      storeName: storeNames.get(row.store_id) || "上野",
      trainerName: "",
      via: igId ? "instagram" : "line",
      receivedAt: row.created_at,
      choices: [],
    };
    if (row.created_at > current.receivedAt) current.receivedAt = row.created_at;
    if (!current.phone && phone) current.phone = phone;
    if (!current.email && email) current.email = email;
    if (current.name === "名前なし") current.name = trialGuestName(row.guest_name);
    if (row.blocks_capacity === true && row.trainer_id) {
      current.trainerName = trainerNames.get(row.trainer_id) || current.trainerName;
    }
    current.choices.push({
      reservationId: row.id,
      rank: rank || current.choices.length + 1,
      label: formatWhen(row.start_at),
      held: row.blocks_capacity === true,
    });
    groups.set(groupKey, current);
  }

  return [...groups.entries()]
    .map(([id, group]) => ({
      id,
      name: group.name,
      phone: group.phone,
      email: group.email,
      kind: group.kind,
      storeName: group.storeName,
      trainerName: group.trainerName,
      via: group.via,
      receivedAt: group.receivedAt,
      receivedLabel: formatWhen(group.receivedAt),
      held: group.choices.some((choice) => choice.held),
      choices: [...group.choices].sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, "ja")),
    }))
    .sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1));
}

function formatWhen(iso: string) {
  const dt = DateTime.fromISO(iso, { setZone: true }).setZone(TZ);
  if (!dt.isValid) return iso;
  return dt.setLocale("ja").toFormat("M/d（ccc） HH:mm");
}
