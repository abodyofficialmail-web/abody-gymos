import { DateTime } from "luxon";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { getMemberIdFromCookie } from "../../../_cookies";
import { restoreMealSessionTicket } from "@/lib/mealSessionTicket";
import { trainingVisitCancelBlock } from "@/lib/trainingVisitGuard";
import { insertReservationChangeLog, requestUserAgent, revertReservationChange } from "@/lib/reservationChangeLog";

function json(body: any, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export async function PATCH(request: Request, ctx: { params: { reservationId: string } }) {
  try {
    const memberId = getMemberIdFromCookie();
    if (!memberId) return json({ error: "未ログイン" }, 401);

    const supabase = createSupabaseServiceClient();
    const prior = await (supabase as any)
      .from("reservations")
      .select("notes, status, start_at, end_at, store_id, session_type")
      .eq("id", ctx.params.reservationId)
      .eq("member_id", memberId)
      .maybeSingle();
    const nowIso = new Date().toISOString();
    const startAt = String(prior.data?.start_at ?? "");
    if (startAt && String(prior.data?.status ?? "") !== "cancelled") {
      const start = DateTime.fromISO(startAt);
      const now = DateTime.fromISO(nowIso);
      if (start.isValid && now.isValid && now.toMillis() >= start.toMillis()) {
        return json({ error: "開始時刻を過ぎた予約はキャンセルできません" }, 409);
      }
      const visitBlock = await trainingVisitCancelBlock(supabase, memberId, startAt);
      if (visitBlock) return json({ error: visitBlock }, 409);
    }
    const { data: updated, error } = await (supabase as any)
      .from("reservations")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", ctx.params.reservationId)
      .eq("member_id", memberId)
      .select("id, status, start_at, end_at, store_id")
      .maybeSingle();

    if (error) return json({ error: "キャンセルに失敗しました", detail: error.message }, 500);
    if (!updated) return json({ error: "予約が見つかりません" }, 404);

    if (String(prior.data?.status ?? "") !== "cancelled") {
      try {
        await insertReservationChangeLog(supabase, {
          reservation_id: String(updated.id),
          member_id: memberId,
          action: "cancel",
          source: "member_page",
          actor_type: "member",
          actor_id: memberId,
          actor_label: "マイページ",
          before_status: prior.data?.status ?? null,
          after_status: "cancelled",
          before_start_at: prior.data?.start_at ?? null,
          before_end_at: prior.data?.end_at ?? null,
          before_store_id: prior.data?.store_id ?? null,
          after_start_at: updated.start_at ?? prior.data?.start_at ?? null,
          after_end_at: updated.end_at ?? prior.data?.end_at ?? null,
          after_store_id: updated.store_id ?? prior.data?.store_id ?? null,
          user_agent: requestUserAgent(request),
        });
      } catch (e) {
        await revertReservationChange(supabase, String(updated.id), {
          store_id: String(prior.data?.store_id ?? updated.store_id ?? ""),
          start_at: String(prior.data?.start_at ?? ""),
          end_at: String(prior.data?.end_at ?? ""),
          status: prior.data?.status ?? "confirmed",
          session_type: prior.data?.session_type ?? null,
          notes: prior.data?.notes ?? null,
        });
        const detail = e instanceof Error ? e.message : String(e);
        return json({ error: "操作者の記録に失敗したため、キャンセルを取り消しました", detail }, 500);
      }
    }

    const mealTicketBooking = String(prior.data?.notes ?? "").includes("meal_personal_ticket");
    if (mealTicketBooking && String(prior.data?.status ?? "") !== "cancelled") {
      await restoreMealSessionTicket(supabase, memberId);
    }

    return json({ ok: true, reservation: updated }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: "エラーが発生しました", detail: message }, 500);
  }
}
