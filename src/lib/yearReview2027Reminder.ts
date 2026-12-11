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

const SURVEY_1212 = `今年も一緒にトレーニングできて
うれしかったです😊
いつもありがとうございます！

今日は、アンケートがまだの方に
LINEしています。

来年のメニューを考える前に、
今、どこを変えていきたいか
一度聞かせてもらえませんか？

「平日の夜なら通いやすい」など、
今の生活に合う時間も
教えてもらえると助かります。

全問に答えて、目標の写真を
1枚添えると送信できます。
昔の写真でも、
目指したい体型の画像でもOKです。
顔は写っていなくて大丈夫です！`;

const SURVEY_1216 = `次のトレーニング、
今いちばん頑張りたいところから
始めましょう💪

たとえば「背中を鍛えたい」って
先に聞いていたら、
次に来てくださる日までに
種目を考えておけます！

食事で困っていることや、
ストレッチでほぐしたいところも、
気になっていることがあれば
書いてくださいね。
次にお会いしたときに一緒にやりましょう！

全問に答えて、目標の写真を
1枚添えると送信できます。
昔の写真や、目指したい体型の画像でOK。
顔は写っていなくて大丈夫です😊`;

const SURVEY_1220 = `「春までに週2で
通えるようになりたい」

アンケートに、
こんな回答をいただきました😊

週2で通うなら、
仕事帰りとお休みの日、
どっちが来やすいかな。
こういうところまで
一緒に考えられたらと思っています。

来やすい曜日や時間、
「Abodyのここは続けてほしい」
ということも、ぜひ教えてください。
来年の予約枠やお店づくりに
活かしていきます！

全問に答えて、目標の写真を
1枚添えると送信できます。
昔の写真も、目指したい体型の画像もOK。
顔が写っていなくても大丈夫です。`;

const SURVEY_1223 = `「この頃の体に戻したいな」って
思う写真があれば、
ぜひ見せてください📷

写真があると、
「この服を着たときの
お腹まわりが好きだった」みたいに、
どこをどう変えたいかが伝わります。

そこまで分かると、
年明けの初回から
目指したいところに合わせて
メニューを用意できます💪

全問に答えて、写真を
1枚添えると送信できます。
昔の写真でも、
目指したい体型の画像でもOKです。
顔は写っていなくて大丈夫です！

今年も、忙しい中で時間を作って
通ってくださって、ありがとうございます。
来年も「できるようになった！」って
一緒に喜べることを増やせるように、
僕たちも一回ずつ大事に見ていきます😊`;

const SURVEY_1227 = `年明けの一発目は、
やりたいことから始めましょう💪

「もう少し肩に丸みがほしい」
「しゃがむ動きを楽にしたい」
ふと思っていることを
ひと言書いてもらえたらうれしいです。

うまく言葉にできなければ、
写真に「こんな感じ」と添えるだけでも。
年明けにお会いしたら、
その写真を見ながら、
最初に何をやるか一緒に決めましょう。

全問に答えて、目標の写真を
1枚添えると送信できます。
昔の写真や、目指したい体型の画像でOK。
顔は写っていなくて大丈夫です😊`;

const SURVEY_1230 = `来年も担当させていただくので、
今のうちに聞いておきたいことが
あります。

来年も続けたいことや、
今ちょっとやりづらいこと、
思い当たるものがあれば
教えてもらえませんか？

「仕事帰りは疲れているから、
最初に少し体をほぐしたい」
そんなことも、聞けるとうれしいです。

書いてくださった方から順に、
メニューやサポートの内容、
通いやすい時間帯を考えていきますね。

全問に答えて、目標の写真を
1枚添えると送信できます。
昔の写真でも、
目指したい体型の画像でもOKです。
顔が写っていなくても大丈夫です。`;

const GREETING_1231 = `今年もAbodyに通ってくださって、
本当にありがとうございました😊

忙しい日も時間を作って、
トレーニングに来てくださること、
いつもうれしく思っています。

来年は、ふとしたときに
「前より体が動きやすいな」
「ちょっと自信がついてきたな」って
感じてもらえるように、
トレーナーみんなでサポートします。

2027年も一緒に頑張りましょう💪
よいお年をお迎えください！`;

const SURVEY_1231 = `今年もAbodyに通ってくださって、
本当にありがとうございました😊

忙しい日も時間を作って、
トレーニングに来てくださること、
いつもうれしく思っています。

来年は、ふとしたときに
「前より体が動きやすいな」
「ちょっと自信がついてきたな」って
感じてもらえるように、
トレーナーみんなでサポートします。

2027年も一緒に頑張りましょう💪
よいお年をお迎えください！

最後にひとつだけ。
今日中に、来年の目標を
預からせてもらえませんか？

まだ考え中なら、
「まだ決まっていない」を選んで、
写真と今の気持ちを
ひと言書いてもらえれば大丈夫です。

「運動のペースを戻したい」など、
今思っていることを聞けたら、
年明けにできそうなことから
一緒に考えたいです😊

全問に答えて、写真を
1枚添えると送信できます。
昔の写真でも、
目指したい体型の画像でもOKです。
顔は写っていなくて大丈夫です！`;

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
