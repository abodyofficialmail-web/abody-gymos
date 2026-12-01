import { DateTime } from "luxon";
import type { SupabaseClient } from "@supabase/supabase-js";

const TZ = "Asia/Tokyo";

export type ReservationChangeAction = "cancel" | "reschedule" | "create";
export type ReservationChangeSource = "member_page" | "admin_dashboard" | "admin_bulk_line";
export type ReservationChangeActorType = "member" | "trainer" | "system";

export type ReservationChangeLogRow = {
  id: string;
  reservation_id: string;
  member_id: string | null;
  action: ReservationChangeAction;
  source: ReservationChangeSource;
  actor_type: ReservationChangeActorType;
  actor_id: string | null;
  actor_label: string | null;
  before_status: string | null;
  after_status: string | null;
  before_start_at: string | null;
  before_end_at: string | null;
  before_store_id: string | null;
  after_start_at: string | null;
  after_end_at: string | null;
  after_store_id: string | null;
  user_agent: string | null;
  created_at: string;
};

export async function insertReservationChangeLog(
  supabase: SupabaseClient,
  row: {
    reservation_id: string;
    member_id?: string | null;
    action: ReservationChangeAction;
    source: ReservationChangeSource;
    actor_type: ReservationChangeActorType;
    actor_id?: string | null;
    actor_label?: string | null;
    before_status?: string | null;
    after_status?: string | null;
    before_start_at?: string | null;
    before_end_at?: string | null;
    before_store_id?: string | null;
    after_start_at?: string | null;
    after_end_at?: string | null;
    after_store_id?: string | null;
    user_agent?: string | null;
  }
): Promise<void> {
  const { error } = await (supabase as any).from("reservation_change_logs").insert({
    reservation_id: row.reservation_id,
    member_id: row.member_id ?? null,
    action: row.action,
    source: row.source,
    actor_type: row.actor_type,
    actor_id: row.actor_id ?? null,
    actor_label: row.actor_label ?? null,
    before_status: row.before_status ?? null,
    after_status: row.after_status ?? null,
    before_start_at: row.before_start_at ?? null,
    before_end_at: row.before_end_at ?? null,
    before_store_id: row.before_store_id ?? null,
    after_start_at: row.after_start_at ?? null,
    after_end_at: row.after_end_at ?? null,
    after_store_id: row.after_store_id ?? null,
    user_agent: row.user_agent ? row.user_agent.slice(0, 400) : null,
  });
  if (error) {
    throw new Error(`操作者の記録に失敗しました: ${error.message}`);
  }
}

/** 操作者を残せなかった予約変更を、変更前の時刻と状態に戻す。 */
export async function revertReservationChange(
  supabase: SupabaseClient,
  id: string,
  snapshot: {
    store_id: string;
    start_at: string;
    end_at: string;
    status?: string | null;
    session_type?: string | null;
    notes?: string | null;
  }
): Promise<void> {
  const { error } = await (supabase as any)
    .from("reservations")
    .update({
      store_id: snapshot.store_id,
      start_at: snapshot.start_at,
      end_at: snapshot.end_at,
      status: snapshot.status ?? "confirmed",
      session_type: snapshot.session_type ?? null,
      notes: snapshot.notes ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error) console.error("reservation revert failed", error.message);
}

/** 操作者を残せなかった新規予約を消す。 */
export async function deleteUnloggedReservation(supabase: SupabaseClient, id: string): Promise<void> {
  const { error } = await supabase.from("reservations").delete().eq("id", id);
  if (error) console.error("unlogged reservation delete failed", error.message);
}

export function requestUserAgent(req: Request): string | null {
  return req.headers.get("user-agent");
}

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const dt = DateTime.fromISO(iso).setZone(TZ);
  if (!dt.isValid) return "—";
  return dt.setLocale("ja").toFormat("M/d HH:mm");
}

export function formatReservationChangeSummary(row: {
  action: string;
  source: string;
  actor_label?: string | null;
  created_at: string;
  before_start_at?: string | null;
  after_start_at?: string | null;
}): string {
  const when = DateTime.fromISO(row.created_at).setZone(TZ);
  const whenText = when.isValid ? when.toFormat("M/d HH:mm") : "";
  const who =
    row.source === "member_page"
      ? "マイページ"
      : row.source === "admin_bulk_line"
        ? "一括キャンセルAPI"
        : row.actor_label
          ? `担当トレーナー（${row.actor_label}）`
          : "管理画面";
  if (row.action === "cancel") {
    const slot = fmtTime(row.before_start_at);
    return slot !== "—" ? `${whenText} ${who}が ${slot} の予約をキャンセル` : `${whenText} ${who}がキャンセル`;
  }
  if (row.action === "create") return `${whenText} ${who}が予約追加`;
  if (row.action === "reschedule") {
    return `${whenText} ${who}が ${fmtTime(row.before_start_at)} → ${fmtTime(row.after_start_at)} に変更`;
  }
  return `${whenText} ${who}`;
}
