import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { requireMuseAuth } from "@/lib/museApiAuth";
import { museJson, parseMuseDateRange, parseMusePagination } from "@/lib/museApi";
import { trialLineUserId } from "@/lib/trialBookingInbox";

export const dynamic = "force-dynamic";

/**
 * GET /api/muse/reservations
 *   ?from=YYYY-MM-DD&to=YYYY-MM-DD（JST、最大62日、省略時は今日）
 *   &store=店舗名 or store_id
 *   &status=confirmed|cancelled|...
 *   &type=member|trial（trial = member_id が無いゲスト/体験予約）
 *   &limit=100（最大500）&offset=0
 *
 * 返すのは運用に必要な項目のみ。line_user_id / email / phone は返さない
 * （LINE 連携の有無は has_line で示す）。
 */
export async function GET(req: Request) {
  const auth = requireMuseAuth(req, "read");
  if (!auth.ok) return museJson({ ok: false, error: auth.error }, auth.status);

  const params = new URL(req.url).searchParams;
  const parsedRange = parseMuseDateRange(params, 62);
  if (!parsedRange.ok) return museJson({ ok: false, error: parsedRange.error }, 400);
  const { range } = parsedRange;
  const { limit, offset } = parseMusePagination(params, 100, 500);

  const status = params.get("status")?.trim() || null;
  if (status && !/^[a-z_]+$/.test(status)) {
    return museJson({ ok: false, error: "status が不正です" }, 400);
  }
  const type = params.get("type")?.trim() || null;
  if (type && type !== "member" && type !== "trial") {
    return museJson({ ok: false, error: "type は member か trial です" }, 400);
  }

  try {
    const supabase = createSupabaseServiceClient();

    const { data: stores, error: storesErr } = await supabase
      .from("stores")
      .select("id, name");
    if (storesErr) throw storesErr;
    const storeNameById = new Map((stores ?? []).map((s) => [s.id, s.name]));

    let storeId: string | null = null;
    const storeParam = params.get("store")?.trim() || null;
    if (storeParam) {
      const hit = (stores ?? []).find((s) => s.id === storeParam || s.name === storeParam);
      if (!hit) return museJson({ ok: false, error: "store_not_found" }, 404);
      storeId = hit.id;
    }

    let query = supabase
      .from("reservations")
      .select(
        "id, store_id, member_id, trainer_id, start_at, end_at, session_type, status, guest_name, notes, created_at",
        { count: "exact" }
      )
      .gte("start_at", range.fromIso)
      .lt("start_at", range.toExclusiveIso)
      .order("start_at", { ascending: true })
      .range(offset, offset + limit - 1);
    if (storeId) query = query.eq("store_id", storeId);
    if (status) query = query.eq("status", status);
    if (type === "trial") query = query.is("member_id", null);
    if (type === "member") query = query.not("member_id", "is", null);

    const { data: rows, error, count } = await query;
    if (error) throw error;
    const reservations = rows ?? [];

    const memberIds = [...new Set(reservations.map((r) => r.member_id).filter(Boolean))] as string[];
    const trainerIds = [...new Set(reservations.map((r) => r.trainer_id).filter(Boolean))] as string[];

    const memberById = new Map<string, { member_code: string; name: string | null; has_line: boolean }>();
    if (memberIds.length > 0) {
      const { data: members, error: mErr } = await supabase
        .from("members")
        .select("id, member_code, name, display_name, line_user_id")
        .in("id", memberIds);
      if (mErr) throw mErr;
      for (const m of members ?? []) {
        memberById.set(m.id, {
          member_code: m.member_code,
          name: m.name ?? m.display_name ?? null,
          has_line: Boolean(m.line_user_id),
        });
      }
    }

    const trainerNameById = new Map<string, string>();
    if (trainerIds.length > 0) {
      const { data: trainers, error: tErr } = await supabase
        .from("trainers")
        .select("id, display_name")
        .in("id", trainerIds);
      if (tErr) throw tErr;
      for (const t of trainers ?? []) trainerNameById.set(t.id, t.display_name);
    }

    return museJson({
      ok: true,
      from: range.from,
      to: range.to,
      count: count ?? reservations.length,
      limit,
      offset,
      reservations: reservations.map((r) => {
        const member = r.member_id ? memberById.get(r.member_id) : undefined;
        return {
          id: r.id,
          store_id: r.store_id,
          store_name: storeNameById.get(r.store_id) ?? null,
          start_at: r.start_at,
          end_at: r.end_at,
          status: r.status,
          session_type: r.session_type,
          type: r.member_id ? "member" : "trial",
          member_id: r.member_id,
          member_code: member?.member_code ?? null,
          member_name: member?.name ?? null,
          guest_name: r.guest_name ?? null,
          has_line: member?.has_line ?? Boolean(trialLineUserId(r.notes)),
          trainer_id: r.trainer_id,
          trainer_name: r.trainer_id ? trainerNameById.get(r.trainer_id) ?? null : null,
          created_at: r.created_at,
        };
      }),
    });
  } catch (e) {
    console.error("[muse-api] reservations error", e);
    return museJson({ ok: false, error: "internal_error" }, 500);
  }
}
