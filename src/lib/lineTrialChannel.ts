/** 体験予約用の公式LINE。会員用チャネルとは別アカウント。 */
export type TrialLineChannelKey =
  | "trial_ebisu"
  | "trial_ueno"
  | "trial_sakuragicho"
  | "trial_shinjuku"
  | "trial_fukuoka";

export const TRIAL_LINE_CHANNEL_KEYS: TrialLineChannelKey[] = [
  "trial_ebisu",
  "trial_ueno",
  "trial_sakuragicho",
  "trial_shinjuku",
  "trial_fukuoka",
];

type TrialLineChannelDef = {
  key: TrialLineChannelKey;
  storeName: string;
  secretEnv: string;
  tokenEnv: string;
};

const TRIAL_LINE_CHANNEL_DEFS: TrialLineChannelDef[] = [
  { key: "trial_ebisu", storeName: "恵比寿", secretEnv: "LINE_TRIAL_CHANNEL_SECRET_EBISU", tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_EBISU" },
  { key: "trial_ueno", storeName: "上野", secretEnv: "LINE_TRIAL_CHANNEL_SECRET_UENO", tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_UENO" },
  {
    key: "trial_sakuragicho",
    storeName: "桜木町",
    secretEnv: "LINE_TRIAL_CHANNEL_SECRET_SAKURAGICHO",
    tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_SAKURAGICHO",
  },
  {
    key: "trial_shinjuku",
    storeName: "新宿",
    secretEnv: "LINE_TRIAL_CHANNEL_SECRET_SHINJUKU",
    tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_SHINJUKU",
  },
  {
    key: "trial_fukuoka",
    storeName: "福岡",
    secretEnv: "LINE_TRIAL_CHANNEL_SECRET_FUKUOKA",
    tokenEnv: "LINE_TRIAL_CHANNEL_ACCESS_TOKEN_FUKUOKA",
  },
];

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
  return TRIAL_LINE_CHANNEL_DEFS.map((channel) => ({
    key: channel.key,
    storeName: channel.storeName,
    secret: process.env[channel.secretEnv],
    token: process.env[channel.tokenEnv],
  }));
}

/** リンクに店舗が無い既存の上野店URLは、上野の体験用として読む。 */
export function trialLineChannelByKey(raw: unknown): TrialLineChannelConfig | null {
  const key = String(raw ?? "").trim();
  const configs = getTrialLineChannelConfigs();
  if (!key) return configs.find((channel) => channel.key === "trial_ueno") ?? null;
  return configs.find((channel) => channel.key === key) ?? null;
}

const TRIAL_IG_SLUGS: Record<string, TrialLineChannelKey> = {
  ebisu: "trial_ebisu",
  ueno: "trial_ueno",
  sakuragicho: "trial_sakuragicho",
  shinjuku: "trial_shinjuku",
  fukuoka: "trial_fukuoka",
};

export function trialIgSlugForChannel(key: TrialLineChannelKey): string | null {
  return Object.entries(TRIAL_IG_SLUGS).find(([, value]) => value === key)?.[0] ?? null;
}

/** インスタのストーリーに貼る、店舗ごとの公開リンク。 */
export function trialIgStore(raw: unknown): { slug: string; key: TrialLineChannelKey; storeName: string } | null {
  const slug = String(raw ?? "").trim();
  const key = TRIAL_IG_SLUGS[slug];
  if (!key) return null;
  const storeName = TRIAL_LINE_CHANNEL_DEFS.find((channel) => channel.key === key)?.storeName ?? "";
  if (!storeName) return null;
  return { slug, key, storeName };
}

export function trialLineSourceTag(key: TrialLineChannelKey): string {
  return `trial_line_${key.slice("trial_".length)}`;
}

export function trialChannelKeyFromNotes(notes: string): TrialLineChannelKey | null {
  const tag = notes.match(/(?:^|\|)created_from=(trial_line_[a-z0-9_]+)(?:\||$)/)?.[1] ?? "";
  if (!tag.startsWith("trial_line_")) return null;
  const key = `trial_${tag.slice("trial_line_".length)}`;
  return isTrialLineChannelKey(key) ? key : null;
}
