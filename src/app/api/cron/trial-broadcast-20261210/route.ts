import { DateTime } from "luxon";
import { jsonResponse } from "@/app/api/booking-v2/_cors";
import { getTrialLineChannelConfigs } from "@/lib/lineTrialChannel";
import { sendTrialStoreBroadcast, trialBroadcastSlot } from "@/lib/trialBroadcastNarrowcast";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

const TZ = "Asia/Tokyo";

function mustCronAuth(req: Request): boolean {
  const reportSecret = process.env.REPORT_CRON_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const got = req.headers.get("x-cron-secret") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  if (reportSecret && got === reportSecret) return true;
  if (cronSecret && auth === `Bearer ${cronSecret}`) return true;
  return false;
}

export async function GET(req: Request) {
  try {
    if (!mustCronAuth(req)) return jsonResponse({ error: "unauthorized" }, 401);
    const now = DateTime.now().setZone(TZ);
    const slot = trialBroadcastSlot(now);
    if (slot !== "send") return jsonResponse({ ok: true, skipped: slot, at: now.toISO() }, 200);

    const supabase = createSupabaseServiceClient();
    const results = [];
    for (const channel of getTrialLineChannelConfigs()) {
      results.push(
        await sendTrialStoreBroadcast(channel, {
          async take(id) {
            const { error } = await supabase.from("line_sessions").insert({
              user_id: id,
              status: "idle",
              temp_member_id: null,
              temp_member_code: "BROADCAST:20261210",
            });
            if (!error) return "claimed";
            const message = String(error.message ?? "");
            if (error.code === "23505" || /duplicate|unique/i.test(message)) return "already";
            return "unavailable";
          },
          async release(id) {
            await supabase.from("line_sessions").delete().eq("user_id", id);
          },
        })
      );
    }
    const ok = results.every((result) => result.ok === true);
    return jsonResponse({ ok, at: now.toISO(), results }, ok ? 200 : 502);
  } catch (e) {
    return jsonResponse({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
}
