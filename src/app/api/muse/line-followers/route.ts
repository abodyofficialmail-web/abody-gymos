import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { requireMuseAuth } from "@/lib/museApiAuth";
import { museJson, parseMuseDateRange } from "@/lib/museApi";
import {
  aggregateLineFollowers,
  type LineFollowEventRow,
  type LineFollowerSnapshotRow,
} from "@/lib/museLineFollowers";
import { countsAsMemberLineFollow } from "@/lib/lineTrialChannel";

export const dynamic = "force-dynamic";

const PAGE = 1000;
const MAX_ROWS = 20000;

function isMissingTableError(error: { message?: string } | null): boolean {
  return !!error && /does not exist|schema cache/i.test(error.message ?? "");
}

/**
 * GET /api/muse/line-followers?from=YYYY-MM-DD&to=YYYY-MM-DD（JST、最大92日）
 * 店舗別のLINE友だち追加・ブロック・純増と、直近スナップショットの友だち数。
 * line_follow_events / line_follower_snapshots が無い環境でもエラーにせず 0 / null を返す。
 * 個人情報（LINEユーザーID等）は返さない。
 */
export async function GET(req: Request) {
  const auth = requireMuseAuth(req, "read");
  if (!auth.ok) return museJson({ ok: false, error: auth.error }, auth.status);

  const params = new URL(req.url).searchParams;
  const parsedRange = parseMuseDateRange(params, 92);
  if (!parsedRange.ok) return museJson({ ok: false, error: parsedRange.error }, 400);
  const { range } = parsedRange;

  try {
    const supabase = createSupabaseServiceClient();

    const { data: stores, error: storesErr } = await supabase
      .from("stores")
      .select("id, name")
      .order("name", { ascending: true });
    if (storesErr) throw storesErr;

    // 期間内の follow / unfollow イベント（個人情報は取得しない）
    const events: LineFollowEventRow[] = [];
    let eventsTableMissing = false;
    let truncated = false;
    for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
      const { data: rows, error } = await supabase
        .from("line_follow_events" as never)
        .select("store_id, line_channel_key, event_type")
        .gte("followed_at", range.fromIso)
        .lt("followed_at", range.toExclusiveIso)
        .order("followed_at", { ascending: true })
        .range(offset, offset + PAGE - 1);
      if (error) {
        if (isMissingTableError(error)) {
          eventsTableMissing = true;
          break;
        }
        throw error;
      }
      const batch = (rows ?? []) as unknown as LineFollowEventRow[];
      events.push(...batch);
      if (batch.length < PAGE) break;
      if (offset + PAGE >= MAX_ROWS) truncated = true;
    }

    // 直近の友だち数スナップショット（店舗ごとに最新行を集計側で採用）
    let snapshots: LineFollowerSnapshotRow[] = [];
    let snapshotsTableMissing = false;
    const { data: snapRows, error: snapErr } = await supabase
      .from("line_follower_snapshots" as never)
      .select("store_id, snapshot_date, followers_count, blocks")
      .order("snapshot_date", { ascending: false })
      .limit(MAX_ROWS);
    if (snapErr) {
      if (isMissingTableError(snapErr)) snapshotsTableMissing = true;
      else throw snapErr;
    } else {
      snapshots = (snapRows ?? []) as unknown as LineFollowerSnapshotRow[];
    }

    const storeStats = aggregateLineFollowers({
      stores: (stores ?? []).map((s) => ({ id: String(s.id), name: String(s.name) })),
      events,
      snapshots,
      countsAsMemberLineFollow,
    });

    return museJson({
      ok: true,
      from: range.from,
      to: range.to,
      events_fetched: events.length,
      truncated,
      notes: [
        "follows / unfollows は line_follow_events の follow / unfollow 件数（体験用LINE trial_* は除く）",
        "net は follows - unfollows",
        "followers_latest は line_follower_snapshots の直近値（無ければ null）",
        ...(eventsTableMissing ? ["line_follow_events テーブルが無いため追加数は 0"] : []),
        ...(snapshotsTableMissing
          ? ["line_follower_snapshots テーブルが無いため友だち数は null"]
          : []),
      ],
      stores: storeStats,
    });
  } catch (e) {
    console.error("[muse-api] line-followers error", e);
    return museJson({ ok: false, error: "internal_error" }, 500);
  }
}
