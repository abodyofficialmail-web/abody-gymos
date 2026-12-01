import { DateTime } from "luxon";
import { jsonResponse } from "@/app/api/booking-v2/_cors";
import { pushKarteReportToTrainerGroup } from "@/lib/dailyKarteGroupSend";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { formatTrainerShareLine, loadTrainerShareReport, shareWindow } from "@/lib/trainerShareReport";

export const maxDuration = 60;

const TZ = "Asia/Tokyo";
const THROUGH_DAY = 26;
const TABLE = "trainer_share_report_dispatches";

/**
 * 毎月27日 9:00 JST（vercel.json は 0:00 UTC）。
 * 当月1日〜26日を、前月の同じ期間と比べて、福岡公式アカウントからトレーナーグループへ送る。
 */
function mustCronAuth(req: Request): boolean {
  const reportSecret = process.env.REPORT_CRON_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const got = req.headers.get("x-cron-secret") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  if (reportSecret && got === reportSecret) return true;
  if (cronSecret && auth === `Bearer ${cronSecret}`) return true;
  return false;
}

async function claim(supabase: ReturnType<typeof createSupabaseServiceClient>, yearMonth: string) {
  const { error } = await (supabase as any).from(TABLE).insert({ year_month: yearMonth });
  if (!error) return "claimed" as const;
  const message = String(error.message ?? "");
  if (error.code === "23505" || /duplicate|unique/i.test(message)) return "already" as const;
  if (/does not exist|schema cache|Could not find/i.test(message)) return "unavailable" as const;
  throw new Error(`trainer_share_claim_failed:${message}`);
}

export async function GET(req: Request) {
  try {
    if (!mustCronAuth(req)) return jsonResponse({ error: "unauthorized" }, 401);
    const url = new URL(req.url);
    const dryRun = url.searchParams.get("dry_run") === "1";
    const force = url.searchParams.get("force") === "1";
    const on = url.searchParams.get("on");
    const now = on ? DateTime.fromISO(on, { zone: TZ }) : DateTime.now().setZone(TZ);
    if (!now.isValid) return jsonResponse({ error: "invalid_on" }, 400);
    if (!on && now.day !== 27) return jsonResponse({ ok: true, skipped: "not_the_27th" }, 200);

    const current = shareWindow(now.year, now.month, THROUGH_DAY);
    const prev = now.minus({ months: 1 });
    const previous = shareWindow(prev.year, prev.month, THROUGH_DAY);
    const supabase = createSupabaseServiceClient();
    const report = await loadTrainerShareReport(supabase, current, previous, now);
    const text = formatTrainerShareLine(report);
    const summary = {
      year_month: current.ym,
      from: current.startYmd,
      to: current.lastDay,
      enrolled: report.current.enrolled,
      booking_rate: report.current.bookingRate,
      joins: report.current.joins,
      leaves: report.current.leaves,
    };
    if (dryRun) return jsonResponse({ ok: true, dry_run: true, ...summary, preview: text }, 200);

    if (force) await (supabase as any).from(TABLE).delete().eq("year_month", current.ym);
    const claimed = await claim(supabase, current.ym);
    if (claimed === "already") return jsonResponse({ ok: true, skipped: "already_sent", ...summary }, 200);

    const pushed = await pushKarteReportToTrainerGroup(text);
    if (!pushed.ok) {
      if (claimed === "claimed") await (supabase as any).from(TABLE).delete().eq("year_month", current.ym);
      return jsonResponse({ error: "push_failed", status: pushed.status, ...summary }, 502);
    }
    return jsonResponse({ ok: true, sent: "トレーナーグループ", ...summary }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[trainer-share-report]", message);
    return jsonResponse({ error: message }, 500);
  }
}
