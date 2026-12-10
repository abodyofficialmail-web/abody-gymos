import { YEAR_REVIEW_ACCENT, YEAR_REVIEW_INTRO, YEAR_REVIEW_TITLE } from "@/lib/yearReview2027";

export const YEAR_REVIEW_INVITE_ALT = "【2027年の目標アンケート】ご回答をお願いします";

export function buildYearReviewInviteMessages(surveyUrl: string) {
  const text = `${YEAR_REVIEW_TITLE}\n\n${YEAR_REVIEW_INTRO}\n\n▼アンケートはこちら\n${surveyUrl}`;
  return [
    { type: "text" as const, text },
    {
      type: "flex" as const,
      altText: YEAR_REVIEW_INVITE_ALT,
      contents: {
        type: "bubble" as const,
        size: "mega" as const,
        body: {
          type: "box" as const,
          layout: "vertical" as const,
          spacing: "md" as const,
          contents: [
            {
              type: "text" as const,
              text: "2027年の目標と、これからのAbody",
              weight: "bold" as const,
              size: "lg" as const,
              color: "#1e293b",
              wrap: true,
            },
            {
              type: "text" as const,
              text: "今年の変化と、来年こうなりたいことを教えてください。必須は2問です。",
              wrap: true,
              size: "sm" as const,
              color: "#334155",
            },
          ],
        },
        footer: {
          type: "box" as const,
          layout: "vertical" as const,
          contents: [
            {
              type: "button" as const,
              style: "primary" as const,
              color: YEAR_REVIEW_ACCENT,
              height: "sm" as const,
              action: {
                type: "uri" as const,
                label: "アンケートに答える",
                uri: surveyUrl,
              },
            },
          ],
        },
      },
    },
  ];
}
