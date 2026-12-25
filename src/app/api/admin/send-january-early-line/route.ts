import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { sendJanuaryEarlyLine } from "@/lib/booking/januaryEarlyLine";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function mustAuth(req: Request): boolean {
  const serviceKey = req.headers.get("x-service-role-key") ?? "";
  const expected = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  return Boolean(expected && serviceKey === expected);
}

export async function POST(req: Request) {
  try {
    if (!mustAuth(req)) return json({ error: "unauthorized" }, 401);
    const body = (await req.json().catch(() => ({}))) as { dry_run?: boolean };
    const dryRun = body.dry_run !== false;
    const supabase = createSupabaseServiceClient();
    const summary = await sendJanuaryEarlyLine(supabase, { dryRun });
    return json(summary, summary.ok ? 200 : 500);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "送信に失敗しました" }, 500);
  }
}
