import { DateTime } from "luxon";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import type { MembershipStatus } from "@/lib/memberMembershipStatus";
import { pushTestAccountLineNotice } from "@/lib/paymentLinkNotify";
import { stripeAccountKeys, stripeDelete, stripeGet, stripePost } from "@/lib/stripeTrainerPass";

const TZ = "Asia/Tokyo";

/** 月会費の税込価格。初月クーポン後の更新も、この定価の継続課金になる。 */
export const MEMBERSHIP_PLAN_AMOUNTS = new Set([30800, 15400, 58300, 29150, 16000, 8000]);

const OPEN_SUBSCRIPTION = new Set(["active", "trialing", "past_due", "unpaid", "paused"]);

export type BillingSyncAction = "stop" | "pause" | "resume";

export type BillingSyncOutcome = {
  action: BillingSyncAction;
  updated: number;
  already: number;
  needsNewLink: number;
  missing: boolean;
  periodEndLabel: string | null;
  error: string | null;
};

type StripeSub = {
  id?: string;
  status?: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  pause_collection?: { behavior?: string; resumes_at?: number | null } | null;
  items?: { data?: Array<{ price?: { unit_amount?: number | null } | null }> };
};

export type MembershipSubscription = {
  id: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  paused: boolean;
  amountYen: number | null;
  periodEnd: number | null;
};

export function billingActionForStatus(status: MembershipStatus): BillingSyncAction {
  if (status === "withdrawn") return "stop";
  if (status === "hiatus") return "pause";
  return "resume";
}

export function compactPersonName(value: string): string {
  return value.normalize("NFKC").replace(/[\s　]+/g, "").trim().toLowerCase();
}

/** メールが一致するか、空白を除いた氏名が完全一致するときだけ同一人物にする。 */
export function customerBelongsToMember(input: {
  customerName: string;
  customerEmail: string;
  memberName: string;
  emails: string[];
}): boolean {
  const email = input.customerEmail.trim().toLowerCase();
  const known = new Set(
    input.emails.map((value) => value.trim().toLowerCase()).filter((value) => value.includes("@"))
  );
  if (known.size > 0) return Boolean(email && known.has(email));
  const customer = compactPersonName(input.customerName);
  const member = compactPersonName(input.memberName);
  return Boolean(customer && member && customer === member);
}

export function subscriptionAmountYen(sub: {
  items?: { data?: Array<{ price?: { unit_amount?: number | null } | null }> };
}): number | null {
  const amount = sub.items?.data?.[0]?.price?.unit_amount;
  return typeof amount === "number" ? amount : null;
}

export function pickMembershipSubscriptions<T extends { status?: string; amountYen?: number | null }>(subs: T[]): T[] {
  const open = subs.filter((sub) => OPEN_SUBSCRIPTION.has(String(sub.status ?? "")));
  const priced = open.filter((sub) => MEMBERSHIP_PLAN_AMOUNTS.has(Number(sub.amountYen)));
  if (priced.length > 0) return priced;
  if (open.length === 1) return open;
  if (open.length > 1) return [];
  const closed = subs.filter((sub) => {
    const status = String(sub.status ?? "");
    return status === "canceled" || status === "incomplete_expired";
  });
  const pricedClosed = closed.filter((sub) => MEMBERSHIP_PLAN_AMOUNTS.has(Number(sub.amountYen)));
  if (pricedClosed.length === 1) return pricedClosed;
  if (closed.length === 1) return closed;
  return [];
}

export function tokyoDateLabel(unix: number | null | undefined): string | null {
  if (!unix) return null;
  const day = DateTime.fromSeconds(unix, { zone: "utc" }).setZone(TZ);
  return day.isValid ? day.toFormat("M月d日") : null;
}

export function describeBillingSync(outcome: BillingSyncOutcome): { ok: boolean; summary: string } {
  if (outcome.error) {
    return { ok: false, summary: `請求を変更できませんでした。${outcome.error}` };
  }
  if (outcome.missing && outcome.updated === 0 && outcome.already === 0 && outcome.needsNewLink === 0) {
    if (outcome.action === "resume") {
      return { ok: false, summary: "継続課金が見つからなかったので、請求は再開していません" };
    }
    return { ok: false, summary: "継続課金が見つからなかったので、請求は止めていません" };
  }
  if (outcome.needsNewLink > 0 && outcome.updated === 0 && outcome.already === 0) {
    if (outcome.action === "stop") return { ok: true, summary: "継続課金はすでに解約済みです" };
    return { ok: false, summary: "継続課金は解約済みです。再開するには新しい決済リンクが必要です" };
  }
  if (outcome.action === "stop") {
    if (outcome.updated > 0) return { ok: true, summary: "今後の請求を止めました" };
    return { ok: true, summary: "今後の請求は、すでに止まっています" };
  }
  if (outcome.action === "pause") {
    if (outcome.updated > 0) {
      return { ok: true, summary: "休会のあいだ月会費を止めました。入会中に戻すと再開します" };
    }
    return { ok: true, summary: "休会中の請求停止は、すでに入っています" };
  }
  if (outcome.updated > 0) return { ok: true, summary: "月会費の請求を再開しました" };
  return { ok: true, summary: "月会費の請求はそのまま続きます" };
}

export function membershipBillingReportText(input: {
  ok: boolean;
  memberCode: string;
  memberName: string;
  storeName: string | null;
  status: MembershipStatus;
  summary: string;
}): string {
  const action = input.status === "withdrawn" ? "退会" : input.status === "hiatus" ? "休会" : "入会中";
  const who = `${input.memberName.trim() || "会員"}（${input.memberCode.trim() || "番号なし"}）`;
  const lines = [input.ok ? "【月会費を連動しました】" : "【月会費を連動できませんでした】", ""];
  if (input.storeName?.trim()) lines.push(input.storeName.trim());
  lines.push(who, action, "", input.summary.trim() || "結果が分かりませんでした");
  return lines.join("\n");
}

function toMembershipSubscription(sub: StripeSub): MembershipSubscription | null {
  const id = String(sub.id ?? "").trim();
  if (!id) return null;
  return {
    id,
    status: String(sub.status ?? ""),
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    paused: Boolean(sub.pause_collection),
    amountYen: subscriptionAmountYen(sub),
    periodEnd: typeof sub.current_period_end === "number" ? sub.current_period_end : null,
  };
}

async function memberIdentity(
  supabase: SupabaseClient<Database>,
  memberId: string
): Promise<{ name: string; code: string; storeName: string | null; emails: string[] }> {
  const db = supabase as unknown as SupabaseClient;
  const member = await db
    .from("members")
    .select("name, display_name, email, member_code, store_id")
    .eq("id", memberId)
    .maybeSingle();
  const row = (member.data ?? null) as {
    name?: string | null;
    display_name?: string | null;
    email?: string | null;
    member_code?: string | null;
    store_id?: string | null;
  } | null;
  const name = String(row?.display_name ?? "").trim() || String(row?.name ?? "").trim();
  const emails = new Set<string>();
  const memberEmail = String(row?.email ?? "").trim();
  if (memberEmail.includes("@")) emails.add(memberEmail);
  const ledger = await db.from("membership_payment_records").select("email").eq("member_id", memberId);
  if (!ledger.error) {
    for (const record of (ledger.data ?? []) as Array<{ email?: string | null }>) {
      const email = String(record.email ?? "").trim();
      if (email.includes("@")) emails.add(email);
    }
  }
  let storeName: string | null = null;
  const storeId = String(row?.store_id ?? "").trim();
  if (storeId) {
    const store = await db.from("stores").select("name").eq("id", storeId).maybeSingle();
    storeName = String((store.data as { name?: string | null } | null)?.name ?? "").trim() || null;
  }
  return { name, code: String(row?.member_code ?? "").trim(), storeName, emails: [...emails] };
}

async function reportBilling(
  supabase: SupabaseClient<Database>,
  input: {
    ok: boolean;
    summary: string;
    status: MembershipStatus;
    identity: { name: string; code: string; storeName: string | null };
  }
): Promise<void> {
  try {
    await pushTestAccountLineNotice(
      supabase,
      membershipBillingReportText({
        ok: input.ok,
        summary: input.summary,
        status: input.status,
        memberName: input.identity.name,
        memberCode: input.identity.code,
        storeName: input.identity.storeName,
      })
    );
  } catch (error) {
    console.error("membership billing report", error instanceof Error ? error.message : error);
  }
}

async function searchCustomers(key: string, query: string): Promise<Array<{ id: string; name: string; email: string }>> {
  const params = new URLSearchParams({ query, limit: "10" });
  const body = await stripeGet(`/customers/search?${params.toString()}`, key);
  return ((body?.data ?? []) as Array<{ id?: string; name?: string | null; email?: string | null }>)
    .map((customer) => ({
      id: String(customer.id ?? ""),
      name: String(customer.name ?? ""),
      email: String(customer.email ?? ""),
    }))
    .filter((customer) => customer.id);
}

async function subscriptionsForCustomer(key: string, customerId: string): Promise<MembershipSubscription[]> {
  const params = new URLSearchParams({ customer: customerId, status: "all", limit: "20" });
  const body = await stripeGet(`/subscriptions?${params.toString()}`, key);
  return ((body?.data ?? []) as StripeSub[])
    .map(toMembershipSubscription)
    .filter((sub): sub is MembershipSubscription => Boolean(sub));
}

async function voidOpenInvoices(key: string, subscriptionId: string): Promise<void> {
  const params = new URLSearchParams({ subscription: subscriptionId, status: "open", limit: "10" });
  const body = await stripeGet(`/invoices?${params.toString()}`, key);
  for (const row of (body?.data ?? []) as Array<{ id?: string }>) {
    const id = String(row.id ?? "");
    if (!id) continue;
    try {
      await stripePost(`/invoices/${encodeURIComponent(id)}/void`, {}, key);
    } catch (error) {
      console.error("membership invoice void", error instanceof Error ? error.message : error);
    }
  }
}

async function applyAction(
  key: string,
  sub: MembershipSubscription,
  action: BillingSyncAction
): Promise<"updated" | "already" | "needs_new_link"> {
  if (sub.status === "canceled" || sub.status === "incomplete_expired") {
    return action === "stop" ? "already" : "needs_new_link";
  }
  if (!OPEN_SUBSCRIPTION.has(sub.status)) return "needs_new_link";

  if (action === "stop") {
    await voidOpenInvoices(key, sub.id);
    await stripeDelete(
      `/subscriptions/${encodeURIComponent(sub.id)}`,
      { invoice_now: "false", prorate: "false" },
      key
    );
    return "updated";
  }
  if (action === "pause") {
    if (sub.paused && !sub.cancelAtPeriodEnd) return "already";
    await stripePost(
      `/subscriptions/${encodeURIComponent(sub.id)}`,
      {
        "pause_collection[behavior]": "void",
        cancel_at_period_end: "false",
        proration_behavior: "none",
      },
      key
    );
    await voidOpenInvoices(key, sub.id);
    return "updated";
  }
  if (!sub.paused && !sub.cancelAtPeriodEnd) return "already";
  const update: Record<string, string> = {
    cancel_at_period_end: "false",
    proration_behavior: "none",
  };
  if (sub.paused) update.pause_collection = "";
  await stripePost(`/subscriptions/${encodeURIComponent(sub.id)}`, update, key);
  return "updated";
}

export async function syncMemberMembershipBilling(
  supabase: SupabaseClient<Database>,
  input: { memberId: string; status: MembershipStatus }
): Promise<{ ok: boolean; summary: string }> {
  const action = billingActionForStatus(input.status);
  const blank = { name: "", code: "", storeName: null as string | null, emails: [] as string[] };
  const empty: BillingSyncOutcome = {
    action,
    updated: 0,
    already: 0,
    needsNewLink: 0,
    missing: true,
    periodEndLabel: null,
    error: null,
  };
  const finish = async (
    result: { ok: boolean; summary: string },
    identity: { name: string; code: string; storeName: string | null }
  ) => {
    await reportBilling(supabase, { ...result, status: input.status, identity });
    return result;
  };
  let identity = blank;
  try {
    const keys = stripeAccountKeys();
    identity = await memberIdentity(supabase, input.memberId);
    if (keys.length === 0) {
      return finish(describeBillingSync({ ...empty, missing: false, error: "Stripeの接続がありません" }), identity);
    }
    const found: Array<{ key: string; sub: MembershipSubscription }> = [];
    for (const key of keys) {
      const customers = new Map<string, { id: string; name: string; email: string }>();
      const queries = identity.emails
        .filter((email) => email.includes("@") && !email.includes('"'))
        .map((email) => `email:"${email}"`);
      const name = identity.name.trim();
      if (name.length >= 2 && !name.includes('"')) queries.push(`name~"${name}"`);
      for (const query of queries) {
        try {
          for (const customer of await searchCustomers(key, query)) {
            if (
              customerBelongsToMember({
                customerName: customer.name,
                customerEmail: customer.email,
                memberName: identity.name,
                emails: identity.emails,
              })
            ) {
              customers.set(customer.id, customer);
            }
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          if (!/search/i.test(message)) throw error;
        }
      }
      for (const customer of customers.values()) {
        const subs = pickMembershipSubscriptions(await subscriptionsForCustomer(key, customer.id));
        for (const sub of subs) found.push({ key, sub });
      }
    }

    if (found.length === 0) return finish(describeBillingSync(empty), identity);

    let periodEndLabel: string | null = null;
    const outcome: BillingSyncOutcome = { ...empty, missing: false };
    for (const item of found) {
      const result = await applyAction(item.key, item.sub, action);
      if (result === "updated") {
        outcome.updated += 1;
        if (!periodEndLabel) periodEndLabel = tokyoDateLabel(item.sub.periodEnd);
      } else if (result === "already") outcome.already += 1;
      else outcome.needsNewLink += 1;
    }
    if (outcome.updated === 1) outcome.periodEndLabel = periodEndLabel;
    return finish(describeBillingSync(outcome), identity);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return finish(
      describeBillingSync({
        ...empty,
        missing: false,
        error: message || "Stripeに接続できませんでした",
      }),
      identity
    );
  }
}
