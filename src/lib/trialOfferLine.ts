export type TrialOfferCard = {
  dateLabel: string;
  timeLabel: string;
  replyText: string;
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
            data: `offer|${card.replyText}`.slice(0, 300),
            displayText: card.replyText.slice(0, 300),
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

/** 本文のあとに、横スライドの予約カードを1通で返す。 */
export function buildTrialOfferMessages(input: {
  text: string;
  storeName: string;
  cards: TrialOfferCard[];
  altText?: string;
}): object[] {
  const storeName = input.storeName.trim() || "店舗";
  return [
    { type: "text", text: input.text },
    {
      type: "flex",
      altText: trialOfferAltText(input.text, input.altText),
      contents: {
        type: "carousel",
        contents: input.cards.map((card) => slotBubble(storeName, card)),
      },
    },
  ];
}
