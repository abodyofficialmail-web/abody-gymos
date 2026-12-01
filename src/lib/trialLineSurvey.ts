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
  return { step: "gender", concerns: [], triggers: [] };
}

export function concernLabel(gender: TrialGender | undefined, code: TrialConcern): string {
  if (code === "d") return "ダイエット";
  if (code === "b") return gender === "f" ? "筋力アップ" : "バルクアップ";
  if (code === "p") return "姿勢・機能改善";
  if (code === "h") return "トレーニングの習慣化ができない";
  return "その他";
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

export function openingSurveyMessages(): LineOutbound[] {
  return [
    textMessage("友だち追加ありがとうございます。上野店です。\n体験のご案内の前に、6つだけ聞かせてください。"),
    questionCard(emptyTrialSurveyState()),
  ];
}

export function applySurveyPostback(encoded: string, action: string, value: string): { state: TrialSurveyState; messages: LineOutbound[] } | null {
  const state = decodeSurveyState(encoded);
  if (!state || state.step === "done" || state.step === "other") return null;
  if (action === "next") return advanceMulti(state);
  if (action === "pick") return applyPick(state, value);
  return null;
}

export function applySurveyText(state: TrialSurveyState, text: string): { state: TrialSurveyState; messages: LineOutbound[] } | null {
  if (state.step !== "other") return null;
  const note = text.trim().slice(0, 40);
  if (!note) {
    return { state, messages: [textMessage("その他の内容を、ひとことで送ってください。")] };
  }
  const next: TrialSurveyState = { ...state, otherText: note, step: "period" };
  return { state: next, messages: [questionCard(next)] };
}

export function postbackData(state: TrialSurveyState, action: "pick" | "next", value = ""): string {
  return `ts|${encodeSurveyState(state)}|${action}|${value}`;
}

function applyPick(state: TrialSurveyState, value: string): { state: TrialSurveyState; messages: LineOutbound[] } | null {
  if (state.step === "gender" && (value === "m" || value === "f")) {
    const next: TrialSurveyState = { ...state, gender: value, step: "exp" };
    return { state: next, messages: [questionCard(next)] };
  }
  if (state.step === "exp" && (value === "0" || value === "1" || value === "2")) {
    const next: TrialSurveyState = { ...state, exp: value, step: "concern" };
    return { state: next, messages: [questionCard(next)] };
  }
  if (state.step === "concern" && isConcern(value)) {
    const concerns = toggle(state.concerns, value);
    const next: TrialSurveyState = { ...state, concerns };
    return { state: next, messages: [questionCard(next)] };
  }
  if (state.step === "period" && isPeriod(value)) {
    const next: TrialSurveyState = { ...state, period: value, step: "trigger" };
    return { state: next, messages: [questionCard(next)] };
  }
  if (state.step === "trigger" && isTrigger(value)) {
    const triggers = toggle(state.triggers, value);
    const next: TrialSurveyState = { ...state, triggers };
    return { state: next, messages: [questionCard(next)] };
  }
  if (state.step === "when" && isWhen(value)) {
    const next: TrialSurveyState = { ...state, when: value, step: "done" };
    return { state: next, messages: [completionMessage(next)] };
  }
  return null;
}

function advanceMulti(state: TrialSurveyState): { state: TrialSurveyState; messages: LineOutbound[] } {
  if (state.step === "concern") {
    if (state.concerns.length === 0) {
      return { state, messages: [textMessage("1つ以上選んでください。"), questionCard(state)] };
    }
    if (state.concerns.includes("o") && !state.otherText) {
      const next: TrialSurveyState = { ...state, step: "other" };
      return { state: next, messages: [textMessage("その他の内容を、ひとことで送ってください。")] };
    }
    const next: TrialSurveyState = { ...state, step: "period" };
    return { state: next, messages: [questionCard(next)] };
  }
  if (state.step === "trigger") {
    if (state.triggers.length === 0) {
      return { state, messages: [textMessage("1つ以上選んでください。"), questionCard(state)] };
    }
    const next: TrialSurveyState = { ...state, step: "when" };
    return { state: next, messages: [questionCard(next)] };
  }
  return { state, messages: [questionCard(state)] };
}

function questionCard(state: TrialSurveyState): LineOutbound {
  if (state.step === "gender") {
    return card({
      step: "1/6",
      title: "性別を教えてください。",
      state,
      buttons: [
        { label: "男性", value: "m" },
        { label: "女性", value: "f" },
      ],
    });
  }
  if (state.step === "exp") {
    return card({
      step: "2/6",
      title: "運動はどのくらいしていますか？",
      state,
      buttons: (["0", "1", "2"] as TrialExp[]).map((value) => ({ label: EXP_LABEL[value], value })),
    });
  }
  if (state.step === "concern") {
    return card({
      step: "3/6",
      title: "今の悩みを教えてください。",
      note: "複数選べます。選んだあと「次へ」を押してください。",
      state,
      selected: state.concerns,
      buttons: CONCERN_ORDER.map((value) => ({ label: concernLabel(state.gender, value), value })),
      next: true,
    });
  }
  if (state.step === "period") {
    return card({
      step: "4/6",
      title: "どれくらいの期間で変わりたいですか？",
      state,
      buttons: (["3m", "6m", "1y", "more"] as TrialPeriod[]).map((value) => ({ label: PERIOD_LABEL[value], value })),
    });
  }
  if (state.step === "trigger") {
    return card({
      step: "5/6",
      title: "Abodyが気になったきっかけを教えてください。",
      note: "複数選べます。選んだあと「次へ」を押してください。",
      state,
      selected: state.triggers,
      buttons: TRIGGER_ORDER.map((value) => ({ label: TRIGGER_LABEL[value], value })),
      next: true,
    });
  }
  return card({
    step: "6/6",
    title: "いつからボディメイクやパーソナルをしたいですか？",
    state,
    buttons: (["now", "next", "think", "try"] as TrialWhen[]).map((value) => ({ label: WHEN_LABEL[value], value })),
  });
}

function completionMessage(state: TrialSurveyState): LineOutbound {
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
  if (sendsBookingForm(state.when)) {
    lines.push("体験の予約フォームは、準備でき次第このトークにお送りします。");
  } else {
    lines.push("来月に合わせて、空きが出たタイミングでご案内します。");
  }
  return textMessage(lines.join("\n"));
}

function card(input: {
  step: string;
  title: string;
  note?: string;
  state: TrialSurveyState;
  buttons: Array<{ label: string; value: string }>;
  selected?: string[];
  next?: boolean;
}): LineOutbound {
  const contents: Record<string, unknown>[] = [
    { type: "text", text: input.step, size: "xs", color: "#6B7280" },
    { type: "text", text: input.title, weight: "bold", size: "md", wrap: true, margin: "md" },
  ];
  if (input.note) {
    contents.push({ type: "text", text: input.note, size: "xs", color: "#6B7280", wrap: true, margin: "sm" });
  }
  for (const button of input.buttons) {
    const selected = input.selected?.includes(button.value);
    contents.push({
      type: "button",
      style: selected ? "primary" : "secondary",
      margin: "md",
      height: "sm",
      action: {
        type: "postback",
        label: `${selected ? "✓ " : ""}${button.label}`.slice(0, 40),
        data: postbackData(input.state, "pick", button.value),
        displayText: button.label,
      },
    });
  }
  if (input.next) {
    contents.push({
      type: "button",
      style: "primary",
      margin: "md",
      height: "sm",
      action: {
        type: "postback",
        label: "次へ",
        data: postbackData(input.state, "next"),
        displayText: "次へ",
      },
    });
  }
  return {
    type: "flex",
    altText: input.title,
    contents: {
      type: "bubble",
      body: { type: "box", layout: "vertical", contents },
    },
  };
}

function textMessage(text: string): LineOutbound {
  return { type: "text", text };
}

function toggle<T extends string>(list: T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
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
