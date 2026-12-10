import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { sendYearReviewInvites } from "@/lib/yearReview2027InviteSend";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function mustAuth(req: Request): boolean {
  const gateSecret = process.env.TRAINER_GATE_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const testKey = req.headers.get("x-goal-hearing-test-key") ?? req.headers.get("x-reservation-reminder-test-key") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (gateSecret && (testKey === gateSecret || bearer === gateSecret)) return true;
  if (cronSecret && (testKey === cronSecret || bearer === cronSecret)) return true;
  return false;
}

export async function POST(req: Request) {
  try {
    if (!mustAuth(req)) return json({ error: "unauthorized" }, 401);
    const body = (await req.json().catch(() => ({}))) as { confirm?: boolean; member_code?: string };
    const supabase = createSupabaseServiceClient();
    const summary = await sendYearReviewInvites(supabase, {
      confirm: Boolean(body.confirm),
      memberCode: body.member_code,
    });
    return json(summary, summary.ok ? 200 : 500);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "送信に失敗しました" }, 500);
  }
}
