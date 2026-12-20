import { getAppUrl } from "./constants";
import { trialIgSlugForChannel, type TrialLineChannelKey } from "./lineTrialChannel";

export const TRIAL_RAIN_PREVIEW_TEXT = "雨の日は、おうちでパーソナルに変更できます☔️";

export const TRIAL_RAIN_MEDIA_DIR = "/trial-broadcast/rain-20261220";

export const TRIAL_RAIN_NAMED_EXCLUSIONS: Record<TrialLineChannelKey, string[]> = {
  trial_ebisu: ["にしかわみなこ"],
  trial_ueno: ["☆*:.｡.yoko.｡.:*☆"],
  trial_shinjuku: ["あやと", "松浦大樹"],
  trial_sakuragicho: [],
  trial_fukuoka: [],
};

export const TRIAL_RAIN_MEMBER_EXCLUSIONS: Record<TrialLineChannelKey, string[]> = {
  trial_ebisu: [],
  trial_ueno: [],
  trial_shinjuku: ["SHI037"],
  trial_sakuragicho: [],
  trial_fukuoka: [],
};

export const TRIAL_RAIN_NAMED_AUDIENCE = "rain-20261220-named";

export const TRIAL_RAIN_RETRY_KEY: Record<TrialLineChannelKey, string> = {
  trial_ebisu: "a1b0c202-1220-4a01-a001-000000000001",
  trial_ueno: "a1b0c202-1220-4a01-a001-000000000002",
  trial_sakuragicho: "a1b0c202-1220-4a01-a001-000000000003",
  trial_shinjuku: "a1b0c202-1220-4a01-a001-000000000004",
  trial_fukuoka: "a1b0c202-1220-4a01-a001-000000000005",
};

export function trialRainClaimId(channel: TrialLineChannelKey): string {
  return `bc20261220-${channel}`;
}

export function trialRainBroadcastText(): string {
  return [
    "こんばんは！Abodyのともきです😊",
    "",
    "今日は雨ですね☔️",
    "",
    "Abodyでは、雨の日に無理してジムまで来ていただく必要はありません！",
    "",
    "店舗でご予約されていても、当日にオンラインパーソナルへ変更することが可能です🙌",
    "",
    "実はAbodyには、オンラインを活用しながらボディメイクされている会員様もいらっしゃいます！",
    "",
    "オンラインでも毎回マンツーマンで、一人ひとりの目標や身体に合わせてメニューを組み、フォームまでしっかりサポートしています💪",
    "",
    "・雨の日は自宅でトレーニング",
    "・仕事で疲れた日はストレッチ",
    "・時間に余裕がある日は店舗でトレーニング",
    "",
    "その日の気分や身体の状態、ライフスタイルに合わせて自由に通い方を変えられます！",
    "",
    "僕たちが大切にしているのは、ストレスなく運動を継続できることです。",
    "",
    "無理なく続けられる環境をつくり、気づいたら運動が習慣になっていて、身体も変わっている。",
    "",
    "そんなボディメイクをAbodyではサポートしています🔥",
    "",
    "━━━━━━━━━━",
    "",
    "Abodyは【受け放題 × 個室 × 毎回マンツーマン】",
    "",
    "🟢 月額30,800円（税込）",
    "🟢 パーソナルストレッチも受け放題",
    "🟢 店舗とオンラインの併用可能",
    "🟢 当日のオンライン変更もOK",
    "🟢 一人ひとりに合わせたメニュー",
    "",
    "【体験予約はこちら】",
  ].join("\n");
}

export function trialRainFormUrl(channel: TrialLineChannelKey, origin = getAppUrl()): string | null {
  const slug = trialIgSlugForChannel(channel);
  if (!slug) return null;
  return `${origin.replace(/\/$/, "")}/trial-booking/ig/${slug}`;
}

export function trialRainMediaUrls(origin = getAppUrl()) {
  const base = `${origin.replace(/\/$/, "")}${TRIAL_RAIN_MEDIA_DIR}`;
  return {
    rainImage: `${base}/rain.jpg`,
    serviceImage: `${base}/service.jpg`,
    video: `${base}/online.mp4`,
    videoPreview: `${base}/online-preview.jpg`,
  };
}

export function buildTrialRainBroadcastMessages(input: {
  channel: TrialLineChannelKey;
  origin?: string;
}): Record<string, unknown>[] {
  const origin = input.origin ?? getAppUrl();
  const formUrl = trialRainFormUrl(input.channel, origin);
  if (!formUrl) return [];
  const media = trialRainMediaUrls(origin);
  return [
    { type: "image", originalContentUrl: media.rainImage, previewImageUrl: media.rainImage },
    { type: "image", originalContentUrl: media.serviceImage, previewImageUrl: media.serviceImage },
    { type: "video", originalContentUrl: media.video, previewImageUrl: media.videoPreview },
    { type: "text", text: trialRainBroadcastText() },
    {
      type: "flex",
      altText: TRIAL_RAIN_PREVIEW_TEXT,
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
              text: "体験予約はこちらからどうぞ。第1希望から第3希望まで選べます。",
              wrap: true,
              size: "sm",
            },
            {
              type: "button",
              style: "primary",
              margin: "lg",
              action: {
                type: "uri",
                label: "体験予約はこちら",
                uri: formUrl,
              },
            },
          ],
        },
      },
    },
  ];
}

export function trialRainAudienceExclusion(audienceGroupIds: number[]): Record<string, unknown> | undefined {
  const ids = [...new Set(audienceGroupIds.filter((id) => Number.isInteger(id) && id > 0))];
  if (ids.length === 0) return undefined;
  if (ids.length === 1) {
    return { type: "operator", not: { type: "audience", audienceGroupId: ids[0] } };
  }
  return {
    type: "operator",
    not: {
      type: "operator",
      or: ids.map((audienceGroupId) => ({ type: "audience", audienceGroupId })),
    },
  };
}

export function trialRainNarrowcastBody(
  messages: Record<string, unknown>[],
  audienceGroupIds: number[]
): Record<string, unknown> {
  const body: Record<string, unknown> = { messages };
  const recipient = trialRainAudienceExclusion(audienceGroupIds);
  if (recipient) body.recipient = recipient;
  return body;
}

export function sumAudienceCounts(rows: { count: number | null }[]): number | null {
  if (rows.some((row) => row.count == null)) return null;
  return rows.reduce((sum, row) => sum + (row.count ?? 0), 0);
}
