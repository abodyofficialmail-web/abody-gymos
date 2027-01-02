import { createHmac, timingSafeEqual } from "crypto";
import type { TrialLineChannelKey } from "./lineTrialChannel";
import { trialLineHostName } from "./trialBookingConfirm";
import {
  DEFAULT_TRIAL_BOOKING_MENU_TEMPLATE,
  DEFAULT_TRIAL_GREETING_BOOKING_TEMPLATE,
  DEFAULT_TRIAL_GREETING_TEMPLATE,
  TRIAL_GREETING_CAMPAIGN_TEXT,
  isTrialCampaignActive,
  renderLineCopyTemplate,
} from "./museLineCopy";

export type TrialGender = "m" | "f";
export type TrialExp = "0" | "1" | "2";
export type TrialConcern = "d" | "b" | "p" | "h" | "o";
export type TrialPeriod = "3m" | "6m" | "1y" | "more";
export type TrialTrigger = "u" | "r" | "s" | "c" | "f";
export type TrialWhen = "now" | "next" | "think" | "try";
export type TrialStep = "gender" | "exp" | "concern" | "other" | "period" | "trigger" | "when" | "done";

export type TrialSurveyState = {
  step: TrialStep;
  gender?: TrialGender;
  exp?: TrialExp;
  concerns: TrialConcern[];
  otherText?: string;
  period?: TrialPeriod;
  triggers: TrialTrigger[];
  when?: TrialWhen;
};

export type LineOutbound = Record<string, unknown>;

export type SurveyLinkContext = {
  userId: string;
  origin: string;
  secret: string;
  storeName: string;
  channelKey: TrialLineChannelKey;
};

const STEP_IMAGE: Partial<Record<TrialStep, string>> = {
  gender: "/trial-survey-images/gender-v2.jpg",
  exp: "/trial-survey-images/exp-v2.jpg",
  concern: "/trial-survey-images/concern-v2.jpg",
  period: "/trial-survey-images/period-v2.jpg",
  trigger: "/trial-survey-images/trigger-v2.jpg",
  when: "/trial-survey-images/when-v2.jpg",
};

const CONCERN_ORDER: TrialConcern[] = ["d", "b", "p", "h", "o"];
const TRIGGER_ORDER: TrialTrigger[] = ["u", "r", "s", "c", "f"];

const EXP_LABEL: Record<TrialExp, string> = {
  "0": "ほとんどしていない",
  "1": "前はやっていた",
  "2": "今も続けている",
};
const PERIOD_LABEL: Record<TrialPeriod, string> = {
  "3m": "3ヶ月",
  "6m": "半年",
  "1y": "1年",
  more: "それ以上",
};
const TRIGGER_LABEL: Record<TrialTrigger, string> = {
  u: "受け放題",
  r: "個室でマンツーマン",
  s: "パーソナルストレッチやピラティスもできる",
  c: "キャンペーンをみて",
  f: "知人が受けてて",
};
const WHEN_LABEL: Record<TrialWhen, string> = {
  now: "すぐに",
  next: "来月",
  think: "検討中",
  try: "体験して決めたい",
};

export function emptyTrialSurveyState(): TrialSurveyState {
  return { step: "concern", concerns: [], triggers: [] };
}

export function concernLabel(gender: TrialGender | undefined, code: TrialConcern): string {
  if (code === "d") return "ダイエット";
  if (code === "b") {
    if (gender === "f") return "筋力アップ";
    if (gender === "m") return "バルクアップ";
    return "バルクアップ・筋力アップ";
  }
  if (code === "p") return "姿勢・機能改善";
  if (code === "h") return "トレーニングの習慣化ができない";
  return "その他";
}

export function trialBroadcastPreviewText(): string {
  return "寒さで身体がガチガチな方へ！パーソナルトレーニング+パーソナルストレッチ30分1,100円";
}

export function trialBroadcastText(): string {
  return [
    "こんにちは！Abodyのトレーナー、ともきです😊",
    "",
    "今日は天気も悪く、一段と寒いですね🥶",
    "寒い日が続くと、身体も縮こまってしまいますよね。",
    "",
    "こんな日こそ、一緒に身体を動かしたり、ストレッチで身体をほぐしたりして、気分転換してみませんか？🙌",
    "",
    "今年も残りわずかですが、皆さんが今抱えている身体のお悩みや目標を、ぜひ僕に教えていただきたいと思い、6問のアンケートを用意しました！",
    "",
    "答えてくださった方には、12月29日（火）までのご来店で使えるクーポンをお渡しします🎁",
    "",
    "🏋️ 初回パーソナル体験 無料",
    "🤸 パーソナルストレッチ30分",
    "通常4,400円 → 1,100円",
    "",
    "「仕事で疲れた身体をほぐしたい」「久しぶりに身体を動かしたい」など、どんなきっかけでも大歓迎です！",
    "",
    "もちろん、ストレッチだけのご来店も大歓迎です😊",
    "",
    "今年の残りも、一緒に元気に過ごしましょう💪",
    "",
    "［6問のアンケートに答える］",
  ].join("\n");
}

export function trialStretchCouponText(): string {
  return [
    "クーポンをお渡しします🎁",
    "",
    "パーソナルストレッチ30分",
    "通常4,400円 → 1,100円",
    "",
    "12月29日（火）までのご来店で使えます。",
    "このトークをスタッフに見せてください。",
  ].join("\n");
}

export function trialStretchCouponCard(): LineOutbound {
  return {
    type: "flex",
    altText: "クーポン パーソナルストレッチ30分 通常4,400円 → 1,100円",
    contents: {
      type: "bubble",
      body: {
        type: "box",
        layout: "vertical",
        backgroundColor: "#fff8f6",
        paddingAll: "20px",
        contents: [
          { type: "text", text: "COUPON", size: "xs", weight: "bold", color: "#9d2433" },
          { type: "text", text: "クーポンをお渡しします", weight: "bold", size: "md", wrap: true, margin: "sm" },
          { type: "text", text: "パーソナルストレッチ30分", weight: "bold", size: "xl", wrap: true, margin: "lg" },
          { type: "text", text: "通常 4,400円", size: "sm", color: "#9ca3af", decoration: "line-through", margin: "lg" },
          { type: "text", text: "1,100円", weight: "bold", size: "xxl", color: "#9d2433", margin: "sm" },
          { type: "separator", margin: "lg", color: "#f0d5d8" },
          { type: "text", text: "12月29日（火）までのご来店で使えます。", size: "sm", wrap: true, margin: "lg" },
          { type: "text", text: "このトークをスタッフに見せてください。", size: "xs", color: "#6B7280", wrap: true, margin: "md" },
        ],
      },
    },
  };
}

export function sendsBookingForm(when: TrialWhen | undefined): boolean {
  return when === "now" || when === "think" || when === "try";
}

export function encodeSurveyState(state: TrialSurveyState): string {
  const parts = [`s=${state.step}`];
  if (state.gender) parts.push(`g=${state.gender}`);
  if (state.exp) parts.push(`e=${state.exp}`);
  if (state.concerns.length) parts.push(`c=${state.concerns.join(".")}`);
  if (state.otherText) parts.push(`ot=${encodeURIComponent(state.otherText.slice(0, 40))}`);
  if (state.period) parts.push(`p=${state.period}`);
  if (state.triggers.length) parts.push(`t=${state.triggers.join(".")}`);
  if (state.when) parts.push(`w=${state.when}`);
  return parts.join("&");
}

export function decodeSurveyState(raw: string): TrialSurveyState | null {
  const state = emptyTrialSurveyState();
  const body = raw.trim();
  if (!body) return null;
  for (const part of body.split("&")) {
    const i = part.indexOf("=");
    if (i < 1) continue;
    const key = part.slice(0, i);
    const value = part.slice(i + 1);
    if (key === "s" && isStep(value)) state.step = value;
    if (key === "g" && (value === "m" || value === "f")) state.gender = value;
    if (key === "e" && (value === "0" || value === "1" || value === "2")) state.exp = value;
    if (key === "c") state.concerns = value.split(".").filter(isConcern);
    if (key === "ot" && value) state.otherText = decodeURIComponent(value).slice(0, 40);
    if (key === "p" && isPeriod(value)) state.period = value;
    if (key === "t") state.triggers = value.split(".").filter(isTrigger);
    if (key === "w" && isWhen(value)) state.when = value;
  }
  return state;
}

export type OpeningSurveyOptions = {
  /** DB保存済みの挨拶文テンプレート（無ければデフォルト）。 */
  greetingTemplate?: string;
  /** DB保存済みの予約案内文テンプレート（無ければデフォルト）。 */
  bookingTemplate?: string;
  /** LINEプロフィールの表示名。取得できない場合は空（「あなた」にフォールバック）。 */
  displayName?: string;
  now?: Date;
};

function cleanDisplayName(displayName: string): string {
  return displayName.replace(/[\r\n]/g, "").trim().replace(/さん$/, "");
}

/**
 * 友だち追加時の挨拶文。{name} はLINE表示名で、取得できない場合は
 * 「{name}さん」を「あなた」に置き換えて文が壊れないようにする。
 */
export function trialGreetingText(
  storeName: string,
  displayName = "",
  now: Date = new Date(),
  template: string = DEFAULT_TRIAL_GREETING_TEMPLATE,
): string {
  const name = cleanDisplayName(displayName);
  const vars = {
    name: name || "あなた",
    storeName,
    host: trialLineHostName(storeName),
    now,
    campaignText: TRIAL_GREETING_CAMPAIGN_TEXT,
  };
  const source = name ? template : template.replaceAll("{name}さん", "あなた");
  const rendered = renderLineCopyTemplate(source, vars);
  return rendered || renderLineCopyTemplate(DEFAULT_TRIAL_GREETING_TEMPLATE, vars);
}

/** アンケートカードの後に送る予約案内文。 */
export function trialGreetingBookingText(
  storeName: string,
  displayName = "",
  now: Date = new Date(),
  template: string = DEFAULT_TRIAL_GREETING_BOOKING_TEMPLATE,
): string {
  const name = cleanDisplayName(displayName);
  const vars = { name: name || "あなた", storeName, host: trialLineHostName(storeName), now };
  const source = name ? template : template.replaceAll("{name}さん", "あなた");
  const rendered = renderLineCopyTemplate(source, vars);
  return rendered || renderLineCopyTemplate(DEFAULT_TRIAL_GREETING_BOOKING_TEMPLATE, vars);
}

/** キャンペーン画像（店舗別）と特徴画像。public相当のURLで配信する。 */
export const TRIAL_GREETING_CAMPAIGN_IMAGE_PATHS: Record<string, string> = {
  新宿: "/trial-greeting/campaign-shinjuku.jpg",
  桜木町: "/trial-greeting/campaign-sakuragicho.jpg",
  上野: "/trial-greeting/campaign-ueno.jpg",
  恵比寿: "/trial-greeting/campaign-ebisu.jpg",
};
export const TRIAL_GREETING_FEATURES_IMAGE_PATH = "/trial-greeting/features.jpg";

/**
 * キャンペーン画像＋特徴画像の横並びカード（Flex carousel）。
 * 画像は3:4枠に fit で収めるため、文字が切れない。
 */
export function trialGreetingCarouselCard(ctx: SurveyLinkContext): LineOutbound | null {
  const campaignPath = TRIAL_GREETING_CAMPAIGN_IMAGE_PATHS[ctx.storeName.trim()];
  if (!campaignPath) return null;
  const bubble = (path: string, alt: string) => ({
    type: "bubble",
    size: "mega",
    hero: {
      type: "image",
      url: `${ctx.origin}${path}`,
      size: "full",
      aspectRatio: "3:4",
      aspectMode: "fit",
      backgroundColor: "#ffffff",
    },
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "12px",
      contents: [{ type: "text", text: alt, size: "sm", weight: "bold", wrap: true, align: "center" }],
    },
  });
  return {
    type: "flex",
    altText: "新春特別キャンペーン 初月500円・Abodyの特徴",
    contents: {
      type: "carousel",
      contents: [
        bubble(campaignPath, `新春特別キャンペーン（${ctx.storeName}店）`),
        bubble(TRIAL_GREETING_FEATURES_IMAGE_PATH, "Abodyの特徴"),
      ],
    },
  };
}

/**
 * 友だち追加時: 挨拶文 →（キャンペーン期間中・対象店舗のみ）横並びカード
 * → アンケートカード → 予約案内文。
 */
export function openingSurveyMessages(ctx: SurveyLinkContext, options: OpeningSurveyOptions = {}): LineOutbound[] {
  const now = options.now ?? new Date();
  const messages: LineOutbound[] = [
    textMessage(trialGreetingText(ctx.storeName, options.displayName ?? "", now, options.greetingTemplate)),
  ];
  if (isTrialCampaignActive(ctx.storeName, now)) {
    const carousel = trialGreetingCarouselCard(ctx);
    if (carousel) messages.push(carousel);
  }
  messages.push(
    questionCard(emptyTrialSurveyState(), ctx, trialBroadcastPreviewText()),
    textMessage(trialGreetingBookingText(ctx.storeName, options.displayName ?? "", now, options.bookingTemplate)),
  );
  return messages;
}

/**
 * 状態が無い状態でテキストが来たときのアンケート再開。
 * 友だち追加の挨拶を繰り返さず、案内文 → カード → 予約案内文を送る。
 */
export function restartSurveyMessages(ctx: SurveyLinkContext, options: OpeningSurveyOptions = {}): LineOutbound[] {
  const now = options.now ?? new Date();
  const name = cleanDisplayName(options.displayName ?? "");
  const intro = name
    ? `${name}さんに合った体験内容をご案内するため、よければ6つだけ教えてください。`
    : "あなたに合った体験内容をご案内するため、よければ6つだけ教えてください。";
  return [
    textMessage(intro),
    questionCard(emptyTrialSurveyState(), ctx, trialBroadcastPreviewText()),
    textMessage(trialGreetingBookingText(ctx.storeName, options.displayName ?? "", now, options.bookingTemplate)),
  ];
}

export const TRIAL_BROADCAST_IMAGE_PATH = "/trial-broadcast/stretch-session.jpg";

export function trialBroadcastMessages(ctx: SurveyLinkContext): LineOutbound[] {
  const imageUrl = `${ctx.origin}${TRIAL_BROADCAST_IMAGE_PATH}`;
  return [
    { type: "image", originalContentUrl: imageUrl, previewImageUrl: imageUrl },
    textMessage(trialBroadcastText()),
    questionCard(emptyTrialSurveyState(), ctx, trialBroadcastPreviewText()),
  ];
}

export function applySurveyPostback(
  encoded: string,
  action: string,
  value: string,
  ctx: SurveyLinkContext
): { state: TrialSurveyState; messages: LineOutbound[] } | null {
  const state = decodeSurveyState(encoded);
  if (!state || state.step === "done" || state.step === "other") return null;
  if (state.step === "concern" || state.step === "trigger") {
    if (action === "next") return confirmMulti(state, ctx);
    if (action === "tog" || action === "pick") return toggleMulti(state, value, ctx);
    return { state, messages: [questionCard(state, ctx)] };
  }
  if (action === "pick") return applyPick(state, value, ctx);
  return null;
}

export function applySurveyText(
  state: TrialSurveyState,
  text: string,
  ctx: SurveyLinkContext
): { state: TrialSurveyState; messages: LineOutbound[] } | null {
  if (state.step !== "other") return null;
  const note = text.trim().slice(0, 40);
  if (!note) {
    return { state, messages: [textMessage("その他の内容を、ひとことで送ってください。")] };
  }
  const next: TrialSurveyState = { ...state, otherText: note, step: afterConcern(state) };
  return { state: next, messages: [questionCard(next, ctx)] };
}

export function applyMultiSubmit(
  state: TrialSurveyState,
  values: string[],
  otherText: string | undefined,
  ctx: SurveyLinkContext
): { ok: true; state: TrialSurveyState; messages: LineOutbound[] } | { ok: false; error: string } {
  if (state.step === "concern") {
    const concerns = values.filter(isConcern);
    if (concerns.length === 0) return { ok: false, error: "1つ以上選んでください。" };
    const note = otherText?.trim().slice(0, 40) ?? "";
    if (concerns.includes("o") && !note) {
      const next: TrialSurveyState = { ...state, concerns, step: "other" };
      return { ok: true, state: next, messages: [textMessage("その他の内容を、ひとことで送ってください。")] };
    }
    const next: TrialSurveyState = { ...state, concerns, otherText: note || undefined, step: afterConcern(state) };
    return { ok: true, state: next, messages: [questionCard(next, ctx)] };
  }
  if (state.step === "trigger") {
    const triggers = values.filter(isTrigger);
    if (triggers.length === 0) return { ok: false, error: "1つ以上選んでください。" };
    const next: TrialSurveyState = { ...state, triggers, step: "when" };
    return { ok: true, state: next, messages: [questionCard(next, ctx)] };
  }
  return { ok: false, error: "この質問はまとめて選べません。" };
}

export function multiOptions(state: TrialSurveyState): Array<{ value: string; label: string }> {
  if (state.step === "concern") {
    return CONCERN_ORDER.map((value) => ({ value, label: concernLabel(state.gender, value) }));
  }
  if (state.step === "trigger") {
    return TRIGGER_ORDER.map((value) => ({ value, label: TRIGGER_LABEL[value] }));
  }
  return [];
}

export function signSurveyLink(userId: string, encoded: string, secret: string): string {
  return createHmac("sha256", secret).update(`${userId}\n${encoded}`).digest("base64url");
}

export function verifySurveyLink(userId: string, encoded: string, sig: string, secret: string): boolean {
  if (!secret || !userId || !encoded || !sig) return false;
  const expected = signSurveyLink(userId, encoded, secret);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function postbackData(state: TrialSurveyState, action: "pick" | "tog" | "next", value = ""): string {
  return `ts|${encodeSurveyState(state)}|${action}|${value}`;
}

function toggleMulti(
  state: TrialSurveyState,
  value: string,
  ctx: SurveyLinkContext
): { state: TrialSurveyState; messages: LineOutbound[] } | null {
  if (state.step === "concern" && isConcern(value)) {
    const next: TrialSurveyState = { ...state, concerns: toggleInOrder(state.concerns, value, CONCERN_ORDER) };
    return { state: next, messages: [questionCard(next, ctx)] };
  }
  if (state.step === "trigger" && isTrigger(value)) {
    const next: TrialSurveyState = { ...state, triggers: toggleInOrder(state.triggers, value, TRIGGER_ORDER) };
    return { state: next, messages: [questionCard(next, ctx)] };
  }
  return { state, messages: [questionCard(state, ctx)] };
}

function confirmMulti(
  state: TrialSurveyState,
  ctx: SurveyLinkContext
): { state: TrialSurveyState; messages: LineOutbound[] } {
  if (state.step === "concern") {
    if (state.concerns.length === 0) {
      return { state, messages: [textMessage("1つ以上選んでください。"), questionCard(state, ctx)] };
    }
    if (state.concerns.includes("o") && !state.otherText) {
      const next: TrialSurveyState = { ...state, step: "other" };
      return { state: next, messages: [textMessage("その他の内容を、ひとことで送ってください。")] };
    }
    const next: TrialSurveyState = { ...state, step: afterConcern(state) };
    return { state: next, messages: [questionCard(next, ctx)] };
  }
  if (state.triggers.length === 0) {
    return { state, messages: [textMessage("1つ以上選んでください。"), questionCard(state, ctx)] };
  }
  const next: TrialSurveyState = { ...state, step: "when" };
  return { state: next, messages: [questionCard(next, ctx)] };
}

function toggleInOrder<T extends string>(current: T[], value: T, order: T[]): T[] {
  const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
  return order.filter((item) => next.includes(item));
}

function applyPick(
  state: TrialSurveyState,
  value: string,
  ctx: SurveyLinkContext
): { state: TrialSurveyState; messages: LineOutbound[] } | null {
  if (state.step === "gender" && (value === "m" || value === "f")) {
    if (state.concerns.length > 0 || state.exp || state.when) {
      const next: TrialSurveyState = { ...state, gender: value, step: "done" };
      return { state: next, messages: completionMessages(next, ctx) };
    }
    const next: TrialSurveyState = { ...state, gender: value, step: "exp" };
    return { state: next, messages: [questionCard(next, ctx)] };
  }
  if (state.step === "exp" && (value === "0" || value === "1" || value === "2")) {
    const next: TrialSurveyState = { ...state, exp: value, step: state.concerns.length > 0 ? "period" : "concern" };
    return { state: next, messages: [questionCard(next, ctx)] };
  }
  if (state.step === "period" && isPeriod(value)) {
    const next: TrialSurveyState = { ...state, period: value, step: "trigger" };
    return { state: next, messages: [questionCard(next, ctx)] };
  }
  if (state.step === "when" && isWhen(value)) {
    if (state.gender) {
      const next: TrialSurveyState = { ...state, when: value, step: "done" };
      return { state: next, messages: completionMessages(next, ctx) };
    }
    const next: TrialSurveyState = { ...state, when: value, step: "gender" };
    return { state: next, messages: [questionCard(next, ctx)] };
  }
  return null;
}

function afterConcern(state: TrialSurveyState): TrialStep {
  return state.exp ? "period" : "exp";
}

function concernAnsweredBeforeGender(state: TrialSurveyState): boolean {
  if (state.step === "gender") return Boolean(state.exp || state.when || state.concerns.length > 0);
  if (state.gender && state.concerns.length === 0 && state.step === "exp") return false;
  if (state.gender && state.exp && state.step === "concern") return false;
  if (state.gender && state.exp && state.concerns.length > 0) return false;
  return true;
}

function stepProgress(state: TrialSurveyState): string {
  if (concernAnsweredBeforeGender(state)) {
    const marks: Record<TrialStep, string> = {
      concern: "1/6",
      other: "1/6",
      exp: "2/6",
      period: "3/6",
      trigger: "4/6",
      when: "5/6",
      gender: "6/6",
      done: "6/6",
    };
    return marks[state.step];
  }
  const marks: Record<TrialStep, string> = {
    gender: "1/6",
    exp: "2/6",
    concern: "3/6",
    other: "3/6",
    period: "4/6",
    trigger: "5/6",
    when: "6/6",
    done: "6/6",
  };
  return marks[state.step];
}

function questionCard(state: TrialSurveyState, ctx: SurveyLinkContext, altText?: string): LineOutbound {
  if (state.step === "gender") {
    return card(ctx.origin, {
      step: stepProgress(state),
      title: "性別を教えてください。",
      state,
      buttons: [
        { label: "男性", value: "m" },
        { label: "女性", value: "f" },
      ],
    });
  }
  if (state.step === "exp") {
    return card(ctx.origin, {
      step: stepProgress(state),
      title: "運動はどのくらいしていますか？",
      state,
      buttons: (["0", "1", "2"] as TrialExp[]).map((value) => ({ label: EXP_LABEL[value], value })),
    });
  }
  if (state.step === "concern") {
    return card(ctx.origin, {
      step: stepProgress(state),
      title: "今の悩みを教えてください。",
      altText,
      note: "当てはまるものを押すと✓が付きます。選んだら次へ。",
      state,
      buttons: [
        ...CONCERN_ORDER.map((value) => multiButton(concernLabel(state.gender, value), value, state.concerns.includes(value))),
        nextButton(),
      ],
    });
  }
  if (state.step === "period") {
    return card(ctx.origin, {
      step: stepProgress(state),
      title: "どれくらいの期間で変わりたいですか？",
      state,
      buttons: (["3m", "6m", "1y", "more"] as TrialPeriod[]).map((value) => ({ label: PERIOD_LABEL[value], value })),
    });
  }
  if (state.step === "trigger") {
    return card(ctx.origin, {
      step: stepProgress(state),
      title: "Abodyが気になったきっかけを教えてください。",
      note: "当てはまるものを押すと✓が付きます。選んだら次へ。",
      state,
      buttons: [
        ...TRIGGER_ORDER.map((value) => multiButton(TRIGGER_LABEL[value], value, state.triggers.includes(value))),
        nextButton(),
      ],
    });
  }
  return card(ctx.origin, {
    step: stepProgress(state),
    title: "いつからボディメイクやパーソナルをしたいですか？",
    state,
    buttons: (["now", "next", "think", "try"] as TrialWhen[]).map((value) => ({ label: WHEN_LABEL[value], value })),
  });
}

export function trialBookingUrl(
  state: TrialSurveyState,
  ctx: SurveyLinkContext,
  options?: { coupon?: boolean }
): string | null {
  if (!sendsBookingForm(state.when)) return null;
  const encoded = encodeSurveyState({ ...state, step: "done" });
  const sig = signSurveyLink(ctx.userId, encoded, ctx.secret);
  const params = new URLSearchParams({ u: ctx.userId, s: encoded, sig, ch: ctx.channelKey });
  if (options?.coupon) params.set("offer", "coupon");
  return `${ctx.origin}/trial-booking?${params}`;
}

/** リッチメニュー右下「お得なキャンペーン」が送る文章。 */
export function isTrialCampaignMenuTap(text: string): boolean {
  const normalized = text.normalize("NFKC").replace(/[\s\u3000]+/g, "");
  return normalized.startsWith("\\上野店・新宿店限定") || normalized.startsWith("上野店・新宿店限定") || normalized === "お得なキャンペーン";
}

export function trialCampaignDeclineText(): string {
  return "承知しました。ご希望のときに、メニューから体験予約できます。";
}

const TRIAL_INTERESTS = [
  ["training", "パーソナルトレーニング"],
  ["stretch", "パーソナルストレッチ"],
  ["pilates", "ピラティス"],
] as const;

export function trialCampaignMenuMessages(): LineOutbound[] {
  return [
    {
      type: "flex",
      altText: "気になるメニューや体験は？",
      contents: {
        type: "bubble",
        body: {
          type: "box",
          layout: "vertical",
          contents: [
            { type: "text", text: "気になるメニューや体験は？", weight: "bold", size: "md", wrap: true },
            ...TRIAL_INTERESTS.map(([value, label], index) => ({
              type: "button",
              style: "secondary",
              margin: index === 0 ? "lg" : "md",
              action: { type: "postback", label, data: `trial-interest:${value}`, displayText: label },
            })),
          ],
        },
      },
    },
  ];
}

export function trialCampaignInterestText(): string {
  return `今なら初回体験が無料+お得なキャンペーン実施中です
こちらのフォームから簡単に予約できます`;
}

export function trialCampaignInterestMessages(ctx: SurveyLinkContext): LineOutbound[] {
  const text = textMessage(trialCampaignInterestText());
  const url = trialBookingUrl({ step: "done", concerns: [], triggers: [], when: "try" }, ctx);
  if (!url) return [text];
  return [text, trialBookingFormCard(ctx.storeName, url)];
}

/** リッチメニューC「無料体験予約」が送る文章。 */
export function isTrialBookingMenuTap(text: string): boolean {
  const normalized = text.normalize("NFKC").replace(/[\s\u3000]+/g, "");
  return normalized.startsWith("初回の無料体験希望ですね");
}

export function trialBookingMenuText(
  guestName: string,
  storeName = "",
  now: Date = new Date(),
  template: string = DEFAULT_TRIAL_BOOKING_MENU_TEMPLATE,
): string {
  const name = guestName.replace(/[\r\n]/g, "").trim().replace(/さん$/, "") || "お客";
  return renderLineCopyTemplate(template, { name, storeName, host: trialLineHostName(storeName), now });
}

export function trialBookingFormCard(storeName: string, url: string): LineOutbound {
  const title = `${storeName}店 無料体験予約`;
  return {
    type: "flex",
    altText: title,
    contents: {
      type: "bubble",
      body: {
        type: "box",
        layout: "vertical",
        contents: [
          { type: "text", text: title, weight: "bold", size: "md", wrap: true },
          { type: "text", text: "スケジュールを確認し、ご案内させていただきます！", size: "sm", wrap: true, margin: "md" },
          {
            type: "button",
            style: "primary",
            margin: "lg",
            action: { type: "uri", label: "体験希望日時を選択する", uri: url },
          },
        ],
      },
    },
  };
}

export function trialBookingMenuMessages(
  ctx: SurveyLinkContext,
  guestName = "",
  template?: string,
): LineOutbound[] {
  const url = trialBookingUrl({ step: "done", concerns: [], triggers: [], when: "try" }, ctx);
  if (!url) return [];
  const text = template
    ? trialBookingMenuText(guestName, ctx.storeName, new Date(), template)
    : trialBookingMenuText(guestName, ctx.storeName);
  return [textMessage(text), trialBookingFormCard(ctx.storeName, url)];
}

function completionMessages(state: TrialSurveyState, ctx: SurveyLinkContext): LineOutbound[] {
  const lines = [
    "ありがとうございます。",
    "",
    `性別: ${state.gender === "f" ? "女性" : "男性"}`,
    `運動: ${state.exp ? EXP_LABEL[state.exp] : ""}`,
    `悩み: ${state.concerns.map((code) => concernLabel(state.gender, code)).join("、")}`,
  ];
  if (state.otherText) lines.push(`その他: ${state.otherText}`);
  lines.push(`期間: ${state.period ? PERIOD_LABEL[state.period] : ""}`);
  lines.push(`きっかけ: ${state.triggers.map((code) => TRIGGER_LABEL[code]).join("、")}`);
  lines.push(`始める時期: ${state.when ? WHEN_LABEL[state.when] : ""}`);
  lines.push("");
  const url = trialBookingUrl(state, ctx, { coupon: true });
  const coupon = trialStretchCouponCard();
  if (!url) {
    lines.push("来月に合わせて、空きが出たタイミングでご案内します。");
    return [textMessage(lines.join("\n")), coupon];
  }
  return [textMessage(lines.join("\n")), coupon, trialBookingFormCard(ctx.storeName, url)];
}

function multiButton(label: string, value: string, selected: boolean): CardButton {
  return {
    label: selected ? `✓ ${label}` : label,
    value,
    action: "tog",
    style: selected ? "primary" : "secondary",
  };
}

function nextButton(): CardButton {
  return { label: "次へ", value: "", action: "next", style: "primary", displayText: "次へ" };
}

type CardButton = {
  label: string;
  value: string;
  action?: "pick" | "tog" | "next";
  style?: "primary" | "secondary";
  displayText?: string;
};

function card(
  origin: string,
  input: {
    step: string;
    title: string;
    altText?: string;
    note?: string;
    state: TrialSurveyState;
    buttons?: CardButton[];
  }
): LineOutbound {
  const contents: Record<string, unknown>[] = [
    { type: "text", text: input.step, size: "xs", color: "#6B7280" },
    { type: "text", text: input.title, weight: "bold", size: "md", wrap: true, margin: "md" },
  ];
  if (input.note) {
    contents.push({ type: "text", text: input.note, size: "xs", color: "#6B7280", wrap: true, margin: "sm" });
  }
  for (const button of input.buttons ?? []) {
    const action: Record<string, unknown> = {
      type: "postback",
      label: button.label.slice(0, 40),
      data: postbackData(input.state, button.action ?? "pick", button.value),
    };
    if (button.displayText !== undefined) action.displayText = button.displayText;
    else if ((button.action ?? "pick") === "pick") action.displayText = button.label;
    contents.push({
      type: "button",
      style: button.style ?? "secondary",
      margin: "md",
      height: "sm",
      action,
    });
  }
  const imagePath = surveyImagePath(input.state);
  return {
    type: "flex",
    altText: input.altText || input.title,
    contents: {
      type: "bubble",
      hero: imagePath
        ? {
            type: "image",
            url: `${origin}${imagePath}`,
            size: "full",
            aspectRatio: "16:9",
            aspectMode: "cover",
          }
        : undefined,
      body: { type: "box", layout: "vertical", contents },
    },
  };
}

function surveyImagePath(state: TrialSurveyState): string | undefined {
  if (state.step === "exp" && state.gender === "m") return "/trial-survey-images/exp-m.jpg";
  return STEP_IMAGE[state.step];
}

function textMessage(text: string): LineOutbound {
  return { type: "text", text };
}

function isStep(value: string): value is TrialStep {
  return ["gender", "exp", "concern", "other", "period", "trigger", "when", "done"].includes(value);
}
function isConcern(value: string): value is TrialConcern {
  return ["d", "b", "p", "h", "o"].includes(value);
}
function isPeriod(value: string): value is TrialPeriod {
  return ["3m", "6m", "1y", "more"].includes(value);
}
function isTrigger(value: string): value is TrialTrigger {
  return ["u", "r", "s", "c", "f"].includes(value);
}
function isWhen(value: string): value is TrialWhen {
  return ["now", "next", "think", "try"].includes(value);
}
