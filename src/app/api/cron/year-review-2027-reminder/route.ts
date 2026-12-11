import { jsonResponse } from "@/app/api/booking-v2/_cors";
import {
  sendAllYearReviewReminderPreviews,
  sendYearReviewReminderPreview,
  sendYearReviewReminders,
} from "@/lib/yearReview2027ReminderSend";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

function mustCronAuth(req: Request): boolean {
  const reportSecret = process.env.REPORT_CRON_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const gateSecret = process.env.TRAINER_GATE_SECRET?.trim();
  const got = req.headers.get("x-cron-secret") ?? "";
  const testKey = req.headers.get("x-goal-hearing-test-key") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (reportSecret && (got === reportSecret || testKey === reportSecret)) return true;
  if (cronSecret && (auth === `Bearer ${cronSecret}` || bearer === cronSecret)) return true;
  if (gateSecret && (testKey === gateSecret || bearer === gateSecret)) return true;
  return false;
}

export async function GET(req: Request) {
  try {
    if (!mustCronAuth(req)) return jsonResponse({ error: "unauthorized" }, 401);
    const url = new URL(req.url);
    const memberCode = url.searchParams.get("member_code")?.trim().toUpperCase() ?? "";
    const slot = url.searchParams.get("slot")?.trim() ?? "";
    const all = url.searchParams.get("all") === "1";
    const modeParam = url.searchParams.get("mode")?.trim() ?? "survey";
    const supabase = createSupabaseServiceClient();
    if (memberCode || slot || all) {
      if (memberCode !== "EBI020") return jsonResponse({ error: "preview_only_ebi020" }, 400);
      if (all) {
        const preview = await sendAllYearReviewReminderPreviews(supabase);
        return jsonResponse(preview, preview.ok ? 200 : 500);
      }
      if (!slot || (modeParam !== "survey" && modeParam !== "greeting")) {
        return jsonResponse({ error: "preview_only_ebi020" }, 400);
      }
      const preview = await sendYearReviewReminderPreview(supabase, slot, modeParam);
      return jsonResponse(preview, preview.ok ? 200 : 500);
    }
    const line = await sendYearReviewReminders(supabase);
    return jsonResponse(line, line.ok ? 200 : 500);
  } catch (e) {
    return jsonResponse({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
}
