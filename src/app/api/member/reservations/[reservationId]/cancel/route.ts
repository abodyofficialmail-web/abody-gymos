import { DateTime } from "luxon";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { getMemberIdFromCookie } from "../../../_cookies";
import { restoreMealSessionTicket } from "@/lib/mealSessionTicket";
import { trainingVisitCancelBlock } from "@/lib/trainingVisitGuard";

function json(body: any, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export async function PATCH(_request: Request, ctx: { params: { reservationId: string } }) {
  try {
    const memberId = getMemberIdFromCookie();
    if (!memberId) return json({ error: "未ログイン" }, 401);

    const supabase = createSupabaseServiceClient();
    const prior = await (supabase as any)
      .from("reservations")
      .select("notes, status, start_at")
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
      .select("id, status")
      .maybeSingle();

    if (error) return json({ error: "キャンセルに失敗しました", detail: error.message }, 500);
    if (!updated) return json({ error: "予約が見つかりません" }, 404);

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
