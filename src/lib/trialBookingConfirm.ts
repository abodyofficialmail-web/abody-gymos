import { DateTime } from "luxon";
import { trialChannelKeyFromNotes } from "./lineTrialChannel";
import { storeVisitAddressText } from "./storeAddresses";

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
export function rowsToRelease(rows: TrialReleaseRow[], chosenId: string, personId: string): string[] {
  const chosenNotes = String(rows.find((row) => row.id === chosenId)?.notes ?? "");
  const channelKey = trialChannelKeyFromNotes(chosenNotes);
  const field = noteField(chosenNotes, "ig") === personId ? "ig" : "line";
  return rows
    .filter((row) => {
      if (row.id === chosenId || !personId || !channelKey) return false;
      if (row.blocks_capacity === true) return false;
      if (String(row.status ?? "") === "cancelled") return false;
      const notes = String(row.notes ?? "");
      return trialChannelKeyFromNotes(notes) === channelKey && noteField(notes, field) === personId;
    })
    .map((row) => row.id);
}

export function trialStoreLabel(storeName: string): string {
  const text = storeName.trim() || "上野";
  return text.endsWith("店") ? text : `${text}店`;
}

export function trialLineHostName(storeName: string): string {
  return storeName.trim() === "桜木町" ? "たけはる" : "ひろむ";
}

export function trialSlotLabel(startAt: string, endAt: string): string {
  const start = DateTime.fromISO(startAt, { setZone: true }).setZone(TZ);
  const end = DateTime.fromISO(endAt, { setZone: true }).setZone(TZ);
  if (!start.isValid || !end.isValid) return startAt;
  return `${start.setLocale("ja").toFormat("M月d日（ccc）")} ${start.toFormat("HH:mm")}〜${end.toFormat("HH:mm")}`;
}

export function trialConfirmCustomerLine(input: {
  name: string;
  startAt: string;
  endAt: string;
  storeName?: string;
}): string {
  const name = input.name.trim() || "お客";
  const when = trialCustomerWhen(input.startAt, input.endAt);
  const storeName = input.storeName?.trim() || "上野";
  if (storeName !== "上野") return trialConfirmCustomerLineForStore(name, when, storeName);
  return `${name}様
この度は初回体験トレーニングのご予約ありがとうございます。

Abodyのひろむです☺️

詳細を送らせていただきますのでご確認をお願いいたします。

初回無料体験トレーニング
日時：${when}

---------上野店パーソナルorスタジオご来店のお客様———-------

当日は動きやすい服装でタオルを持ってお越しください！
更衣室がございますのでこちらにきて着替えていただいても大丈夫です😊

お履き物は必要ございません！お飲み物はこちらでご用意しております！

当日のトレーニング楽しみにお待ちしております！

住所
〒110-0016 東京都台東区台東４丁目３１−５オリオンビル4F

1階に美容室【EIGHT】が入ってるビル4階です。
左手の通路奥のエレベーターから4階までお上がりください。

JR御徒町駅徒歩3分
東京メトロ日比谷線上野駅徒歩7分`;
}

function trialConfirmCustomerLineForStore(name: string, when: string, storeName: string): string {
  const place = trialStoreLabel(storeName);
  const address = storeVisitAddressText(storeName);
  const lines = [
    `${name}様`,
    "この度は初回体験トレーニングのご予約ありがとうございます。",
    "",
    `Abodyの${trialLineHostName(storeName)}です☺️`,
    "",
    "詳細を送らせていただきますのでご確認をお願いいたします。",
    "",
    "初回無料体験トレーニング",
    `日時：${when}`,
    "",
    `---------${place}パーソナルorスタジオご来店のお客様———-------`,
    "",
    "当日は動きやすい服装でタオルを持ってお越しください！",
    "更衣室がございますのでこちらにきて着替えていただいても大丈夫です😊",
    "",
    "お履き物は必要ございません！お飲み物はこちらでご用意しております！",
    "",
    "当日のトレーニング楽しみにお待ちしております！",
  ];
  const addressLabel = storeName === "新宿" || storeName === "桜木町" || storeName === "恵比寿" ? "📍住所" : "住所";
  if (address) lines.push("", addressLabel, address);
  return lines.join("\n");
}

function trialCustomerWhen(startAt: string, endAt: string): string {
  const start = DateTime.fromISO(startAt, { setZone: true }).setZone(TZ);
  const end = DateTime.fromISO(endAt, { setZone: true }).setZone(TZ);
  if (!start.isValid || !end.isValid) return startAt;
  return `${start.setLocale("ja").toFormat("M月d日")}　（${start.setLocale("ja").toFormat("ccc")}）${start.toFormat("HH:mm")}〜${end.toFormat("HH:mm")}`;
}

export function trialConfirmTrainerGroupLine(input: {
  storeName: string;
  name: string;
  phone: string;
  email?: string;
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
  if (input.email) lines.push(`メール：${input.email}`);
  lines.push(`体験内容：${input.kind}`, `日時：${trialSlotLabel(input.startAt, input.endAt)}`);
  const trainerName = input.trainerName.trim();
  if (trainerName) lines.push(`担当：${trainerName}`);
  return lines.join("\n");
}
