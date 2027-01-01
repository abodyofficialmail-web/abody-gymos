import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { requireMuseAuth } from "@/lib/museApiAuth";
import { museJson } from "@/lib/museApi";
import {
  DEFAULT_TRIAL_BOOKING_MENU_TEMPLATE,
  TRIAL_BOOKING_MENU_COPY_KEY,
  loadLineCopyTemplate,
  validateLineCopyBody,
} from "@/lib/museLineCopy";

export const dynamic = "force-dynamic";

const KNOWN_KEYS: Record<string, string> = {
  [TRIAL_BOOKING_MENU_COPY_KEY]: DEFAULT_TRIAL_BOOKING_MENU_TEMPLATE,
};

/**
 * GET /api/muse/line-copy?key=trial_booking_menu_text（readキー）
 * 現在使われている文面テンプレートとデフォルトを返す。DB未設定でもエラーにしない。
 */
export async function GET(req: Request) {
  const auth = requireMuseAuth(req, "read");
  if (!auth.ok) return museJson({ ok: false, error: auth.error }, auth.status);
  const key = new URL(req.url).searchParams.get("key")?.trim() || TRIAL_BOOKING_MENU_COPY_KEY;
  const fallback = KNOWN_KEYS[key];
  if (!fallback) return museJson({ ok: false, error: `未知のkeyです: ${key}` }, 400);
  let saved: { body: string; updatedAt: string | null } | null = null;
  try {
    saved = await loadLineCopyTemplate(createSupabaseServiceClient() as never, key);
  } catch {
    saved = null;
  }
  return museJson({
    ok: true,
    key,
    body: saved?.body ?? fallback,
    is_default: !saved,
    updated_at: saved?.updatedAt ?? null,
    default_body: fallback,
    placeholders: ["{name}", "{store}", "{host}", "{campaign}"],
  });
}

/**
 * PUT /api/muse/line-copy（writeキー） { key, body }
 * 文面テンプレートを保存する。以後のLINE自動返信に反映される。
 */
export async function PUT(req: Request) {
  const auth = requireMuseAuth(req, "write");
  if (!auth.ok) return museJson({ ok: false, error: auth.error }, auth.status);
  let payload: { key?: unknown; body?: unknown };
  try {
    payload = (await req.json()) as typeof payload;
  } catch {
    return museJson({ ok: false, error: "JSONボディが必要です。" }, 400);
  }
  const key = typeof payload.key === "string" && payload.key.trim() ? payload.key.trim() : TRIAL_BOOKING_MENU_COPY_KEY;
  if (!KNOWN_KEYS[key]) return museJson({ ok: false, error: `未知のkeyです: ${key}` }, 400);
  const validated = validateLineCopyBody(payload.body);
  if (!validated.ok) return museJson({ ok: false, error: validated.error }, 400);
  try {
    const supabase = createSupabaseServiceClient();
    const { error } = await supabase
      .from("muse_line_copy_settings" as never)
      .upsert({ key, body: validated.body, updated_at: new Date().toISOString() } as never, { onConflict: "key" });
    if (error) throw error;
  } catch (e) {
    return museJson(
      { ok: false, error: `保存できませんでした（テーブル未作成の可能性）: ${e instanceof Error ? e.message : "unknown"}` },
      500,
    );
  }
  return museJson({ ok: true, key, body: validated.body });
}
