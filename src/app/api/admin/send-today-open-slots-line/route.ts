import { z } from "zod";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { pushInviteShiftLine } from "@/lib/inviteShiftBooking";
import {
  buildMemberOpenSlotInvite,
  hhmmJst,
  resolveOpenSlotShift,
} from "@/lib/todayOpenSlotInvite";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function mustAuth(req: Request): boolean {
  const gateSecret = process.env.TRAINER_GATE_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const testKey =
    req.headers.get("x-goal-hearing-test-key") ?? req.headers.get("x-reservation-reminder-test-key") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (gateSecret && (testKey === gateSecret || bearer === gateSecret)) return true;
  if (cronSecret && (testKey === cronSecret || bearer === cronSecret)) return true;
  return false;
}

const bodySchema = z.object({
  dry_run: z.boolean().optional().default(false),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
  groups: z
    .array(
      z.object({
        store_name: z.string().min(1),
        member_codes: z.array(z.string().min(1)).min(1),
      })
    )
    .min(1),
});

/**
 * その日の空き枠を複数カードのカルーセルで案内する（既存運用 API）。
 * 空き枠・シフト解決とメッセージ組み立ては todayOpenSlotInvite に共通化済み。
 * Muse からは /api/muse/open-slot-invites を使う（低来店抽出・dry_run・文面指定付き）。
 */
export async function POST(req: Request) {
  try {
    if (!mustAuth(req)) return json({ error: "unauthorized" }, 401);
    const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "invalid_body", detail: parsed.error.flatten() }, 400);

    const supabase = createSupabaseServiceClient();
    const { date, dry_run: dryRun } = parsed.data;
    const results: Array<Record<string, unknown>> = [];

    for (const group of parsed.data.groups) {
      const storeName = group.store_name.trim();
      const { data: store, error: storeErr } = await supabase
        .from("stores")
        .select("id, name")
        .eq("name", storeName)
        .maybeSingle();
      if (storeErr || !store) {
        results.push({ store_name: storeName, ok: false, error: storeErr?.message ?? "store_not_found" });
        continue;
      }

      const resolved = await resolveOpenSlotShift({ supabase, store, date });
      if (!resolved.ok) {
        results.push({
          store_name: storeName,
          ok: false,
          error: resolved.error,
          slots: resolved.openStarts,
        });
        continue;
      }
      const ctx = resolved.ctx;

      for (const rawCode of group.member_codes) {
        const code = rawCode.trim().toUpperCase();
        const { data: member, error: memberErr } = await supabase
          .from("members")
          .select("id, member_code, name, display_name, line_user_id, line_channel_key, is_active")
          .eq("member_code", code)
          .maybeSingle();
        if (memberErr || !member) {
          results.push({ store_name: storeName, member_code: code, ok: false, error: memberErr?.message ?? "member_not_found" });
          continue;
        }
        const name = String(member.display_name ?? member.name ?? "");
        const built = await buildMemberOpenSlotInvite({
          supabase,
          ctx,
          memberId: member.id,
          introForSlots: (slots) => {
            const timeLines = slots.map((slot) => slot.time_label).join("\n");
            return `お世話になっております。\nAbodyです。\n\n本日${ctx.dateLabel}、${storeName}店に空きがあります。\n\n${timeLines}\n\nカードは${storeName}店の枠です。横にスライドして、「この枠で予約する」からお取りください。\n先着順です。`;
          },
          altTextForSlots: (slots) =>
            `本日 ${storeName}店の空き ${slots.map((slot) => hhmmJst(slot.start_at)).join(" / ")}`,
        });
        if (!built.ok) {
          results.push({
            store_name: storeName,
            member_code: code,
            name,
            ok: false,
            error: built.error,
            trainer: ctx.trainerName,
            slots: built.slots.map((slot) => slot.time_label),
          });
          continue;
        }
        const slots = built.slots;
        if (!member.line_user_id) {
          results.push({ store_name: storeName, member_code: code, name, ok: false, error: "no_line_user_id", slots: slots.map((slot) => slot.time_label) });
          continue;
        }
        if (dryRun) {
          results.push({
            store_name: storeName,
            member_code: code,
            name,
            ok: true,
            dry_run: true,
            trainer: ctx.trainerName,
            slots: slots.map((slot) => slot.time_label),
          });
          continue;
        }
        const sent = await pushInviteShiftLine({
          lineUserId: member.line_user_id,
          memberCode: member.member_code,
          lineChannelKey: member.line_channel_key,
          storeName,
          messages: built.messages,
        });
        results.push({
          store_name: storeName,
          member_code: code,
          name,
          ok: sent.ok,
          status: sent.status,
          error: sent.ok ? undefined : sent.error ?? sent.body?.slice(0, 180),
          trainer: ctx.trainerName,
          slots: slots.map((slot) => slot.time_label),
        });
      }
    }

    return json({ ok: results.every((row) => row.ok), date, results }, 200);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
}
