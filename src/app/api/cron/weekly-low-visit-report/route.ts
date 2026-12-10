import { DateTime } from "luxon";
import { jsonResponse } from "@/app/api/booking-v2/_cors";
import { pushKarteReportToTrainerGroup } from "@/lib/dailyKarteGroupSend";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import {
  formatWeeklyLowVisitReport,
  loadWeeklyLowVisitReport,
  weeklyVisitDispatchKey,
  weeklyVisitRoundForDay,
} from "@/lib/weeklyLowVisitReport";

export const maxDuration = 60;

const TZ = "Asia/Tokyo";
const TABLE = "weekly_low_visit_report_dispatches";

/**
 * 毎月8日・15日・22日 9:00 JST（vercel.json は 0:00 UTC）。
 * 1周目は開始済みセッション2回以下、2周目は5回以下、3周目は7回以下を、
 * 福岡公式アカウントからトレーナーグループへ出す。会員本人には送らない。
 * max があるときは、その回数以下をその日の時点で出す。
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

async function claim(supabase: ReturnType<typeof createSupabaseServiceClient>, key: string) {
  const { error } = await (supabase as any).from(TABLE).insert({ dispatch_key: key });
  if (!error) return "claimed" as const;
  const message = String(error.message ?? "");
  if (error.code === "23505" || /duplicate|unique/i.test(message)) return "already" as const;
  if (/does not exist|schema cache|Could not find/i.test(message)) return "unavailable" as const;
  throw new Error(`weekly_low_visit_claim_failed:${message}`);
}

export async function GET(req: Request) {
  try {
    if (!mustCronAuth(req)) return jsonResponse({ error: "unauthorized" }, 401);
    const url = new URL(req.url);
    const dryRun = url.searchParams.get("dry_run") === "1";
    const force = url.searchParams.get("force") === "1";
    const on = url.searchParams.get("on");
    const maxRaw = url.searchParams.get("max");
    const maxSessions = maxRaw != null && /^\d+$/u.test(maxRaw) ? Number(maxRaw) : undefined;
    if (maxSessions != null && maxSessions > 31) return jsonResponse({ error: "invalid_max" }, 400);
    const now = on ? DateTime.fromISO(on, { zone: TZ }) : DateTime.now().setZone(TZ);
    if (!now.isValid) return jsonResponse({ error: "invalid_on" }, 400);
    if (!on && !weeklyVisitRoundForDay(now.day) && maxSessions == null) {
      return jsonResponse({ ok: true, skipped: "not_report_day", day: now.day }, 200);
    }

    const supabase = createSupabaseServiceClient();
    const report = await loadWeeklyLowVisitReport(supabase, now, { maxSessions });
    if (!report) return jsonResponse({ ok: true, skipped: "not_report_day", day: now.day }, 200);

    const text = formatWeeklyLowVisitReport(report);
    const members = report.stores.reduce((sum, store) => sum + store.members.length, 0);
    const summary = {
      year_month: report.monthKey,
      round: report.round.round,
      max_sessions: report.round.maxSessions,
      members,
      stores: report.stores.map((store) => ({ name: store.name, members: store.members.length })),
    };
    if (dryRun) return jsonResponse({ ok: true, dry_run: true, ...summary, preview: text }, 200);

    const key = report.round.round
      ? weeklyVisitDispatchKey(report.monthKey, report.round.round)
      : `${report.monthKey}-d${now.day}-m${report.round.maxSessions}`;
    if (force) await (supabase as any).from(TABLE).delete().eq("dispatch_key", key);
    const claimed = await claim(supabase, key);
    if (claimed === "already") return jsonResponse({ ok: true, skipped: "already_sent", ...summary }, 200);

    const pushed = await pushKarteReportToTrainerGroup(text);
    if (!pushed.ok) {
      if (claimed === "claimed") await (supabase as any).from(TABLE).delete().eq("dispatch_key", key);
      return jsonResponse({ error: "push_failed", status: pushed.status, ...summary }, 502);
    }
    return jsonResponse({ ok: true, sent: "トレーナーグループ", ...summary }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[weekly-low-visit-report]", message);
    return jsonResponse({ error: message }, 500);
  }
}
