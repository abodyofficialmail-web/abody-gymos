import { DateTime } from "luxon";

const TZ = "Asia/Tokyo";

export type TrialOfferCard = {
  dateLabel: string;
  timeLabel: string;
  startAt: string;
  endAt: string;
  /** 会員の空き枠には出さず、このカードからだけ確定する。 */
  test?: boolean;
};

export type TrialOfferSlot = {
  startAt: string;
  endAt: string;
  test: boolean;
};

export type NamedLineUser = {
  id: string;
  displayName: string;
};

export function normalizeDisplayName(value: string): string {
  return value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
}

export function matchTrialOfferRecipient(
  people: NamedLineUser[],
  query: string
): { ok: true; person: NamedLineUser } | { ok: false; reason: "not_found" | "ambiguous"; names: string[] } {
  const wanted = normalizeDisplayName(query);
  if (!wanted) return { ok: false, reason: "not_found", names: [] };
  const exact = people.filter((person) => normalizeDisplayName(person.displayName) === wanted);
  if (exact.length === 1) return { ok: true, person: exact[0] };
  if (exact.length > 1) return { ok: false, reason: "ambiguous", names: exact.map((person) => person.displayName) };
  const partial = people.filter((person) => normalizeDisplayName(person.displayName).includes(wanted));
  if (partial.length === 1) return { ok: true, person: partial[0] };
  if (partial.length > 1) return { ok: false, reason: "ambiguous", names: partial.map((person) => person.displayName) };
  return { ok: false, reason: "not_found", names: [] };
}

export function trialOfferAskData(startAt: string, endAt: string, test = false): string {
  return test ? `task|${startAt}|${endAt}|t` : `task|${startAt}|${endAt}`;
}

export function trialOfferConfirmData(startAt: string, endAt: string, test = false): string {
  return test ? `tok|${startAt}|${endAt}|t` : `tok|${startAt}|${endAt}`;
}

export function parseTrialOfferSlot(data: string): ({ kind: "ask" | "confirm" } & TrialOfferSlot) | null {
  const [kind, startAt = "", endAt = "", flag = ""] = data.split("|");
  if (kind !== "task" && kind !== "tok") return null;
  if (flag && flag !== "t") return null;
  const start = DateTime.fromISO(startAt, { setZone: true });
  const end = DateTime.fromISO(endAt, { setZone: true });
  if (!start.isValid || !end.isValid || end <= start) return null;
  return {
    kind: kind === "task" ? "ask" : "confirm",
    startAt: start.toUTC().toISO() ?? "",
    endAt: end.toUTC().toISO() ?? "",
    test: flag === "t",
  };
}

export function trialOfferWhenLabels(startAt: string, endAt: string): { dateLabel: string; timeLabel: string } {
  const start = DateTime.fromISO(startAt, { setZone: true }).setZone(TZ);
  const end = DateTime.fromISO(endAt, { setZone: true }).setZone(TZ);
  return {
    dateLabel: start.setLocale("ja").toFormat("M月d日（ccc）"),
    timeLabel: `${start.toFormat("HH:mm")}〜${end.toFormat("HH:mm")}`,
  };
}

export function buildTrialOfferConfirmMessage(input: { storeName: string; test?: boolean } & Omit<TrialOfferSlot, "test">): object {
  const labels = trialOfferWhenLabels(input.startAt, input.endAt);
  return {
    type: "flex",
    altText: `${labels.dateLabel} ${labels.timeLabel} この日時でご予約を確定しますか？`,
    contents: {
      type: "bubble",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "16px",
        contents: [
          { type: "text", text: input.storeName, size: "xs", color: "#64748b" },
          { type: "text", text: labels.dateLabel, weight: "bold", size: "lg", wrap: true },
          { type: "text", text: labels.timeLabel, weight: "bold", size: "xl", color: "#065f46" },
          { type: "text", text: "この日時でご予約を確定しますか？", wrap: true, margin: "lg" },
          {
            type: "button",
            style: "primary",
            color: "#059669",
            margin: "lg",
            action: {
              type: "postback",
              label: "確定する",
              data: trialOfferConfirmData(input.startAt, input.endAt, input.test === true),
            },
          },
        ],
      },
    },
  };
}

function slotBubble(storeName: string, card: TrialOfferCard): object {
  return {
    type: "bubble",
    size: "kilo",
    header: {
      type: "box",
      layout: "vertical",
      backgroundColor: "#059669",
      paddingAll: "16px",
      contents: [
        { type: "text", text: storeName, size: "xs", color: "#d1fae5" },
        { type: "text", text: card.dateLabel, weight: "bold", size: "lg", color: "#ffffff", wrap: true },
      ],
    },
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      paddingAll: "16px",
      contents: [
        { type: "text", text: card.timeLabel, weight: "bold", size: "xl", color: "#065f46" },
        { type: "text", text: "60分 · 体験", size: "xs", color: "#64748b", wrap: true },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      paddingAll: "12px",
      contents: [
        {
          type: "button",
          style: "primary",
          color: "#059669",
          height: "sm",
          action: {
            type: "postback",
            label: "この枠で予約する",
            data: trialOfferAskData(card.startAt, card.endAt, card.test === true),
          },
        },
      ],
    },
  };
}

/** トーク一覧と通知に出る短い文。未指定なら本文の先頭を使う。 */
export function trialOfferAltText(text: string, altText?: string): string {
  const chosen = (altText?.trim() || text.replace(/\n+/g, " ").trim()).slice(0, 400);
  return chosen;
}

export const TRIAL_OFFER_OTHER_DATETIME_TEXT =
  "明日以降比較的ご案内しやすくなっておりますので上記に希望がない場合はこちらのフォームからお気軽にご予約ください☺️";

export function buildTrialOfferOtherDatetimeMessage(url: string, altText?: string): object {
  return {
    type: "flex",
    altText: (altText?.trim() || "別の日時を希望する").slice(0, 400),
    contents: {
      type: "bubble",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        paddingAll: "16px",
        contents: [
          {
            type: "text",
            text: TRIAL_OFFER_OTHER_DATETIME_TEXT,
            wrap: true,
            size: "sm",
          },
          {
            type: "button",
            style: "secondary",
            margin: "lg",
            action: {
              type: "uri",
              label: "別の日時を希望する",
              uri: url,
            },
          },
        ],
      },
    },
  };
}

/** すでにカードを送ったあと、フォームボタンだけを足す。 */
export function buildTrialOfferButtonOnlyMessages(url: string, altText?: string): object[] {
  const otherDatetimeUrl = url.trim();
  if (!otherDatetimeUrl) return [];
  return [buildTrialOfferOtherDatetimeMessage(otherDatetimeUrl, altText)];
}

/** 本文のあとに、横スライドの予約カードを返す。フォームURLがあるときは、そのあとに別日時のボタンを付ける。 */
export function buildTrialOfferMessages(input: {
  text: string;
  storeName: string;
  cards: TrialOfferCard[];
  altText?: string;
  otherDatetimeUrl?: string;
}): object[] {
  const storeName = input.storeName.trim() || "店舗";
  const messages: object[] = [{ type: "text", text: input.text }];
  if (input.cards.length > 0) {
    messages.push({
      type: "flex",
      altText: trialOfferAltText(input.text, input.altText),
      contents: {
        type: "carousel",
        contents: input.cards.map((card) => slotBubble(storeName, card)),
      },
    });
  }
  const otherDatetimeUrl = input.otherDatetimeUrl?.trim() ?? "";
  if (otherDatetimeUrl) messages.push(buildTrialOfferOtherDatetimeMessage(otherDatetimeUrl, input.altText));
  return messages;
}
