import { DateTime } from "luxon";
import { getMemberIdFromCookie } from "../_cookies";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { isMemberLabPreview } from "@/lib/memberLabPreview";
import { listAttendedVisitDates } from "@/lib/attendedVisit";
import { isConsumedCancelNote } from "@/lib/karteConsumedCancel";
import { canBookOrLogin } from "@/lib/memberMembershipStatus";
import { remainingBookableKoma } from "@/lib/booking/memberBookingRules";
import { loadMemberBookingRuleContext, snapshotFromContext } from "@/lib/booking/memberBookingRulesDb";
import { fetchOnShiftTrainerNamesBySlots } from "@/lib/onShiftTrainers";
import { fetchTrainerVisibilityPassForMemberId } from "@/lib/trainerVisibilityPass";

const TZ = "Asia/Tokyo";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function formatTicketExpiryNote(note: string): string | null {
  const parts = [...note.matchAll(/(\d+)枚は(\d{4})-(\d{2})-(\d{2})まで/g)];
  if (parts.length === 0) return null;
  return parts.map((p) => `${p[1]}枚は${Number(p[3])}/${Number(p[4])}まで`).join("、");
}

export async function GET(request: Request) {
  try {
    const memberId = getMemberIdFromCookie();
    const includeOnShift = new URL(request.url).searchParams.get("on_shift") !== "0";
    if (!memberId) return json({ error: "未ログイン" }, 401);

    const supabase = createSupabaseServiceClient();
    const memberQuery = await (supabase as any)
      .from("members")
      .select("member_code, email, is_active, membership_status")
      .eq("id", memberId)
      .maybeSingle();
    if (memberQuery.error) return json({ error: "会員の取得に失敗しました" }, 500);
    const member = memberQuery.data as {
      member_code?: string | null;
      email?: string | null;
      is_active?: boolean | null;
      membership_status?: string | null;
    } | null;
    if (!member || !canBookOrLogin({ membershipStatus: member.membership_status, isActive: member.is_active })) {
      return json({ error: "未ログイン" }, 401);
    }
    if (!isMemberLabPreview(member.member_code)) return json({ error: "対象外" }, 404);

    const now = DateTime.now().setZone(TZ);
    const nowIso = now.toISO() ?? new Date().toISOString();
    const rangeStart = now.minus({ months: 6 }).startOf("month");
    const rangeEnd = now.plus({ months: 3 }).startOf("month");

    const loadReservations = async () => {
      let resQuery = await (supabase as any)
        .from("reservations")
        .select("id, start_at, end_at, session_type, trainer_id, store_id, status, reschedule_count")
        .eq("member_id", memberId)
        .gte("start_at", rangeStart.toUTC().toISO())
        .lt("start_at", rangeEnd.toUTC().toISO())
        .order("start_at", { ascending: true });
      if (resQuery.error && /reschedule_count/i.test(String(resQuery.error.message ?? ""))) {
        resQuery = await (supabase as any)
          .from("reservations")
          .select("id, start_at, end_at, session_type, trainer_id, store_id, status")
          .eq("member_id", memberId)
          .gte("start_at", rangeStart.toUTC().toISO())
          .lt("start_at", rangeEnd.toUTC().toISO())
          .order("start_at", { ascending: true });
      }
      return resQuery;
    };

    const [bookingSnap, ticketRow, ledger, resQuery, notesRes, pass] = await Promise.all([
      loadMemberBookingRuleContext(supabase, { memberId, nowIso })
        .then((ctx) => snapshotFromContext(ctx, nowIso))
        .catch((e) => {
          console.error("lab schedule remaining bookable failed", e);
          return null;
        }),
      (supabase as any).from("members").select("bonus_ticket_koma").eq("id", memberId).maybeSingle(),
      (supabase as any)
        .from("member_ticket_ledger")
        .select("note, created_at")
        .eq("member_id", memberId)
        .order("created_at", { ascending: false })
        .limit(8),
      loadReservations(),
      (supabase as any)
        .from("client_notes")
        .select("date, content, note_kind")
        .eq("member_id", memberId)
        .gte("date", rangeStart.toISODate())
        .lt("date", rangeEnd.toISODate()),
      includeOnShift
        ? fetchTrainerVisibilityPassForMemberId(supabase, memberId, String(member.email ?? ""))
        : Promise.resolve({ active: false }),
    ]);

    let ticketKoma = bookingSnap ? bookingSnap.ticketKoma : 0;
    const remainingBookable = bookingSnap ? remainingBookableKoma(bookingSnap) : null;
    if (!ticketRow.error) {
      ticketKoma = Math.max(0, Number(ticketRow.data?.bonus_ticket_koma ?? 0) || 0);
    }
    let ticketExpiryText: string | null = null;
    if (!ledger.error) {
      const note = ((ledger.data ?? []) as { note?: string | null }[])
        .map((row) => String(row.note ?? ""))
        .find((text) => text.includes("まで"));
      ticketExpiryText = formatTicketExpiryNote(note ?? "");
    }

    if (resQuery.error) return json({ error: "予約の取得に失敗しました" }, 500);

    const rows = (resQuery.data ?? []) as Array<{
      id: string;
      start_at: string;
      end_at: string;
      session_type?: string | null;
      trainer_id?: string | null;
      store_id?: string | null;
      status?: string | null;
      reschedule_count?: number | null;
    }>;
    const storeIds = Array.from(new Set(rows.map((row) => row.store_id).filter(Boolean)));
    const trainerIds = Array.from(new Set(rows.map((row) => row.trainer_id).filter(Boolean)));
    const [storesRes, trainersRes] = await Promise.all([
      storeIds.length
        ? (supabase as any).from("stores").select("id, name").in("id", storeIds)
        : Promise.resolve({ data: [], error: null }),
      trainerIds.length
        ? (supabase as any).from("trainers").select("id, display_name").in("id", trainerIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (storesRes.error || trainersRes.error) return json({ error: "予約の店舗を取得できませんでした" }, 500);

    let notes = (notesRes.data ?? []) as Array<{ date?: string | null; content?: string | null; note_kind?: string | null }>;
    if (notesRes.error && /note_kind/i.test(String(notesRes.error.message ?? ""))) {
      const retry = await (supabase as any)
        .from("client_notes")
        .select("date, content")
        .eq("member_id", memberId)
        .gte("date", rangeStart.toISODate())
        .lt("date", rangeEnd.toISODate());
      if (retry.error && !/Could not find the table|does not exist/i.test(String(retry.error.message ?? ""))) {
        return json({ error: "来店記録の取得に失敗しました" }, 500);
      }
      notes = retry.data ?? [];
    } else if (notesRes.error && !/Could not find the table|does not exist/i.test(String(notesRes.error.message ?? ""))) {
      return json({ error: "来店記録の取得に失敗しました" }, 500);
    } else if (notesRes.error) {
      notes = [];
    }
    notes = notes.filter((note) => !isConsumedCancelNote(note));

    const storeById = new Map<string, string>(
      (storesRes.data ?? []).map((row: { id: string; name?: string | null }) => [row.id, String(row.name ?? "")])
    );
    const trainerById = new Map<string, string>(
      (trainersRes.data ?? []).map((row: { id: string; display_name?: string | null }) => [row.id, String(row.display_name ?? "")])
    );

    const visitDates = listAttendedVisitDates({
      reservations: rows,
      notes,
      fromYmd: rangeStart.toISODate() ?? "",
      toYmd: rangeEnd.minus({ days: 1 }).toISODate() ?? "",
      nowIso,
    });

    let onShiftNames = rows.map(() => "");
    if (includeOnShift && pass.active && rows.length > 0) {
      try {
        onShiftNames = await fetchOnShiftTrainerNamesBySlots(
          supabase,
          rows.map((row) => ({
            store_id: String(row.store_id ?? ""),
            start_at: String(row.start_at ?? ""),
            end_at: String(row.end_at ?? row.start_at ?? ""),
          }))
        );
      } catch (e) {
        console.error("lab schedule on-shift trainers failed", e);
      }
    }

    return json({
      email: member.email ?? null,
      ticketKoma,
      ticketExpiryText,
      remainingBookable,
      visitDates,
      reservations: rows.map((row, index) => ({
        id: row.id,
        start_at: row.start_at,
        end_at: row.end_at,
        session_type: row.session_type ?? "store",
        store_id: row.store_id ?? "",
        store_name: storeById.get(String(row.store_id ?? "")) ?? "",
        trainer_name: row.trainer_id ? trainerById.get(row.trainer_id) ?? "" : "",
        on_shift_trainer_names: onShiftNames[index] || "",
        status: row.status ?? "confirmed",
        reschedule_count: row.reschedule_count ?? 0,
      })),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: "予約の取得に失敗しました", detail: message }, 500);
  }
}
