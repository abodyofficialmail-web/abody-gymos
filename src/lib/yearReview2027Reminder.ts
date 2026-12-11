/** yearReview2027.ts の印・色と同じ。テストで一致を確認する。 */
export const YEAR_REVIEW_REMINDER_MARKER = "【2027年の目標アンケート";
const YEAR_REVIEW_ACCENT = "#0f766e";

/** シフト解放で外した人と、退会2人、テスト・食事・LINEがない運営アカウント。休会5人は含めない。 */
export const YEAR_REVIEW_REMINDER_EXCLUDE_CODES = [
  "EBI004",
  "EBI007",
  "EBI009",
  "EBI014",
  "EBI016",
  "EBI020",
  "EBI026",
  "EBI027",
  "MPS001",
  "SAK001",
  "SAK002",
  "SAK009",
  "SAK017",
  "SAK029",
  "SAK030",
  "SAK042",
  "SAK043",
  "SAK050",
  "SAK052",
  "SAK057",
  "SAK063",
  "SHI001",
  "SHI003",
  "SHI004",
  "SHI012",
  "SHI013",
  "SHI015",
  "SHI017",
  "SHI019",
  "SHI021",
  "SHI032",
  "UEN003",
  "UEN010",
  "UEN013",
  "UEN014",
  "UEN018",
  "UEN022",
  "UEN026",
  "UEN027",
  "UEN031",
  "UEN039",
  "UEN052",
  "UEN055",
  "YUT001",
  "ZAI001",
] as const;

const EXCLUDE = new Set<string>(YEAR_REVIEW_REMINDER_EXCLUDE_CODES);

export const YEAR_REVIEW_REMINDER_ORIGINAL_REASON = "year_review_2027_line";

const WINDOW_HOURS = 2;

export type YearReviewReminderKind = "survey" | "final";

export type YearReviewReminderSlot = {
  id: string;
  date: string;
  hour: number;
  kind: YearReviewReminderKind;
  reason: string;
  thanksReason: string | null;
  surveyText: string;
  greetingText: string | null;
};

const SURVEY_1212 = `今年も一緒に体を動かしてくれて、
ありがとうございます😊

2027年の目標、
まだの方にだけ送っています。

答えてもらえると、
来年のメニューを
その目標から組めます！

通いやすい時間も、
こっちで把握できます💪

すでにこんな目標が
届いています。

「お気に入りのデニムを
また履きたい。
55kgになりたい！」

「体脂肪を15%まで落としたら、
そこから筋肉を増やしたい！」

全問と、目標の写真1枚が
そろうと送れます📷

昔の写真でも、
目指したい体型の画像でも
大丈夫です。

顔が写っていなくても
問題ありません！`;

const SURVEY_1216 = `2027年の目標、
まだの方はぜひ書いてください！

答えてもらえると、
次のセッションから
メニューを出せます💪

「この人はここにいきたいんだ」
が分かった状態です。

食事もストレッチも、
あなたの言葉があると、
こっちもすぐ合わせられます！

もう届いている目標が、
これです。

「がっしりした体型に
なりたい！」

「全体的に少し絞って、
デカくしたい！」

写真が1枚あると、
その勢いが
そのまま伝わります📷

全問と写真、
そろえて送ってください！
待ってます！`;

const SURVEY_1220 = `年内に、来年の目標を
預かっておきたいなと
思っています😊

答えてもらうと、
予約の取りやすい時間や、
続けてほしいところを
店舗側で見られます。

来年の枠づくりに、
そのまま使います！

こんな声もすでにあります。

「目指せ週3！
写真の二の腕とお腹を
取り戻したい」

「周りから、
筋肉がついたと分かる
体型になりたい！」

全問と写真1枚、
そろえて送ってください📷

空欄があると送れません！`;

const SURVEY_1223 = `回答期限まで、
残り8日です😊

あなたの目標が書いてあると、
年初から迷わず
メニューを出せます！

写真があると、
「どこをこうしたい」が
文章より早く伝わります📷

届いている目標の
ひとつが、これです。

「姿勢を整えたうえで、
身体を大きくしたい！」

「女性らしくて、
でも筋肉のある体に
なりたい。
週3で通いたい！」

まだの方は、
全問と目標の写真1枚で
送ってください💪`;

const SURVEY_1227 = `12月31日が、
このアンケートの最終日です😊

答えておいてもらえると、
年明け一発目のセッションを、
その目標から始められます！

通い方の希望も、
一緒に見ておけます💪

すでに、こんな目標が
届いています。

「ほどよく細くなりたい。
スリムなお腹になりたい！」

「いい感じの体に
なりたい！」

うまく言語化できていなくても、
写真と一言で
十分伝わります📷

全問と写真1枚、
お願いします！`;

const SURVEY_1230 = `明日で、
2027年の目標アンケートは
締め切りです😊

ここに書いてもらったことは、
来年あなたを担当するときの
出発点にします！

メニュー、サポート、
通える時間。

全部、回答がある人から
先に形にできます💪

会員さんの目標には、
こんなものがあります。

「来年は忙しくなりそう
だけど、行けるときに
しっかり週3で通いたい！」

まだの方は、
今日か明日のうちに！

全問と、
目標の写真1枚で送れます📷`;

const GREETING_1231 = `今年もAbodyに通ってくれて、
本当にありがとうございました😊

来年も、少しでも体が変わって、
自信がつくように。

トレーナー一同で
サポートしていきます💪

2027年も、
一緒に頑張っていきましょう！`;

const SURVEY_1231 = `今年もAbodyに通ってくれて、
本当にありがとうございました😊

来年も、少しでも体が変わって、
自信がつくように。

トレーナー一同で
サポートしていきます💪

そのために、
2027年の目標を
今日中に預からせてください！

答えてもらえると、
年明け一発目のセッションを、
あなたの目標から始められます。

写真が1枚あると、
「どこをこうしたい」が
こっちにもすぐ伝わります📷

「春までに、
週2で通えるようになりたい！」

そんな一歩でも大丈夫です。

決まった目標がなくても、
「まだ決まっていない」を選んで、
写真と今の気持ちを
書いてもらえれば受け取れます！

全問と写真1枚、
今日中にお願いします！`;

export const YEAR_REVIEW_REMINDER_SLOTS: YearReviewReminderSlot[] = [
  slot("2026-12-12", 18, "survey", SURVEY_1212, null),
  slot("2026-12-16", 19, "survey", SURVEY_1216, null),
  slot("2026-12-20", 18, "survey", SURVEY_1220, null),
  slot("2026-12-23", 19, "survey", SURVEY_1223, null),
  slot("2026-12-27", 18, "survey", SURVEY_1227, null),
  slot("2026-12-30", 19, "survey", SURVEY_1230, null),
  slot("2026-12-31", 10, "final", SURVEY_1231, GREETING_1231),
];

function slot(
  date: string,
  hour: number,
  kind: YearReviewReminderKind,
  surveyText: string,
  greetingText: string | null
): YearReviewReminderSlot {
  return {
    id: date,
    date,
    hour,
    kind,
    reason: `year_review_2027_reminder_${date}`,
    thanksReason: kind === "final" ? `year_review_2027_thanks_${date}` : null,
    surveyText,
    greetingText,
  };
}

export function yearReviewReminderSlotById(id: string): YearReviewReminderSlot | null {
  return YEAR_REVIEW_REMINDER_SLOTS.find((item) => item.id === id) ?? null;
}

/** テストアカウントへ届ける順。31日は挨拶だけを先に、そのあと未回答向け。 */
export function yearReviewReminderPreviewSequence(): { id: string; mode: "survey" | "greeting" }[] {
  const sequence: { id: string; mode: "survey" | "greeting" }[] = [];
  for (const item of YEAR_REVIEW_REMINDER_SLOTS) {
    if (item.greetingText) sequence.push({ id: item.id, mode: "greeting" });
    sequence.push({ id: item.id, mode: "survey" });
  }
  return sequence;
}

type JstParts = { date: string; hour: number };

export function jstParts(now: Date): JstParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { date: `${pick("year")}-${pick("month")}-${pick("day")}`, hour: Number(pick("hour")) };
}

/** 予定時刻から2時間以内だけ送る。同じ枠の再実行は台帳で止める。 */
export function yearReviewReminderSlotAt(now: Date): YearReviewReminderSlot | null {
  const { date, hour } = jstParts(now);
  return (
    YEAR_REVIEW_REMINDER_SLOTS.find(
      (item) => item.date === date && hour >= item.hour && hour < item.hour + WINDOW_HOURS
    ) ?? null
  );
}

export type YearReviewReminderMember = {
  id: string;
  member_code?: string | null;
  name?: string | null;
  display_name?: string | null;
  membership_status?: string | null;
  line_user_id?: string | null;
};

export function normalizeMemberCode(code: string | null | undefined): string {
  return String(code ?? "")
    .trim()
    .toUpperCase()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

function isTestName(name: string | null | undefined): boolean {
  return /テスト/.test(String(name ?? "").replace(/\s/g, ""));
}

function isMealAccount(code: string): boolean {
  return /^MPS\d{3}$/.test(code);
}

export function isYearReviewReminderExcluded(member: YearReviewReminderMember): boolean {
  const code = normalizeMemberCode(member.member_code);
  if (!member.id || !code || !member.line_user_id) return true;
  if (EXCLUDE.has(code) || isMealAccount(code)) return true;
  if (isTestName(member.name) || isTestName(member.display_name)) return true;
  if (String(member.membership_status ?? "").toLowerCase() === "withdrawn") return true;
  return false;
}

export function yearReviewReminderMode(
  slot: YearReviewReminderSlot,
  answered: boolean
): "survey" | "greeting" | "skip" {
  if (slot.kind === "survey") return answered ? "skip" : "survey";
  return answered ? "greeting" : "survey";
}

export function yearReviewReminderLedgerReason(slot: YearReviewReminderSlot, mode: "survey" | "greeting"): string {
  if (mode === "greeting") {
    if (!slot.thanksReason) throw new Error("greeting ledger missing");
    return slot.thanksReason;
  }
  return slot.reason;
}

export type YearReviewLineMessage =
  | { type: "text"; text: string }
  | {
      type: "flex";
      altText: string;
      contents: Record<string, unknown>;
    };

export function buildYearReviewReminderMessages(
  slot: YearReviewReminderSlot,
  mode: "survey" | "greeting",
  surveyUrl: string
): YearReviewLineMessage[] {
  if (mode === "greeting") {
    if (!slot.greetingText) throw new Error("greeting text missing");
    return [{ type: "text", text: slot.greetingText }];
  }
  return [
    { type: "text", text: slot.surveyText },
    {
      type: "flex",
      altText: "アンケートに答える",
      contents: {
        type: "bubble",
        size: "mega",
        body: {
          type: "box",
          layout: "vertical",
          spacing: "md",
          contents: [
            {
              type: "text",
              text: "2027年の目標と、これからのAbody",
              weight: "bold",
              size: "lg",
              color: "#1e293b",
              wrap: true,
            },
            {
              type: "text",
              text: "全問と、目標のイメージ写真1枚が必須です。",
              wrap: true,
              size: "sm",
              color: "#334155",
            },
          ],
        },
        footer: {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "button",
              style: "primary",
              color: YEAR_REVIEW_ACCENT,
              height: "sm",
              action: { type: "uri", label: "アンケートに答える", uri: surveyUrl },
            },
          ],
        },
      },
    },
  ];
}

export function yearReviewAnsweredNote(content: string | null | undefined): boolean {
  return String(content ?? "").includes(YEAR_REVIEW_REMINDER_MARKER);
}
