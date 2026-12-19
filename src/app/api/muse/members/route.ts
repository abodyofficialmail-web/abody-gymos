import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { requireMuseAuth } from "@/lib/museApiAuth";
import { escapeIlikeTerm, museJson, parseMusePagination } from "@/lib/museApi";
import { normalizeLineChannelKey } from "@/lib/lineChannel";

export const dynamic = "force-dynamic";

/**
 * GET /api/muse/members
 *   ?q=名前・会員番号の部分一致
 *   &store=店舗名 or store_id
 *   &channel=default|ueno|sakuragicho|shinjuku|fukuoka
 *   &active=true|false
 *   &membership_status=active|hiatus|withdrawn
 *   &limit=50（最大100）&offset=0
 *
 * line_user_id / email / phone は返さない（has_line のみ）。
 */
export async function GET(req: Request) {
  const auth = requireMuseAuth(req, "read");
  if (!auth.ok) return museJson({ ok: false, error: auth.error }, auth.status);

  const params = new URL(req.url).searchParams;
  const { limit, offset } = parseMusePagination(params, 50, 100);

  const channelParam = params.get("channel")?.trim() || null;
  const channel = channelParam ? normalizeLineChannelKey(channelParam) : null;
  if (channelParam && !channel) {
    return museJson({ ok: false, error: "channel が不正です" }, 400);
  }
  const membershipStatus = params.get("membership_status")?.trim() || null;
  if (
    membershipStatus &&
    !["active", "hiatus", "withdrawn"].includes(membershipStatus)
  ) {
    return museJson({ ok: false, error: "membership_status が不正です" }, 400);
  }
  const activeParam = params.get("active")?.trim() || null;
  if (activeParam && activeParam !== "true" && activeParam !== "false") {
    return museJson({ ok: false, error: "active は true か false です" }, 400);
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
      .from("members")
      .select(
        "id, member_code, name, display_name, store_id, line_channel_key, line_user_id, is_active, membership_status, membership_plan, joined_at, created_at",
        { count: "exact" }
      )
      .order("member_code", { ascending: true })
      .range(offset, offset + limit - 1);

    const q = escapeIlikeTerm(params.get("q")?.trim() ?? "");
    if (q) {
      query = query.or(
        `member_code.ilike.%${q}%,name.ilike.%${q}%,display_name.ilike.%${q}%`
      );
    }
    if (storeId) query = query.eq("store_id", storeId);
    if (channel) query = query.eq("line_channel_key", channel);
    if (activeParam) query = query.eq("is_active", activeParam === "true");
    if (membershipStatus) {
      query = query.eq(
        "membership_status",
        membershipStatus as "active" | "hiatus" | "withdrawn"
      );
    }

    const { data: rows, error, count } = await query;
    if (error) throw error;

    return museJson({
      ok: true,
      count: count ?? (rows ?? []).length,
      limit,
      offset,
      members: (rows ?? []).map((m) => ({
        id: m.id,
        member_code: m.member_code,
        name: m.name ?? m.display_name ?? null,
        store_id: m.store_id ?? null,
        store_name: m.store_id ? storeNameById.get(m.store_id) ?? null : null,
        line_channel_key: normalizeLineChannelKey(m.line_channel_key),
        has_line: Boolean(m.line_user_id),
        is_active: m.is_active,
        membership_status: m.membership_status ?? null,
        membership_plan: m.membership_plan ?? null,
        joined_at: m.joined_at ?? null,
        created_at: m.created_at,
      })),
    });
  } catch (e) {
    console.error("[muse-api] members error", e);
    return museJson({ ok: false, error: "internal_error" }, 500);
  }
}
