import { DateTime } from "luxon";
import { storeVisitAddressText } from "@/lib/storeAddresses";

const TZ = "Asia/Tokyo";

export type TrialReleaseRow = {
  id: string;
  notes: string | null;
  status: string;
  blocks_capacity?: boolean | null;
};

export function noteField(notes: string, key: string): string {
  return notes.match(new RegExp(`(?:^|\\|)${key}=([^|]*)`))?.[1] ?? "";
}

/** 確定した希望以外の、まだ枠を押さえていない候補。 */
export function rowsToRelease(rows: TrialReleaseRow[], chosenId: string, lineUserId: string): string[] {
  return rows
    .filter((row) => {
      if (row.id === chosenId || !lineUserId) return false;
      if (row.blocks_capacity === true) return false;
      if (String(row.status ?? "") === "cancelled") return false;
      const notes = String(row.notes ?? "");
      return notes.includes("created_from=trial_line_ueno") && notes.includes(`line=${lineUserId}|`);
    })
    .map((row) => row.id);
}

export function trialStoreLabel(storeName: string): string {
  const text = storeName.trim() || "上野";
  return text.endsWith("店") ? text : `${text}店`;
}

export function trialSlotLabel(startAt: string, endAt: string): string {
  const start = DateTime.fromISO(startAt, { setZone: true }).setZone(TZ);
  const end = DateTime.fromISO(endAt, { setZone: true }).setZone(TZ);
  if (!start.isValid || !end.isValid) return startAt;
  return `${start.setLocale("ja").toFormat("M月d日（ccc）")} ${start.toFormat("HH:mm")}〜${end.toFormat("HH:mm")}`;
}

export function trialConfirmCustomerLine(input: {
  storeName: string;
  name: string;
  kind: string;
  startAt: string;
  endAt: string;
  trainerName: string;
}): string {
  const address = storeVisitAddressText(input.storeName);
  const lines = [
    "【ご予約確定】",
    `店舗：${trialStoreLabel(input.storeName)}`,
    `日時：${trialSlotLabel(input.startAt, input.endAt)}`,
    `体験内容：${input.kind}`,
    `担当：${input.trainerName}`,
  ];
  if (address) lines.push("", "📍住所", address);
  lines.push("", "当日は動きやすい服装でお越しください。", "当日の体験楽しみにお待ちしております。");
  return lines.join("\n");
}

export function trialConfirmTrainerGroupLine(input: {
  storeName: string;
  name: string;
  phone: string;
  kind: string;
  startAt: string;
  endAt: string;
  trainerName: string;
}): string {
  const lines = [
    "【体験予約が確定しました】",
    `店舗：${trialStoreLabel(input.storeName)}`,
    `お名前：${input.name}`,
  ];
  if (input.phone) lines.push(`電話：${input.phone}`);
  lines.push(`体験内容：${input.kind}`, `日時：${trialSlotLabel(input.startAt, input.endAt)}`, `担当：${input.trainerName}`);
  return lines.join("\n");
}
