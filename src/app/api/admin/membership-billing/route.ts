import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { jsonResponse } from "@/app/api/booking-v2/_cors";
import {
  adjustMembershipBilling,
  cancelFutureMembershipBilling,
  scheduleHataNoriyukiAfterHiatus,
  searchBillingNames,
} from "@/lib/membershipBillingAdjustRun";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  member_code: z.string().trim().min(1).optional(),
  name_query: z.string().trim().min(2).max(40).optional(),
  refund_latest: z.boolean().optional(),
  next_charge_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  dry_run: z.boolean().optional(),
  cancel_future: z.boolean().optional(),
});

function tokenMatches(got: string, expected: string | undefined): boolean {
  const want = expected?.trim() ?? "";
  if (!got || !want) return false;
  const a = createHash("sha256").update(got).digest();
  const b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}

function authorized(req: Request): boolean {
  const raw = req.headers.get("authorization") ?? "";
  const token = /^bearer\s+/i.test(raw) ? raw.replace(/^bearer\s+/i, "").trim() : "";
  return (
    tokenMatches(token, process.env.MEMBERSHIP_BILLING_SECRET) ||
    tokenMatches(token, process.env.SUPABASE_SERVICE_ROLE_KEY) ||
    tokenMatches(token, process.env.CRON_SECRET)
  );
}

export async function POST(request: Request) {
  try {
    if (!authorized(request)) return jsonResponse({ error: "認証に失敗しました" }, 401);
    const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
    if (!parsed.success) return jsonResponse({ error: "会員番号と請求日を確認してください" }, 400);
    if (parsed.data.name_query && parsed.data.next_charge_on) {
      const scheduled = await scheduleHataNoriyukiAfterHiatus({
        nextChargeOn: parsed.data.next_charge_on,
        dryRun: parsed.data.dry_run === true,
      });
      return jsonResponse(scheduled);
    }
    if (parsed.data.name_query) {
      const found = await searchBillingNames(parsed.data.name_query);
      return jsonResponse({ ok: true, query: parsed.data.name_query, ...found });
    }
    const refundLatest = parsed.data.refund_latest === true;
    const nextChargeOn = parsed.data.next_charge_on?.trim() || null;
    const dryRun = parsed.data.dry_run === true;
    const cancelFuture = parsed.data.cancel_future === true;
    if (!parsed.data.member_code) return jsonResponse({ error: "会員番号を指定してください" }, 400);
    if (cancelFuture) {
      const supabase = createSupabaseServiceClient();
      const { data, error } = await supabase
        .from("members")
        .select("id, member_code, name, email")
        .eq("member_code", parsed.data.member_code)
        .maybeSingle();
      if (error) return jsonResponse({ error: "会員を読み取れませんでした" }, 500);
      if (!data?.name) return jsonResponse({ error: "会員が見つかりません" }, 404);
      const emails = new Set<string>();
      if (data.email) emails.add(String(data.email));
      const ledger = await (supabase as unknown as { from: (table: string) => any })
        .from("membership_payment_records")
        .select("email")
        .eq("member_id", data.id);
      if (!ledger.error) {
        for (const row of (ledger.data ?? []) as Array<{ email?: string | null }>) {
          if (row.email) emails.add(String(row.email));
        }
      }
      const canceled = await cancelFutureMembershipBilling({
        memberName: data.name,
        memberCode: String(data.member_code ?? ""),
        emails: [...emails],
        dryRun,
      });
      return jsonResponse(canceled);
    }
    if (!dryRun && !refundLatest && !nextChargeOn) {
      return jsonResponse({ error: "返金か、次回の請求日を指定してください" }, 400);
    }

    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase
      .from("members")
      .select("member_code, name, email, membership_status, hiatus_start_at, hiatus_end_at")
      .eq("member_code", parsed.data.member_code ?? "")
      .maybeSingle();
    if (error) return jsonResponse({ error: "会員を読み取れませんでした" }, 500);
    if (!data?.name) return jsonResponse({ error: "会員が見つかりません" }, 404);

    const result = await adjustMembershipBilling({
      memberName: data.name,
      memberCode: data.member_code,
      email: data.email ?? null,
      refundLatest,
      nextChargeOn,
      dryRun,
    });
    return jsonResponse({
      ...result,
      membershipStatus: data.membership_status ?? null,
      hiatusStartAt: data.hiatus_start_at ?? null,
      hiatusEndAt: data.hiatus_end_at ?? null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "決済を変更できませんでした";
    if (/STRIPE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|MEMBERSHIP_BILLING_SECRET/.test(message)) {
      return jsonResponse({ error: "決済の接続が未設定です" }, 500);
    }
    const status = /見つかりません/.test(message) ? 404 : /返金|複数|今日より後/.test(message) ? 409 : 400;
    return jsonResponse({ error: message }, status);
  }
}
