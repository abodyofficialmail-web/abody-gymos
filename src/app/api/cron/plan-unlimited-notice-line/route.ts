import { jsonResponse } from "@/app/api/booking-v2/_cors";
import {
  PLAN_UNLIMITED_NOTICE_START_ISO,
  planUnlimitedNoticeWindow,
  sendPlanUnlimitedNoticeLine,
} from "@/lib/booking/planUnlimitedNoticeLine";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

function mustCronAuth(req: Request): boolean {
  const reportSecret = process.env.REPORT_CRON_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const got = req.headers.get("x-cron-secret") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  if (reportSecret && got === reportSecret) return true;
  if (cronSecret && auth === `Bearer ${cronSecret}`) return true;
  return false;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function GET(req: Request) {
  try {
    if (!mustCronAuth(req)) return jsonResponse({ error: "unauthorized" }, 401);
    const dry = new URL(req.url).searchParams.get("dry") === "1";
    if (!dry) {
      const earlyMs = Date.parse(PLAN_UNLIMITED_NOTICE_START_ISO) - Date.now();
      if (earlyMs > 0 && earlyMs <= 90_000) await sleep(earlyMs);
      const window = planUnlimitedNoticeWindow(new Date());
      if (window !== "open") return jsonResponse({ ok: true, skipped: true, window });
    }
    const supabase = createSupabaseServiceClient();
    const line = await sendPlanUnlimitedNoticeLine(supabase, { dryRun: dry });
    return jsonResponse(line);
  } catch (e) {
    return jsonResponse({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
}
