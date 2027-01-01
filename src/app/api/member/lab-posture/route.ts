import { getMemberIdFromCookie } from "../_cookies";
import { generateMemberLabPosture, loadLatestPostureContext } from "@/lib/memberLabPostureRun";
import { isMemberLabPreview } from "@/lib/memberLabPreview";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function requireLabMember() {
  const memberId = getMemberIdFromCookie();
  if (!memberId) return { ok: false as const, response: json({ error: "未ログイン" }, 401) };
  const supabase = createSupabaseServiceClient();
  const memberQuery = await (supabase as any).from("members").select("id, member_code").eq("id", memberId).maybeSingle();
  if (memberQuery.error) return { ok: false as const, response: json({ error: "会員の取得に失敗しました" }, 500) };
  if (!memberQuery.data || !isMemberLabPreview(memberQuery.data.member_code)) {
    return { ok: false as const, response: json({ error: "対象外" }, 404) };
  }
  return { ok: true as const, memberId, supabase };
}

export async function GET() {
  try {
    const gate = await requireLabMember();
    if (!gate.ok) return gate.response;
    const context = await loadLatestPostureContext(gate.supabase, gate.memberId);
    return json({
      photoSet: context.photoSet,
      analysis: context.analysis,
      stale: context.stale,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: "姿勢評価を読み込めませんでした", detail: message }, 500);
  }
}

export async function POST() {
  try {
    const gate = await requireLabMember();
    if (!gate.ok) return gate.response;
    const generated = await generateMemberLabPosture({ supabase: gate.supabase, memberId: gate.memberId });
    if (!generated.ok) return json({ error: generated.error }, generated.status);
    return json({ photoSet: generated.photoSet, analysis: generated.analysis, stale: false });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: "姿勢評価に失敗しました", detail: message }, 500);
  }
}
