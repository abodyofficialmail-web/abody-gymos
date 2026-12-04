import { DateTime } from "luxon";

const TZ = "Asia/Tokyo";

const KIND_LABEL: Record<string, string> = {
  training: "トレーニング",
  stretch: "ストレッチ",
  both: "トレーニングとストレッチ",
  either: "トレーニングとストレッチ",
};

export type TrialBookingRow = {
  id: string;
  guest_name: string | null;
  start_at: string;
  end_at: string;
  status: string;
  notes: string | null;
  blocks_capacity?: boolean | null;
  created_at: string;
  store_id: string;
};

export type TrialBookingChoice = {
  rank: number;
  label: string;
  held: boolean;
};

export type TrialBookingCard = {
  id: string;
  name: string;
  phone: string;
  kind: string;
  storeName: string;
  receivedLabel: string;
  receivedAt: string;
  held: boolean;
  choices: TrialBookingChoice[];
};

export function groupTrialBookingRows(rows: TrialBookingRow[], storeNames: ReadonlyMap<string, string>): TrialBookingCard[] {
  const groups = new Map<
    string,
    {
      name: string;
      phone: string;
      kind: string;
      storeName: string;
      receivedAt: string;
      choices: TrialBookingChoice[];
    }
  >();

  for (const row of rows) {
    const notes = String(row.notes ?? "");
    if (!notes.includes("created_from=trial_line_ueno")) continue;
    if (String(row.status ?? "") === "cancelled") continue;
    const lineUserId = notes.match(/(?:^|\|)line=([^|]+)/)?.[1] ?? row.id;
    const rank = Number(notes.match(/(?:^|\|)rank=(\d+)/)?.[1] ?? 0);
    const phone = notes.match(/(?:^|\|)phone=([^|]*)/)?.[1] ?? "";
    const kindKey = notes.match(/(?:^|\|)kind=([^|]+)/)?.[1] ?? "";
    const current = groups.get(lineUserId) ?? {
      name: guestName(row.guest_name),
      phone,
      kind: KIND_LABEL[kindKey] ?? (kindKey || "未選択"),
      storeName: storeNames.get(row.store_id) || "上野",
      receivedAt: row.created_at,
      choices: [],
    };
    if (row.created_at > current.receivedAt) current.receivedAt = row.created_at;
    if (!current.phone && phone) current.phone = phone;
    if (current.name === "名前なし") current.name = guestName(row.guest_name);
    current.choices.push({
      rank: rank || current.choices.length + 1,
      label: formatWhen(row.start_at),
      held: row.blocks_capacity === true,
    });
    groups.set(lineUserId, current);
  }

  return [...groups.entries()]
    .map(([id, group]) => ({
      id,
      name: group.name,
      phone: group.phone,
      kind: group.kind,
      storeName: group.storeName,
      receivedAt: group.receivedAt,
      receivedLabel: formatWhen(group.receivedAt),
      held: group.choices.some((choice) => choice.held),
      choices: [...group.choices].sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label, "ja")),
    }))
    .sort((a, b) => (a.receivedAt < b.receivedAt ? 1 : -1));
}

function guestName(value: string | null) {
  const text = String(value ?? "").trim();
  const name = text.split(/・第[123]希望/)[0]?.trim() ?? "";
  return name || "名前なし";
}

function formatWhen(iso: string) {
  const dt = DateTime.fromISO(iso, { setZone: true }).setZone(TZ);
  if (!dt.isValid) return iso;
  return dt.setLocale("ja").toFormat("M/d（ccc） HH:mm");
}
