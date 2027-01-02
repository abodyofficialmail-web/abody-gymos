/**
 * Museチャットから変更できるLINE文面テンプレート。
 * DB（muse_line_copy_settings）に保存があればそれを使い、無ければデフォルトを使う。
 * プレースホルダ: {name}=お客様名（さん無し） {store}=「新宿店」等（不明時は空）
 * {host}=担当トレーナー名 {campaign}=キャンペーン期間中だけ入る一文（期間外は空）
 */
export const TRIAL_BOOKING_MENU_COPY_KEY = "trial_booking_menu_text";
export const TRIAL_GREETING_COPY_KEY = "trial_greeting_text";
export const TRIAL_GREETING_BOOKING_COPY_KEY = "trial_greeting_booking_text";
export const LINE_COPY_MAX_LENGTH = 2000;

/** 新春キャンペーン訴求を出す期限（2027-01-24 23:59 JST）。 */
export const TRIAL_CAMPAIGN_TEXT_END = new Date("2027-01-24T23:59:59+09:00");
export const TRIAL_CAMPAIGN_TEXT =
  "1月24日までは新春キャンペーンで、初月500円・入会金無料です（各店舗先着10名）。";

export const DEFAULT_TRIAL_BOOKING_MENU_TEMPLATE = `{name}さん、無料体験をご希望いただきありがとうございます😊
Abody{store}の{host}です！

{campaign}

下記のボタンから、ご希望の日時を第3希望までお選びください。
運動が久しぶりの方や、トレーニングが初めての方でも大丈夫です🔥

ご不明点があれば、こちらのLINEでお気軽にどうぞ！`;

/** 体験用LINEの友だち追加時挨拶（1通目）。{name} はLINE表示名。 */
export const DEFAULT_TRIAL_GREETING_TEMPLATE = `友だち追加ありがとうございます。Abody{store}です。

{campaign}

{name}さんに合った体験内容をご案内するため、よければ6つだけ教えてください。`;

/** 体験用LINEの友だち追加時挨拶（アンケートカードの後の3通目）。 */
export const DEFAULT_TRIAL_GREETING_BOOKING_TEMPLATE =
  "すぐに予約したい方は、下のメニュー「無料体験予約」からどうぞ。";

export type LineCopyVars = {
  name?: string;
  storeName: string;
  host?: string;
  now?: Date;
};

export function renderLineCopyTemplate(template: string, vars: LineCopyVars): string {
  const now = vars.now ?? new Date();
  const campaign = now.getTime() <= TRIAL_CAMPAIGN_TEXT_END.getTime() ? TRIAL_CAMPAIGN_TEXT : "";
  const store = vars.storeName.trim() ? `${vars.storeName.trim()}店` : "";
  const rendered = template
    .replaceAll("{name}", vars.name ?? "")
    .replaceAll("{store}", store)
    .replaceAll("{host}", vars.host ?? "")
    .replaceAll("{campaign}", campaign);
  // {campaign} が空になったときの余分な空行を整理する
  return rendered.replace(/\n{3,}/g, "\n\n").trim();
}

export function validateLineCopyBody(body: unknown): { ok: true; body: string } | { ok: false; error: string } {
  if (typeof body !== "string" || !body.trim()) return { ok: false, error: "body が空です。" };
  if (body.length > LINE_COPY_MAX_LENGTH) {
    return { ok: false, error: `body は${LINE_COPY_MAX_LENGTH}文字以内にしてください。` };
  }
  return { ok: true, body };
}

type CopyRow = { key?: string; body?: string; updated_at?: string };
type CopyQueryClient = {
  from: (table: string) => {
    select: (cols: string) => Promise<{ data: CopyRow[] | null; error: unknown }>;
  };
};

export type LineCopyLoadResult = {
  template: { body: string; updatedAt: string | null } | null;
  /** DBエラー時のメッセージ（診断用。秘密情報は含まない）。行が無いだけの場合は null。 */
  dbError: string | null;
  /** テーブル内の行数（診断用）。取得失敗時は null。 */
  rowCount: number | null;
};

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const e = error as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown };
    return [e.code, e.message, e.details, e.hint].filter((v) => typeof v === "string" && v).join(" / ") || "unknown db error";
  }
  return String(error);
}

/**
 * DBの文面を読む（診断情報付き）。
 * `key` カラムへの eq フィルタ＋maybeSingle 経由だと本番で保存済み行が読めなかったため、
 * 全行（文面設定は数件）を取得してJS側でkey一致を探す方式にする。
 */
export async function loadLineCopyTemplateWithDiagnostics(
  supabase: CopyQueryClient,
  key: string,
): Promise<LineCopyLoadResult> {
  try {
    const { data, error } = await supabase.from("muse_line_copy_settings").select("key, body, updated_at");
    if (error) return { template: null, dbError: errorMessage(error), rowCount: null };
    const rows = Array.isArray(data) ? data : [];
    const row = rows.find((r) => r?.key === key);
    if (!row?.body?.trim()) return { template: null, dbError: null, rowCount: rows.length };
    return { template: { body: row.body, updatedAt: row.updated_at ?? null }, dbError: null, rowCount: rows.length };
  } catch (e) {
    return { template: null, dbError: errorMessage(e), rowCount: null };
  }
}

/** DBの文面を読む。テーブル/行が無い・失敗時は null（デフォルトにフォールバック）。 */
export async function loadLineCopyTemplate(
  supabase: CopyQueryClient,
  key: string,
): Promise<{ body: string; updatedAt: string | null } | null> {
  const { template } = await loadLineCopyTemplateWithDiagnostics(supabase, key);
  return template;
}
