/** 体験予約用の公式LINE。会員用チャネルとは別アカウント。 */
export type TrialLineChannelKey = "trial_ueno";

export const TRIAL_LINE_CHANNEL_KEYS: TrialLineChannelKey[] = ["trial_ueno"];

export type TrialLineChannelConfig = {
  key: TrialLineChannelKey;
  storeName: string;
  secret?: string;
  token?: string;
};

export function isTrialLineChannelKey(raw: unknown): raw is TrialLineChannelKey {
  return TRIAL_LINE_CHANNEL_KEYS.includes(String(raw ?? "") as TrialLineChannelKey);
}

/** 会員向けの追加数に、体験用アカウントの追加を混ぜない */
export function countsAsMemberLineFollow(channelKey: unknown): boolean {
  return !isTrialLineChannelKey(channelKey);
}

export function getTrialLineChannelConfigs(): TrialLineChannelConfig[] {
  return [
    {
      key: "trial_ueno",
      storeName: "上野",
      secret: process.env.LINE_TRIAL_CHANNEL_SECRET_UENO,
      token: process.env.LINE_TRIAL_CHANNEL_ACCESS_TOKEN_UENO,
    },
  ];
}
