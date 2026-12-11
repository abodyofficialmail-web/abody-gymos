/** 2027年の目標アンケート（設問・検証・カルテ本文）。外部I/Oなし */

export const YEAR_REVIEW_KIND = "year_review_2027";
export const YEAR_REVIEW_ACCENT = "#0f766e";
export const YEAR_REVIEW_TITLE = "Abody会員さまアンケート｜2027年の目標と、これからのAbody";
export const YEAR_REVIEW_MARKER = "【2027年の目標アンケート";

export const YEAR_REVIEW_INTRO = `こんにちは！Abodyのトレーナー、ともきです😊
いつもAbodyに通っていただき、ありがとうございます！

今年のトレーニングを振り返って、通い始めてから感じた変化や、来年「こうなりたい！」と思っていることをぜひ教えてください。

あわせて、Abodyの「ここが好き」「こうなるともっと通いやすい」という声も聞かせていただけると嬉しいです。来年のトレーニングや店舗づくりに活かしていきます💪

目標がまだ決まっていなくても大丈夫です。気軽にお答えください！`;

export const YEAR_REVIEW_THANKS = `ご回答ありがとうございます😊

Abodyに通い始めてからの変化や、来年の目標を教えていただけて嬉しいです！

いただいたご意見は、トレーニングや予約枠の見直しなど、これからの店舗づくりに活かしていきます。

2027年も、一緒に頑張っていきましょう💪`;

export type YearReviewChoice = { id: string; label: string };

export const YEAR_REVIEW_Q1 = [
  { id: "clear", label: "はっきり変化を感じている" },
  { id: "some", label: "少し変化を感じている" },
  { id: "none", label: "まだ変化は感じていない" },
  { id: "early", label: "入会したばかりで、まだわからない" },
] as const satisfies readonly YearReviewChoice[];

export const YEAR_REVIEW_Q1_WITH_DETAIL = ["clear", "some"] as const;

export const YEAR_REVIEW_Q2 = [
  { id: "weight", label: "体重や体型が変わった" },
  { id: "posture", label: "姿勢が変わった・身体を動かしやすくなった" },
  { id: "strength", label: "筋力や体力がついた" },
  { id: "habit", label: "運動が習慣になった" },
  { id: "lifestyle", label: "食事や生活習慣を意識するようになった" },
  { id: "mood", label: "気分転換ができるようになった・運動が楽しくなった" },
  { id: "other", label: "その他" },
] as const satisfies readonly YearReviewChoice[];

export const YEAR_REVIEW_Q3 = [
  { id: "lose", label: "体重を落としたい・身体を引き締めたい" },
  { id: "strength", label: "筋力や体力をつけたい" },
  { id: "posture", label: "姿勢を整えたい・身体を動かしやすくしたい" },
  { id: "habit", label: "運動を習慣にしたい" },
  { id: "maintain", label: "今の体型や体力を維持したい" },
  { id: "sport", label: "趣味やスポーツをもっと楽しめる身体をつくりたい" },
  { id: "undecided", label: "まだ決まっていない" },
  { id: "other", label: "その他" },
] as const satisfies readonly YearReviewChoice[];

export const YEAR_REVIEW_Q5 = [
  { id: "menu", label: "目標に合ったトレーニングメニューを組んでほしい" },
  { id: "schedule", label: "無理なく続けられる通い方を一緒に考えてほしい" },
  { id: "meal", label: "食事についてアドバイスがほしい" },
  { id: "home", label: "自宅でできる運動を教えてほしい" },
  { id: "stretch", label: "ストレッチやピラティスも取り入れたい" },
  { id: "progress", label: "身体の変化やトレーニングの進み具合を一緒に確認したい" },
  { id: "keep", label: "今のサポートを続けてほしい" },
  { id: "other", label: "その他" },
] as const satisfies readonly YearReviewChoice[];

export const YEAR_REVIEW_Q8 = [
  { id: "teaching", label: "トレーナーの教え方がわかりやすい" },
  { id: "talk", label: "トレーナーに話しやすい・質問しやすい" },
  { id: "personal", label: "マンツーマンで、その日の体調や自分のペースに合わせてもらえる" },
  { id: "private", label: "完全個室で周りを気にせず運動できる" },
  { id: "thirty", label: "30分で通いやすい" },
  { id: "pace", label: "自分のペースで通えるプランがある" },
  { id: "booking", label: "予約が取りやすい" },
  { id: "atmosphere", label: "店内がきれいで、雰囲気がいい" },
  { id: "other", label: "その他" },
] as const satisfies readonly YearReviewChoice[];

export const YEAR_REVIEW_Q8_MAX = 3;

export const YEAR_REVIEW_Q9 = [
  { id: "slots", label: "希望する曜日・時間帯の予約枠" },
  { id: "booking_steps", label: "予約・変更の手順" },
  { id: "training", label: "トレーニングの内容や説明" },
  { id: "handover", label: "担当トレーナーが変わったときの引き継ぎ" },
  { id: "facility", label: "店内の設備や清潔さ" },
  { id: "rules", label: "プランや利用ルールのわかりやすさ" },
  { id: "line", label: "LINEでの案内や返信" },
  { id: "none", label: "今のところ特にない" },
  { id: "other", label: "その他" },
] as const satisfies readonly YearReviewChoice[];

export const YEAR_REVIEW_Q9_EXCLUSIVE = "none";

export const YEAR_REVIEW_Q10 = [
  { id: "wd_9_12", label: "平日 9:00〜12:00" },
  { id: "wd_12_15", label: "平日 12:00〜15:00" },
  { id: "wd_15_18", label: "平日 15:00〜18:00" },
  { id: "wd_18_20", label: "平日 18:00〜20:00" },
  { id: "wd_20_22", label: "平日 20:00〜22:00" },
  { id: "we_9_12", label: "土日祝 9:00〜12:00" },
  { id: "we_12_15", label: "土日祝 12:00〜15:00" },
  { id: "we_15_18", label: "土日祝 15:00〜18:00" },
  { id: "varies", label: "シフトや予定によって変わる" },
] as const satisfies readonly YearReviewChoice[];

const SHORT_MAX = 200;
const LONG_MAX = 2000;

export type YearReviewAnswers = {
  q1: string;
  q2: string[];
  q2_other: string | null;
  q3: string[];
  q3_other: string | null;
  q4: string | null;
  q5: string[];
  q5_other: string | null;
  q6_photo_path: string | null;
  q7: string | null;
  q8: string[];
  q8_other: string | null;
  q9: string[];
  q9_other: string | null;
  q10: string[];
  q11: string | null;
};

export function yearReviewShowsChangeDetail(q1: string): boolean {
  return (YEAR_REVIEW_Q1_WITH_DETAIL as readonly string[]).includes(q1);
}

export function yearReviewPhotoStoragePath(memberId: string): string {
  return `${memberId}/year-review-2027/goal.jpg`;
}

export function isYearReviewKarteContent(content: string | null | undefined): boolean {
  return String(content ?? "").includes(YEAR_REVIEW_MARKER);
}

export type YearReviewKarteSection = { title: string; body: string };

/** カルテ本文を見出しごとの回答に分ける。保存パスは画面に出さない。 */
export function parseYearReviewKarteContent(content: string | null | undefined): {
  sections: YearReviewKarteSection[];
  photoPath: string | null;
} {
  const text = String(content ?? "");
  const photoPath = text.match(/【写真パス】(\S+)/)?.[1] ?? null;
  const sections: YearReviewKarteSection[] = [];
  let title = "";
  let body: string[] = [];
  const flush = () => {
    if (!title) return;
    const cleaned = body
      .join("\n")
      .replace(/【写真パス】\S+/g, "")
      .trim();
    sections.push({ title, body: cleaned || "（未回答）" });
    title = "";
    body = [];
  };
  for (const line of text.split("\n")) {
    if (line.startsWith("■ ")) {
      flush();
      title = line.slice(2).trim();
    } else if (title) {
      body.push(line);
    }
  }
  flush();
  return { sections, photoPath };
}

export function toggleYearReviewChoice(list: string[], value: string, opts?: { max?: number; exclusive?: string }): string[] {
  const exclusive = opts?.exclusive;
  if (exclusive && value === exclusive) {
    return list.includes(value) ? [] : [value];
  }
  const base = exclusive ? list.filter((id) => id !== exclusive) : list;
  if (base.includes(value)) return base.filter((id) => id !== value);
  if (opts?.max != null && base.length >= opts.max) return base;
  return [...base, value];
}

function idsOf(options: readonly YearReviewChoice[]): string[] {
  return options.map((option) => option.id);
}

function pickIds(raw: unknown, allowed: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const set = new Set(allowed);
  const out: string[] = [];
  for (const item of raw) {
    const id = String(item ?? "");
    if (!set.has(id) || out.includes(id)) continue;
    out.push(id);
  }
  return out;
}

function readText(raw: unknown): string {
  return String(raw ?? "").trim();
}

function requiredText(
  raw: unknown,
  max: number,
  emptyError: string,
  label: string
): { ok: true; value: string } | { ok: false; error: string } {
  const text = readText(raw);
  if (!text) return { ok: false, error: emptyError };
  if (text.length > max) return { ok: false, error: `${label}は${max}文字以内で入力してください` };
  return { ok: true, value: text };
}

function otherText(
  selected: string[],
  raw: unknown,
  label: string
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (!selected.includes("other")) return { ok: true, value: null };
  const text = readText(raw);
  if (!text) return { ok: false, error: `${label}の「その他」を入力してください` };
  if (text.length > SHORT_MAX) return { ok: false, error: `${label}の「その他」は${SHORT_MAX}文字以内で入力してください` };
  return { ok: true, value: text };
}

export function validateYearReviewAnswers(
  raw: unknown,
  opts?: { memberId?: string }
): { ok: true; value: YearReviewAnswers } | { ok: false; error: string } {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const q1 = String(body.q1 ?? "");
  if (!idsOf(YEAR_REVIEW_Q1).includes(q1)) {
    return { ok: false, error: "入会してからの変化を選んでください" };
  }

  const showDetail = yearReviewShowsChangeDetail(q1);
  const q2 = showDetail ? pickIds(body.q2, idsOf(YEAR_REVIEW_Q2)) : [];
  if (showDetail && q2.length === 0) return { ok: false, error: "感じた変化を1つ以上選んでください" };
  const q2Other = otherText(q2, body.q2_other, "変化");
  if (!q2Other.ok) return q2Other;

  const q3 = pickIds(body.q3, idsOf(YEAR_REVIEW_Q3));
  if (q3.length === 0) return { ok: false, error: "2027年の目標を1つ以上選んでください" };
  const q3Other = otherText(q3, body.q3_other, "目標");
  if (!q3Other.ok) return q3Other;

  const q4 = requiredText(body.q4, LONG_MAX, "具体的にこうなりたいことを入力してください", "具体的な目標");
  if (!q4.ok) return q4;

  const q5 = pickIds(body.q5, idsOf(YEAR_REVIEW_Q5));
  if (q5.length === 0) return { ok: false, error: "トレーナーにしてほしいサポートを1つ以上選んでください" };
  const q5Other = otherText(q5, body.q5_other, "サポート");
  if (!q5Other.ok) return q5Other;

  const photo = readText(body.q6_photo_path);
  if (!photo) return { ok: false, error: "目標のイメージ写真を1枚アップしてください" };
  if (opts?.memberId && photo !== yearReviewPhotoStoragePath(opts.memberId)) {
    return { ok: false, error: "写真の保存先が不正です" };
  }
  if (!/^[0-9a-f-]{36}\/year-review-2027\/goal\.jpg$/i.test(photo)) {
    return { ok: false, error: "写真の保存先が不正です" };
  }
  const q6 = photo;

  const q7 = requiredText(body.q7, LONG_MAX, "写真のどこを目標にしたいかを入力してください", "写真の目標");
  if (!q7.ok) return q7;

  const q8 = pickIds(body.q8, idsOf(YEAR_REVIEW_Q8));
  if (q8.length === 0) return { ok: false, error: "続けてほしいところを1つ以上選んでください" };
  if (q8.length > YEAR_REVIEW_Q8_MAX) return { ok: false, error: "好きなところは3つまで選んでください" };
  const q8Other = otherText(q8, body.q8_other, "好きなところ");
  if (!q8Other.ok) return q8Other;

  const q9 = pickIds(body.q9, idsOf(YEAR_REVIEW_Q9));
  if (q9.length === 0) return { ok: false, error: "もっと通いやすくなるところを選んでください" };
  if (q9.includes(YEAR_REVIEW_Q9_EXCLUSIVE) && q9.length > 1) {
    return { ok: false, error: "「今のところ特にない」は他の項目と同時に選べません" };
  }
  const q9Other = otherText(q9, body.q9_other, "通いやすさ");
  if (!q9Other.ok) return q9Other;

  const q10 = pickIds(body.q10, idsOf(YEAR_REVIEW_Q10));
  if (q10.length === 0) return { ok: false, error: "通いやすい曜日・時間帯を1つ以上選んでください" };
  const q11 = requiredText(
    body.q11,
    LONG_MAX,
    "印象に残っていること・改善してほしいことを入力してください",
    "印象に残っていること"
  );
  if (!q11.ok) return q11;

  return {
    ok: true,
    value: {
      q1,
      q2,
      q2_other: q2Other.value,
      q3,
      q3_other: q3Other.value,
      q4: q4.value,
      q5,
      q5_other: q5Other.value,
      q6_photo_path: q6,
      q7: q7.value,
      q8,
      q8_other: q8Other.value,
      q9,
      q9_other: q9Other.value,
      q10,
      q11: q11.value,
    },
  };
}

function labelOf(options: readonly YearReviewChoice[], id: string): string {
  return options.find((option) => option.id === id)?.label ?? id;
}

function joinChoices(
  options: readonly YearReviewChoice[],
  ids: string[],
  other: string | null
): string {
  if (ids.length === 0) return "（未回答）";
  return ids
    .map((id) => (id === "other" && other ? `その他：${other}` : labelOf(options, id)))
    .join("\n");
}

export function buildYearReviewKarteContent(params: {
  memberCode: string;
  memberName: string;
  answeredAtYmd: string;
  answers: YearReviewAnswers;
}): string {
  const a = params.answers;
  const lines = [
    `${YEAR_REVIEW_MARKER} ${params.answeredAtYmd}】`,
    `【会員】${params.memberName || "（名前未設定）"}（${params.memberCode}）`,
    "",
    "■ 入会してからの変化",
    labelOf(YEAR_REVIEW_Q1, a.q1),
  ];
  if (yearReviewShowsChangeDetail(a.q1)) {
    lines.push("", "■ 感じた変化", joinChoices(YEAR_REVIEW_Q2, a.q2, a.q2_other));
  }
  lines.push(
    "",
    "■ 2027年の目標",
    joinChoices(YEAR_REVIEW_Q3, a.q3, a.q3_other),
    "",
    "■ 具体的にこうなりたい",
    a.q4 || "（未回答）",
    "",
    "■ トレーナーにしてほしいサポート",
    joinChoices(YEAR_REVIEW_Q5, a.q5, a.q5_other),
    "",
    "■ 目標イメージ写真",
    a.q6_photo_path ? `あり\n【写真パス】${a.q6_photo_path}` : "なし",
    "",
    "■ 写真のどこを目標にしたいか",
    a.q7 || "（未回答）",
    "",
    "■ 続けてほしいところ",
    joinChoices(YEAR_REVIEW_Q8, a.q8, a.q8_other),
    "",
    "■ もっと通いやすくなるところ",
    joinChoices(YEAR_REVIEW_Q9, a.q9, a.q9_other),
    "",
    "■ 通いやすい曜日・時間帯",
    joinChoices(YEAR_REVIEW_Q10, a.q10, null),
    "",
    "■ 印象に残っていること・改善してほしいこと",
    a.q11 || "（未回答）"
  );
  return lines.join("\n");
}
