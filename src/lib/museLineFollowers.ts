/**
 * Muse API: 店舗別 LINE 友だち追加・ブロック集計（純粋関数）。
 * 体験用LINEアカウント（trial_*）の追加は会員向け公式LINEの数字に混ぜない
 * （loadAdsMarketingReport と同じ考え方）。判定は countsAsMemberLineFollow を
 * 呼び出し側から渡す。個人情報は集計に使わず返さない。
 */

export type LineFollowEventRow = {
  store_id: string | null;
  line_channel_key: string | null;
  event_type: string | null;
};

export type LineFollowerSnapshotRow = {
  store_id: string | null;
  snapshot_date: string | null;
  followers_count: number | string | null;
  blocks?: number | string | null;
};

export type StoreLineFollowers = {
  store_id: string | null;
  store_name: string | null;
  /** 期間内の友だち追加（follow）件数 */
  follows: number;
  /** 期間内のブロック（unfollow）件数 */
  unfollows: number;
  /** 純増 = follows - unfollows */
  net: number;
  /** 直近スナップショットの友だち数（無ければ null） */
  followers_latest: number | null;
  /** followers_latest の snapshot_date（無ければ null） */
  followers_latest_date: string | null;
  /** 直近スナップショットのブロック数（無ければ null） */
  blocks_latest: number | null;
};

function emptyStore(storeId: string | null, storeName: string | null): StoreLineFollowers {
  return {
    store_id: storeId,
    store_name: storeName,
    follows: 0,
    unfollows: 0,
    net: 0,
    followers_latest: null,
    followers_latest_date: null,
    blocks_latest: null,
  };
}

function toCount(value: number | string | null | undefined): number | null {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function aggregateLineFollowers(params: {
  stores: Array<{ id: string; name: string }>;
  events: LineFollowEventRow[];
  snapshots: LineFollowerSnapshotRow[];
  countsAsMemberLineFollow: (channelKey: unknown) => boolean;
}): StoreLineFollowers[] {
  const byStore = new Map<string, StoreLineFollowers>();
  for (const s of params.stores) byStore.set(s.id, emptyStore(s.id, s.name));
  const unknown = emptyStore(null, null);

  for (const e of params.events) {
    if (!params.countsAsMemberLineFollow(e.line_channel_key)) continue;
    const stats = (e.store_id && byStore.get(e.store_id)) || unknown;
    if (e.event_type === "follow") stats.follows += 1;
    else if (e.event_type === "unfollow") stats.unfollows += 1;
  }

  // スナップショットは店舗ごとに snapshot_date が最も新しい行を採用する。
  for (const snap of params.snapshots) {
    if (!snap.store_id || !snap.snapshot_date) continue;
    const stats = byStore.get(snap.store_id);
    if (!stats) continue;
    if (
      stats.followers_latest_date == null ||
      snap.snapshot_date > stats.followers_latest_date
    ) {
      stats.followers_latest_date = snap.snapshot_date;
      stats.followers_latest = toCount(snap.followers_count);
      stats.blocks_latest = toCount(snap.blocks);
    }
  }

  const result = [...byStore.values()];
  for (const stats of result) stats.net = stats.follows - stats.unfollows;
  if (unknown.follows > 0 || unknown.unfollows > 0) {
    unknown.net = unknown.follows - unknown.unfollows;
    result.push(unknown);
  }
  return result;
}
