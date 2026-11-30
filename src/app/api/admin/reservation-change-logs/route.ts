import { DateTime } from "luxon";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import type { ReservationChangeLogRow } from "@/lib/reservationChangeLog";
import { formatReservationChangeSummary } from "@/lib/reservationChangeLog";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const reservationId = url.searchParams.get("reservation_id")?.trim() || "";
    const memberId = url.searchParams.get("member_id")?.trim() || "";
    const dateYmd = url.searchParams.get("date")?.trim() || "";
    if (!reservationId && !memberId && !dateYmd) {
      return json({ error: "reservation_id / member_id / date のいずれかを指定してください" }, 400);
    }

    const supabase = createSupabaseServiceClient();
    let q = (supabase as any)
      .from("reservation_change_logs")
      .select(
        "id, reservation_id, member_id, action, source, actor_type, actor_id, actor_label, before_status, after_status, before_start_at, before_end_at, before_store_id, after_start_at, after_end_at, after_store_id, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(200);

    if (reservationId) q = q.eq("reservation_id", reservationId);
    if (memberId) q = q.eq("member_id", memberId);
    if (dateYmd) {
      const start = DateTime.fromISO(dateYmd, { zone: "Asia/Tokyo" }).startOf("day");
      if (!start.isValid) return json({ error: "date が不正です" }, 400);
      q = q.gte("created_at", start.toUTC().toISO()).lt("created_at", start.plus({ days: 1 }).toUTC().toISO());
    }

    const { data, error } = await q;
    if (error) {
      const msg = String(error.message ?? "");
      if (/reservation_change_logs|does not exist|schema cache/i.test(msg)) {
        return json({ logs: [] }, 200);
      }
      return json({ error: "履歴の取得に失敗しました", detail: error.message }, 500);
    }

    const logs = ((data ?? []) as ReservationChangeLogRow[]).map((row) => ({
      ...row,
      summary: formatReservationChangeSummary(row),
    }));
    return json({ logs }, 200);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
}
