/**
 * Muse 専用 API の共通ヘルパー（レスポンス・日付範囲・ページング）。
 * 日付はすべて Asia/Tokyo の暦日（YYYY-MM-DD）で受け取る。
 */

export function museJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

export function todayJst(now: Date = new Date()): string {
  // JST は UTC+9 固定（夏時間なし）
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function isRealYmd(ymd: string): boolean {
  if (!YMD_RE.test(ymd)) return false;
  const d = new Date(`${ymd}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === ymd;
}

function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type MuseDateRange = {
  from: string;
  to: string;
  /** from 日 00:00 JST の ISO 文字列 */
  fromIso: string;
  /** to 翌日 00:00 JST の ISO 文字列（排他上限） */
  toExclusiveIso: string;
  /** to 翌日の YYYY-MM-DD（joined_at のような日付カラム比較用） */
  toExclusiveYmd: string;
};

export function parseMuseDateRange(
  params: URLSearchParams,
  maxDays: number
): { ok: true; range: MuseDateRange } | { ok: false; error: string } {
  const from = params.get("from")?.trim() || todayJst();
  const to = params.get("to")?.trim() || from;
  if (!isRealYmd(from) || !isRealYmd(to)) {
    return { ok: false, error: "from/to は YYYY-MM-DD 形式で指定してください" };
  }
  if (to < from) return { ok: false, error: "to は from 以降の日付にしてください" };
  const days =
    (new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) /
      86400000 +
    1;
  if (days > maxDays) {
    return { ok: false, error: `期間は最大 ${maxDays} 日までです` };
  }
  const toExclusiveYmd = addDaysYmd(to, 1);
  return {
    ok: true,
    range: {
      from,
      to,
      fromIso: `${from}T00:00:00+09:00`,
      toExclusiveIso: `${toExclusiveYmd}T00:00:00+09:00`,
      toExclusiveYmd,
    },
  };
}

export function parseMusePagination(
  params: URLSearchParams,
  defaultLimit: number,
  maxLimit: number
): { limit: number; offset: number } {
  const rawLimit = Number(params.get("limit"));
  const rawOffset = Number(params.get("offset"));
  const limit =
    Number.isFinite(rawLimit) && rawLimit > 0
      ? Math.min(Math.floor(rawLimit), maxLimit)
      : defaultLimit;
  const offset =
    Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;
  return { limit, offset };
}

/** PostgREST の or/ilike に埋め込む検索語のエスケープ */
export function escapeIlikeTerm(term: string): string {
  return term.replace(/[%_\\]/g, "\\$&").replace(/[,()]/g, " ").trim();
}
