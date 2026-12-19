import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { requireMuseAuth } from "@/lib/museApiAuth";
import { museJson, parseMuseDateRange } from "@/lib/museApi";
import { isOfficialConsumedCancel } from "@/lib/attendedVisit";

export const dynamic = "force-dynamic";

const PAGE = 1000;
const MAX_ROWS = 20000;

type StoreStats = {
  store_id: string | null;
  store_name: string | null;
  reservations_total: number;
  by_status: Record<string, number>;
  member_reservations: number;
  trial_reservations: number;
  /** 開始済み・キャンセル以外・消化キャンセル以外（attendedVisit と同じ考え方） */
  attended: number;
  cancellations: number;
  /** notes の karte_consumed_cancel=no_show 等で判定できる未来店 */
  no_shows: number;
  /** members.joined_at が期間内の新規入会（joined_at 未入力の会員は数えない） */
  new_enrollments: number;
};

function emptyStats(storeId: string | null, storeName: string | null): StoreStats {
  return {
    store_id: storeId,
    store_name: storeName,
    reservations_total: 0,
    by_status: {},
    member_reservations: 0,
    trial_reservations: 0,
    attended: 0,
    cancellations: 0,
    no_shows: 0,
    new_enrollments: 0,
  };
}

/**
 * GET /api/muse/stats?from=YYYY-MM-DD&to=YYYY-MM-DD（JST、最大92日）
 * 店舗別の予約・体験・来店・キャンセル・未来店・新規入会（joined_at 基準）。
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

    const byStore = new Map<string, StoreStats>();
    for (const s of stores ?? []) byStore.set(s.id, emptyStats(s.id, s.name));
    const unknown = emptyStats(null, null);

    const nowMs = Date.now();
    let fetched = 0;
    let truncated = false;
    for (let offset = 0; offset < MAX_ROWS; offset += PAGE) {
      const { data: rows, error } = await supabase
        .from("reservations")
        .select("store_id, member_id, status, start_at, notes")
        .gte("start_at", range.fromIso)
        .lt("start_at", range.toExclusiveIso)
        .order("start_at", { ascending: true })
        .range(offset, offset + PAGE - 1);
      if (error) throw error;
      const batch = rows ?? [];
      fetched += batch.length;
      for (const r of batch) {
        const stats = byStore.get(r.store_id) ?? unknown;
        const status = String(r.status ?? "unknown").trim().toLowerCase() || "unknown";
        stats.reservations_total += 1;
        stats.by_status[status] = (stats.by_status[status] ?? 0) + 1;
        if (r.member_id) stats.member_reservations += 1;
        else stats.trial_reservations += 1;

        const isCancelled = status === "cancelled" || status === "canceled";
        const consumedCancel = isOfficialConsumedCancel(r.notes);
        if (isCancelled) stats.cancellations += 1;
        if (consumedCancel && /no_show/.test(String(r.notes ?? ""))) stats.no_shows += 1;
        const startMs = new Date(r.start_at).getTime();
        if (!isCancelled && !consumedCancel && startMs <= nowMs) stats.attended += 1;
      }
      if (batch.length < PAGE) break;
      if (offset + PAGE >= MAX_ROWS) truncated = true;
    }

    // 新規入会: joined_at（入会日）基準。未入力の会員は含まれない。
    const { data: joined, error: joinedErr } = await supabase
      .from("members")
      .select("store_id")
      .gte("joined_at", range.from)
      .lt("joined_at", range.toExclusiveYmd)
      .limit(MAX_ROWS);
    if (joinedErr) throw joinedErr;
    for (const m of joined ?? []) {
      const stats = (m.store_id && byStore.get(m.store_id)) || unknown;
      stats.new_enrollments += 1;
    }

    const storeStats = [...byStore.values()];
    if (
      unknown.reservations_total > 0 ||
      unknown.new_enrollments > 0
    ) {
      storeStats.push(unknown);
    }

    return museJson({
      ok: true,
      from: range.from,
      to: range.to,
      reservations_fetched: fetched,
      truncated,
      notes: [
        "trial_reservations は member_id が無い予約（体験・ゲスト）",
        "attended は開始済みでキャンセル・消化キャンセル以外の予約数",
        "new_enrollments は members.joined_at 基準（未入力の会員は含まない）",
      ],
      stores: storeStats,
    });
  } catch (e) {
    console.error("[muse-api] stats error", e);
    return museJson({ ok: false, error: "internal_error" }, 500);
  }
}
