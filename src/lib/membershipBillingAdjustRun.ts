import { DateTime } from "luxon";
import { customerIdOf, stripeAccountKeys, stripeDelete, stripeGet, stripePost } from "@/lib/stripeTrainerPass";
import {
  classifyLatestPaidInvoice,
  customerNameQueries,
  nameLooksLikeMember,
  nameMatchesMember,
  pickOpenSubscription,
  subscriptionAmountYen,
  tokyoStartUnix,
  type PaidInvoice,
} from "@/lib/membershipBillingAdjust";

const TZ = "Asia/Tokyo";

type Customer = { id?: string; name?: string | null; email?: string | null };
type Subscription = {
  id?: string;
  status?: string;
  customer?: string | { id?: string };
  pause_collection?: unknown;
  items?: { data?: Array<{ price?: { unit_amount?: number | null } | null }> };
};

export type BillingAdjustResult = {
  ok: true;
  dryRun: boolean;
  memberCode: string;
  memberName: string;
  account: "main" | "fukuoka";
  customerId: string;
  subscriptionId: string;
  subscriptionStatus: string;
  amountYen: number | null;
  latestInvoice: {
    id: string;
    status: string;
    amountYen: number;
    created: string;
    refunded: boolean;
  } | null;
  refund: { id: string; amountYen: number } | null;
  nextChargeOn: string | null;
  billing: "unchanged" | "trial_until" | "paused_until";
};

function tokyoLabel(unix: number): string {
  return DateTime.fromSeconds(unix, { zone: "utc" }).setZone(TZ).toFormat("yyyy-LL-dd HH:mm");
}

function mapInvoice(raw: Record<string, unknown>): PaidInvoice {
  const charge = raw.charge && typeof raw.charge === "object" ? (raw.charge as Record<string, unknown>) : null;
  const amountPaid = Number(raw.amount_paid ?? 0);
  const amountRefunded = Number(charge?.amount_refunded ?? 0);
  const paymentIntent = raw.payment_intent;
  return {
    id: String(raw.id ?? ""),
    status: String(raw.status ?? ""),
    amountPaid,
    created: Number(raw.created ?? 0),
    paymentIntentId:
      typeof paymentIntent === "string" ? paymentIntent : String((paymentIntent as { id?: string } | null)?.id ?? ""),
    chargeId: typeof raw.charge === "string" ? raw.charge : String(charge?.id ?? ""),
    amountRefunded,
    fullyRefunded: Boolean(charge?.refunded) || (amountPaid > 0 && amountRefunded >= amountPaid),
  };
}

function accountOf(key: string): "main" | "fukuoka" {
  const fukuoka = process.env.STRIPE_FUKUOKA_SECRET_KEY?.trim() ?? "";
  return fukuoka && key === fukuoka ? "fukuoka" : "main";
}

async function searchCustomers(key: string, query: string): Promise<Customer[]> {
  const params = new URLSearchParams({ query, limit: "10" });
  const body = await stripeGet(`/customers/search?${params.toString()}`, key);
  return (body?.data ?? []) as Customer[];
}

function customerIdFrom(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "id" in value) return String((value as { id?: string }).id ?? "");
  return "";
}

async function customersFromRecentCharges(key: string, memberName: string, sinceUnix: number): Promise<Customer[]> {
  const found: Customer[] = [];
  let startingAfter = "";
  for (let page = 0; page < 4; page += 1) {
    const params = new URLSearchParams();
    params.set("limit", "100");
    params.set("created[gte]", String(sinceUnix));
    if (startingAfter) params.set("starting_after", startingAfter);
    const body = await stripeGet(`/charges?${params.toString()}`, key);
    const rows = (body?.data ?? []) as Array<Record<string, unknown>>;
    for (const row of rows) {
      const customer = row.customer;
      const billingName = String((row.billing_details as { name?: string } | null)?.name ?? "");
      const customerName = customer && typeof customer === "object" ? String((customer as Customer).name ?? "") : "";
      const id = customerIdFrom(customer);
      if (!id) continue;
      const hit =
        nameMatchesMember(customerName, memberName) ||
        nameMatchesMember(billingName, memberName) ||
        nameLooksLikeMember(customerName, memberName) ||
        nameLooksLikeMember(billingName, memberName);
      if (!hit) continue;
      found.push({ id, name: customerName || billingName });
    }
    if (!body?.has_more || rows.length === 0) break;
    startingAfter = String(rows[rows.length - 1]?.id ?? "");
    if (!startingAfter) break;
  }
  return found;
}

const MEMBERSHIP_AMOUNTS = new Set([30800, 58300, 16000, 3300, 15400, 29150]);

async function customersFromRecentInvoices(key: string, memberName: string, sinceUnix: number): Promise<Customer[]> {
  const found: Customer[] = [];
  let startingAfter = "";
  for (let page = 0; page < 4; page += 1) {
    const params = new URLSearchParams();
    params.set("limit", "100");
    params.set("created[gte]", String(sinceUnix));
    if (startingAfter) params.set("starting_after", startingAfter);
    const body = await stripeGet(`/invoices?${params.toString()}`, key);
    const rows = (body?.data ?? []) as Array<Record<string, unknown>>;
    for (const row of rows) {
      const name = String(row.customer_name ?? "");
      const id = customerIdFrom(row.customer);
      if (!id || (!nameMatchesMember(name, memberName) && !nameLooksLikeMember(name, memberName))) continue;
      found.push({ id, name });
    }
    if (!body?.has_more || rows.length === 0) break;
    startingAfter = String(rows[rows.length - 1]?.id ?? "");
    if (!startingAfter) break;
  }
  return found;
}

async function recentMembershipHints(key: string, sinceUnix: number): Promise<string[]> {
  const lines: string[] = [];
  let startingAfter = "";
  for (let page = 0; page < 3; page += 1) {
    const params = new URLSearchParams();
    params.set("limit", "100");
    params.set("created[gte]", String(sinceUnix));
    if (startingAfter) params.set("starting_after", startingAfter);
    const body = await stripeGet(`/invoices?${params.toString()}`, key);
    const rows = (body?.data ?? []) as Array<Record<string, unknown>>;
    for (const row of rows) {
      const amount = Number(row.amount_paid ?? row.total ?? 0);
      if (!MEMBERSHIP_AMOUNTS.has(amount)) continue;
      const name = String(row.customer_name ?? "").trim() || "名前なし";
      lines.push(`${tokyoLabel(Number(row.created ?? 0))} ${amount}円 ${name} ${String(row.status ?? "")}`);
    }
    if (!body?.has_more || rows.length === 0) break;
    startingAfter = String(rows[rows.length - 1]?.id ?? "");
    if (!startingAfter) break;
  }
  return lines;
}

async function openSubscriptionForCustomer(key: string, customerId: string): Promise<Subscription | null> {
  const params = new URLSearchParams({ customer: customerId, status: "all", limit: "20" });
  const body = await stripeGet(`/subscriptions?${params.toString()}`, key);
  return pickOpenSubscription((body?.data ?? []) as Subscription[]);
}

async function findSubscription(input: {
  memberName: string;
  memberCode: string;
  email: string | null;
  nowUnix: number;
}): Promise<{ key: string; customer: Customer; subscription: Subscription }> {
  const keys = stripeAccountKeys();
  if (keys.length === 0) throw new Error("STRIPE_SECRET_KEY が未設定です");
  const matches: Array<{ key: string; customer: Customer; subscription: Subscription }> = [];
  const sinceUnix = input.nowUnix - 45 * 24 * 60 * 60;

  for (const key of keys) {
    const customers = new Map<string, Customer>();
    const queries = [
      ...customerNameQueries(input.memberName),
      `name~"Hata"`,
      `name~"Noriyuki"`,
      `name~"ハタ"`,
      `name~"ノリユキ"`,
    ];
    const email = String(input.email ?? "").trim();
    if (email.includes("@")) queries.push(`email:"${email}"`);
    for (const query of queries) {
      try {
        for (const customer of await searchCustomers(key, query)) {
          const id = String(customer.id ?? "");
          const customerName = String(customer.name ?? "");
          if (!id || (!nameMatchesMember(customerName, input.memberName) && !nameLooksLikeMember(customerName, input.memberName))) {
            continue;
          }
          customers.set(id, customer);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!/search/i.test(message)) throw error;
      }
    }
    if (customers.size === 0) {
      try {
        for (const customer of await customersFromRecentInvoices(key, input.memberName, sinceUnix)) {
          const id = String(customer.id ?? "");
          if (id) customers.set(id, customer);
        }
        for (const customer of await customersFromRecentCharges(key, input.memberName, sinceUnix)) {
          const id = String(customer.id ?? "");
          if (id) customers.set(id, customer);
        }
      } catch {
        // 名前検索が空でも、ここで落ちたら次のアカウントを見る
      }
    }
    for (const customer of customers.values()) {
      const subscription = await openSubscriptionForCustomer(key, String(customer.id));
      if (subscription?.id) matches.push({ key, customer, subscription });
    }
  }

  if (matches.length === 1) return matches[0]!;
  if (matches.length === 0) {
    const hints: string[] = [];
    for (const key of keys) {
      try {
        hints.push(...(await recentMembershipHints(key, input.nowUnix - 14 * 24 * 60 * 60)));
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        hints.push(`請求一覧を読めませんでした: ${message}`);
      }
    }
    const extra = hints.slice(0, 20).join(" / ");
    throw new Error(
      `${input.memberName}（${input.memberCode}）の定期課金がStripeに見つかりません${extra ? `。直近の月会費: ${extra}` : ""}`
    );
  }
  throw new Error(`${input.memberName}の定期課金が複数あります。ここでは止められません`);
}

async function listInvoices(key: string, subscriptionId: string): Promise<PaidInvoice[]> {
  const params = new URLSearchParams({ subscription: subscriptionId, limit: "12" });
  params.append("expand[]", "data.charge");
  const body = await stripeGet(`/invoices?${params.toString()}`, key);
  return ((body?.data ?? []) as Array<Record<string, unknown>>).map(mapInvoice);
}

async function voidOpenInvoices(key: string, subscriptionId: string, stripeAccount?: string): Promise<void> {
  const params = new URLSearchParams({ subscription: subscriptionId, status: "open", limit: "10" });
  const body = await stripeGet(`/invoices?${params.toString()}`, key, stripeAccount);
  for (const row of (body?.data ?? []) as Array<{ id?: string }>) {
    const id = String(row.id ?? "");
    if (!id) continue;
    await stripePost(`/invoices/${encodeURIComponent(id)}/void`, {}, key, stripeAccount);
  }
}

export async function searchBillingNames(needle: string): Promise<{
  scannedCharges: number;
  chargesWithName: number;
  matches: Array<{
    name: string;
    account: "main" | "fukuoka";
    subscriptionStatus: string | null;
    amountYen: number | null;
    latestPaidAt: string | null;
    latestAmountYen: number | null;
  }>;
}> {
  const term = needle.trim();
  if (!/^[A-Za-z0-9\u3040-\u30ff\u4e00-\u9faf]{2,40}$/.test(term)) {
    throw new Error("検索語は2文字以上にしてください");
  }
  const keys = stripeAccountKeys();
  if (keys.length === 0) throw new Error("STRIPE_SECRET_KEY が未設定です");
  const lowered = term.toLowerCase();
  let scannedCharges = 0;
  let chargesWithName = 0;
  const matches: Array<{
    name: string;
    account: "main" | "fukuoka";
    subscriptionStatus: string | null;
    amountYen: number | null;
    latestPaidAt: string | null;
    latestAmountYen: number | null;
  }> = [];

  for (const key of keys) {
    const customers = new Map<string, Customer>();
    for (const query of [`name~"${term}"`, `email~"${term}"`]) {
      try {
        const params = new URLSearchParams({ query, limit: "20" });
        const body = await stripeGet(`/customers/search?${params.toString()}`, key);
        for (const customer of (body?.data ?? []) as Customer[]) {
          const id = String(customer.id ?? "");
          if (id) customers.set(id, customer);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!/search/i.test(message)) throw error;
      }
    }

    const since = Math.floor(Date.now() / 1000) - 21 * 24 * 60 * 60;
    let chargeAfter = "";
    for (let page = 0; page < 8; page += 1) {
      const params = new URLSearchParams();
      params.set("limit", "100");
      params.set("created[gte]", String(since));
      if (chargeAfter) params.set("starting_after", chargeAfter);
      const body = await stripeGet(`/charges?${params.toString()}`, key);
      const rows = (body?.data ?? []) as Array<Record<string, unknown>>;
      scannedCharges += rows.length;
      for (const row of rows) {
        const billing = row.billing_details as { name?: string; email?: string } | null;
        const name = String(billing?.name ?? "");
        if (name) chargesWithName += 1;
        const email = String(billing?.email ?? row.receipt_email ?? "");
        if (!`${name} ${email}`.toLowerCase().includes(lowered)) continue;
        const id = customerIdFrom(row.customer);
        if (id && !customers.has(id)) {
          customers.set(id, { id, name: `${name || email} ${String(row.status ?? "")}`.trim() });
        }
      }
      if (!body?.has_more || rows.length === 0) break;
      chargeAfter = String(rows[rows.length - 1]?.id ?? "");
      if (!chargeAfter) break;
    }

    let piAfter = "";
    for (let page = 0; page < 4; page += 1) {
      const params = new URLSearchParams();
      params.set("limit", "100");
      params.set("created[gte]", String(since));
      params.append("expand[]", "data.latest_charge");
      if (piAfter) params.set("starting_after", piAfter);
      const body = await stripeGet(`/payment_intents?${params.toString()}`, key);
      const rows = (body?.data ?? []) as Array<Record<string, unknown>>;
      for (const row of rows) {
        const charge = row.latest_charge && typeof row.latest_charge === "object" ? (row.latest_charge as Record<string, unknown>) : null;
        const billing = charge?.billing_details as { name?: string; email?: string } | null;
        const name = String(billing?.name ?? "");
        const email = String(billing?.email ?? row.receipt_email ?? "");
        if (!`${name} ${email}`.toLowerCase().includes(lowered)) continue;
        const id = customerIdFrom(row.customer);
        if (id && !customers.has(id)) {
          customers.set(id, { id, name: `${name || email} ${String(row.status ?? "")}`.trim() });
        }
      }
      if (!body?.has_more || rows.length === 0) break;
      piAfter = String(rows[rows.length - 1]?.id ?? "");
      if (!piAfter) break;
    }

    let startingAfter = "";
    for (let page = 0; page < 5; page += 1) {
      const params = new URLSearchParams();
      params.set("limit", "100");
      params.set("created[gte]", String(since));
      if (startingAfter) params.set("starting_after", startingAfter);
      const body = await stripeGet(`/invoices?${params.toString()}`, key);
      const rows = (body?.data ?? []) as Array<Record<string, unknown>>;
      for (const row of rows) {
        const name = String(row.customer_name ?? "");
        const email = String(row.customer_email ?? "");
        if (!name.toLowerCase().includes(lowered) && !email.toLowerCase().includes(lowered)) continue;
        const id = customerIdFrom(row.customer);
        if (id && !customers.has(id)) customers.set(id, { id, name });
      }
      if (!body?.has_more || rows.length === 0) break;
      startingAfter = String(rows[rows.length - 1]?.id ?? "");
      if (!startingAfter) break;
    }

    for (const customer of customers.values()) {
      const id = String(customer.id ?? "");
      const subscription = id ? await openSubscriptionForCustomer(key, id) : null;
      let latestPaidAt: string | null = null;
      let latestAmountYen: number | null = null;
      if (subscription?.id) {
        const invoices = await listInvoices(key, String(subscription.id));
        const paid = invoices.filter((row) => row.status === "paid" && row.amountPaid > 0).sort((a, b) => b.created - a.created);
        const latest = paid[0];
        if (latest) {
          latestPaidAt = tokyoLabel(latest.created);
          latestAmountYen = latest.amountPaid;
        }
      }
      matches.push({
        name: String(customer.name ?? "").trim() || "名前なし",
        account: accountOf(key),
        subscriptionStatus: subscription?.status ? String(subscription.status) : null,
        amountYen: subscription ? subscriptionAmountYen(subscription) : null,
        latestPaidAt,
        latestAmountYen,
      });
    }
  }

  return { scannedCharges, chargesWithName, matches };
}

function looksLikeHataNoriyuki(name: string, email: string): boolean {
  const compact = `${name} ${email}`.toLowerCase().replace(/[\s　]/g, "");
  if (compact.includes("nori0525")) return true;
  return /hata|畠|ハタ/.test(compact) && /noriyuki|憲之|ノリユキ/.test(compact);
}

function maskEmail(email: string): string {
  const at = email.indexOf("@");
  if (at < 1) return "";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const shown = local.length <= 8 ? local : `${local.slice(0, 8)}…`;
  return `${shown}@${domain}`;
}

type ResumeTarget = {
  key: string;
  stripeAccount: string | null;
  customerId: string;
  subscriptionId: string;
  name: string;
  email: string;
  invoiceStatus: string;
};

async function connectedAccountIds(key: string): Promise<string[]> {
  try {
    const body = await stripeGet("/accounts?limit=100", key);
    return ((body?.data ?? []) as Array<{ id?: string }>)
      .map((row) => String(row.id ?? ""))
      .filter((id) => id.startsWith("acct_"));
  } catch {
    return [];
  }
}

async function findHataNoriyukiSubscription(
  key: string,
  stripeAccount: string | null
): Promise<{ target: ResumeTarget | null; nearby: string[] }> {
  const nearby: string[] = [];
  const since = Math.floor(DateTime.fromISO("2026-12-13T00:00:00", { zone: TZ }).toUTC().toSeconds());
  let target: ResumeTarget | null = null;
  const account = stripeAccount ?? undefined;

  for (const query of ['email~"nori0525"', 'name~"NORIYUKI"', 'name~"HATA"']) {
    try {
      const params = new URLSearchParams({ query, limit: "10" });
      const body = await stripeGet(`/customers/search?${params.toString()}`, key, account);
      for (const customer of (body?.data ?? []) as Customer[]) {
        const name = String(customer.name ?? "");
        const email = String(customer.email ?? "");
        if (!looksLikeHataNoriyuki(name, email)) continue;
        const subs = await stripeGet(
          `/subscriptions?customer=${encodeURIComponent(String(customer.id ?? ""))}&status=all&limit=10`,
          key,
          account
        );
        const subscription = ((subs?.data ?? []) as Subscription[]).find((row) =>
          ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"].includes(String(row.status ?? ""))
        );
        if (!subscription?.id) continue;
        target = {
          key,
          stripeAccount,
          customerId: String(customer.id ?? ""),
          subscriptionId: String(subscription.id),
          name: name || email,
          email,
          invoiceStatus: String(subscription.status ?? ""),
        };
        break;
      }
    } catch {
      // 検索できない口座は、請求一覧で続ける
    }
    if (target) break;
  }

  for (const status of ["open", "uncollectible", "paid"]) {
    const params = new URLSearchParams({ status, limit: "100" });
    let body: { data?: Array<Record<string, unknown>> };
    try {
      body = await stripeGet(`/invoices?${params.toString()}`, key, account);
    } catch {
      continue;
    }
    for (const row of body?.data ?? []) {
      const created = Number(row.created ?? 0);
      if (created < since) continue;
      const amount = Number(row.amount_due ?? row.total ?? row.amount_paid ?? 0);
      let name = String(row.customer_name ?? "");
      let email = String(row.customer_email ?? "");
      const customerId = customerIdFrom(row.customer);
      if ((!name || !email) && customerId) {
        try {
          const customer = (await stripeGet(`/customers/${encodeURIComponent(customerId)}`, key, account)) as Customer;
          name = name || String(customer.name ?? "");
          email = email || String(customer.email ?? "");
        } catch {
          // 顧客名が取れなくても、請求の名前で判断する
        }
      }
      if (amount === 30800 || amount === 61600) {
        nearby.push(
          `${stripeAccount ?? "main"} ${tokyoLabel(created)} ${amount}円 ${name || "名前なし"} ${maskEmail(email)} ${String(row.status ?? status)}`
        );
      }
      const subscriptionId = customerIdFrom(row.subscription);
      if (!target && subscriptionId && looksLikeHataNoriyuki(name, email)) {
        target = {
          key,
          stripeAccount,
          customerId,
          subscriptionId,
          name: name || email,
          email,
          invoiceStatus: String(row.status ?? status),
        };
      }
    }
  }
  return { target, nearby: nearby.slice(0, 30) };
}

async function probeMembershipKeys(keys: string[]): Promise<
  Array<{ accountId: string | null; error: string | null; nori0525: number; noriyukiNames: string[]; dec14Charges: number }>
> {
  const since = Math.floor(DateTime.fromISO("2026-12-14T00:00:00", { zone: TZ }).toUTC().toSeconds());
  const until = Math.floor(DateTime.fromISO("2026-12-15T00:00:00", { zone: TZ }).toUTC().toSeconds());
  const probes = [];
  for (const key of keys) {
    let accountId: string | null = null;
    let error: string | null = null;
    try {
      const account = await stripeGet("/account", key);
      accountId = String(account?.id ?? "") || null;
    } catch (cause) {
      error = cause instanceof Error ? cause.message : "account failed";
    }
    let nori0525 = 0;
    const noriyukiNames: string[] = [];
    let dec14Charges = 0;
    if (!error) {
      try {
        const params = new URLSearchParams({ query: 'email~"nori0525"', limit: "5" });
        const body = await stripeGet(`/customers/search?${params.toString()}`, key);
        nori0525 = ((body?.data ?? []) as unknown[]).length;
      } catch (cause) {
        error = cause instanceof Error ? cause.message : "email search failed";
      }
      try {
        const params = new URLSearchParams({ query: 'name~"NORIYUKI"', limit: "5" });
        const body = await stripeGet(`/customers/search?${params.toString()}`, key);
        for (const row of (body?.data ?? []) as Customer[]) noriyukiNames.push(String(row.name ?? ""));
      } catch (cause) {
        if (!error) error = cause instanceof Error ? cause.message : "name search failed";
      }
      try {
        const params = new URLSearchParams({ limit: "100" });
        params.append("created[gte]", String(since));
        params.append("created[lt]", String(until));
        const body = await stripeGet(`/charges?${params.toString()}`, key);
        dec14Charges = ((body?.data ?? []) as unknown[]).length;
      } catch (cause) {
        if (!error) error = cause instanceof Error ? cause.message : "charge list failed";
      }
    }
    probes.push({ accountId, error, nori0525, noriyukiNames, dec14Charges });
  }
  return probes;
}

export async function scheduleHataNoriyukiAfterHiatus(input: {
  nextChargeOn: string;
  dryRun: boolean;
}): Promise<{
  ok: true;
  dryRun: boolean;
  found: boolean;
  accountId: string | null;
  name: string | null;
  email: string | null;
  invoiceStatus: string | null;
  subscriptionStatus: string | null;
  nextChargeOn: string;
  billing: "unchanged" | "trial_until" | "paused_until";
  nearby: string[];
  connectedAccounts: string[];
  probes: Array<{ accountId: string | null; error: string | null; nori0525: number; noriyukiNames: string[]; dec14Charges: number }>;
}> {
  const keys = stripeAccountKeys();
  if (keys.length === 0) throw new Error("STRIPE_SECRET_KEY が未設定です");
  const probes = await probeMembershipKeys(keys);
  const nextUnix = tokyoStartUnix(input.nextChargeOn);
  let accountId: string | null = null;
  let found: ResumeTarget | null = null;
  const nearby: string[] = [];
  const connectedAccounts: string[] = [];
  for (const key of keys) {
    if (!accountId) {
      try {
        const account = await stripeGet("/account", key);
        accountId = String(account?.id ?? "") || null;
      } catch {
        accountId = null;
      }
    }
    const linked = await connectedAccountIds(key);
    connectedAccounts.push(...linked);
    for (const stripeAccount of [null, ...linked]) {
      const result = await findHataNoriyukiSubscription(key, stripeAccount);
      nearby.push(...result.nearby);
      if (!found && result.target) found = result.target;
    }
  }
  if (!found) {
    return {
      ok: true,
      dryRun: input.dryRun,
      found: false,
      accountId,
      name: null,
      email: null,
      invoiceStatus: null,
      subscriptionStatus: null,
      nextChargeOn: input.nextChargeOn,
      billing: "unchanged",
      nearby,
      connectedAccounts,
      probes,
    };
  }

  const onAccount = found.stripeAccount ?? undefined;
  let billing: "unchanged" | "trial_until" | "paused_until" = "unchanged";
  let subscriptionStatus = "";
  if (!input.dryRun) {
    await voidOpenInvoices(found.key, found.subscriptionId, onAccount);
    const subscription = (await stripeGet(
      `/subscriptions/${encodeURIComponent(found.subscriptionId)}`,
      found.key,
      onAccount
    )) as Subscription;
    subscriptionStatus = String(subscription.status ?? "");
    try {
      const update: Record<string, string> = {
        trial_end: String(nextUnix),
        proration_behavior: "none",
        cancel_at_period_end: "false",
      };
      if (subscription.pause_collection) update.pause_collection = "";
      await stripePost(
        `/subscriptions/${encodeURIComponent(found.subscriptionId)}`,
        update,
        found.key,
        onAccount
      );
      billing = "trial_until";
    } catch {
      await stripePost(
        `/subscriptions/${encodeURIComponent(found.subscriptionId)}`,
        {
          "pause_collection[behavior]": "void",
          "pause_collection[resumes_at]": String(nextUnix),
          proration_behavior: "none",
          cancel_at_period_end: "false",
        },
        found.key,
        onAccount
      );
      billing = "paused_until";
    }
  } else {
    const subscription = (await stripeGet(
      `/subscriptions/${encodeURIComponent(found.subscriptionId)}`,
      found.key,
      onAccount
    )) as Subscription;
    subscriptionStatus = String(subscription.status ?? "");
  }

  return {
    ok: true,
    dryRun: input.dryRun,
    found: true,
    accountId: found.stripeAccount ?? accountId,
    name: found.name,
    email: maskEmail(found.email),
    invoiceStatus: found.invoiceStatus,
    subscriptionStatus,
    nextChargeOn: input.nextChargeOn,
    billing,
    nearby,
    connectedAccounts,
    probes,
  };
}

export async function adjustMembershipBilling(input: {
  memberName: string;
  memberCode: string;
  email?: string | null;
  refundLatest: boolean;
  nextChargeOn: string | null;
  dryRun: boolean;
  now?: DateTime;
}): Promise<BillingAdjustResult> {
  const now = (input.now ?? DateTime.now()).setZone(TZ);
  const nowUnix = Math.floor(now.toUTC().toSeconds());
  const nextUnix = input.nextChargeOn ? tokyoStartUnix(input.nextChargeOn, now) : null;
  const found = await findSubscription({
    memberName: input.memberName,
    memberCode: input.memberCode,
    email: input.email ?? null,
    nowUnix,
  });
  const subscriptionId = String(found.subscription.id ?? "");
  const invoices = await listInvoices(found.key, subscriptionId);
  const classification = classifyLatestPaidInvoice(invoices, nowUnix);
  const latest = classification.kind === "none" ? null : classification.invoice;
  const latestView = latest
    ? {
        id: latest.id,
        status: latest.status,
        amountYen: latest.amountPaid,
        created: tokyoLabel(latest.created),
        refunded: classification.kind === "already_refunded",
      }
    : null;

  if (input.refundLatest && classification.kind === "outside_window" && !input.dryRun) {
    throw new Error(
      `直近の決済は${tokyoLabel(classification.invoice.created)}で、21日より前です。ここでは返金しません`
    );
  }
  if (input.refundLatest && classification.kind === "none" && !input.dryRun) {
    throw new Error("返金できる決済が見つかりません");
  }

  let refund: BillingAdjustResult["refund"] = null;
  let billing: BillingAdjustResult["billing"] = "unchanged";

  if (!input.dryRun) {
    if (input.refundLatest && classification.kind === "refundable") {
      const invoice = classification.invoice;
      const body: Record<string, string> = { reason: "requested_by_customer" };
      if (invoice.paymentIntentId) body.payment_intent = invoice.paymentIntentId;
      else if (invoice.chargeId) body.charge = invoice.chargeId;
      else throw new Error("返金する決済番号がありません");
      try {
        const created = await stripePost("/refunds", body, found.key);
        refund = { id: String(created?.id ?? ""), amountYen: Number(created?.amount ?? invoice.amountPaid) };
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!/already been refunded|already refunded/i.test(message)) throw error;
        refund = { id: "", amountYen: invoice.amountPaid };
      }
    }
    if (nextUnix != null) {
      await voidOpenInvoices(found.key, subscriptionId);
      try {
        const update: Record<string, string> = {
          trial_end: String(nextUnix),
          proration_behavior: "none",
          cancel_at_period_end: "false",
        };
        if (found.subscription.pause_collection) update.pause_collection = "";
        await stripePost(`/subscriptions/${encodeURIComponent(subscriptionId)}`, update, found.key);
        billing = "trial_until";
      } catch {
        await stripePost(
          `/subscriptions/${encodeURIComponent(subscriptionId)}`,
          {
            "pause_collection[behavior]": "void",
            "pause_collection[resumes_at]": String(nextUnix),
            proration_behavior: "none",
            cancel_at_period_end: "false",
          },
          found.key
        );
        billing = "paused_until";
      }
    }
  }

  return {
    ok: true,
    dryRun: input.dryRun,
    memberCode: input.memberCode,
    memberName: input.memberName,
    account: accountOf(found.key),
    customerId: customerIdOf(found.customer.id ?? found.subscription.customer),
    subscriptionId,
    subscriptionStatus: String(found.subscription.status ?? ""),
    amountYen: subscriptionAmountYen(found.subscription),
    latestInvoice: latestView,
    refund,
    nextChargeOn: input.nextChargeOn,
    billing: input.dryRun ? "unchanged" : billing,
  };
}

const OPEN_STATUS = new Set(["active", "trialing", "past_due", "unpaid", "paused"]);

export async function cancelFutureMembershipBilling(input: {
  memberName: string;
  memberCode: string;
  emails: string[];
  dryRun: boolean;
}): Promise<{
  ok: true;
  dryRun: boolean;
  memberCode: string;
  customerName: string;
  amountYen: number | null;
  statusBefore: string;
  statusAfter: string;
  refunded: false;
}> {
  const emails = [...new Set(input.emails.map((email) => email.trim().toLowerCase()).filter((email) => email.includes("@")))];
  if (emails.length === 0) throw new Error(`${input.memberCode}の決済メールがないので、継続課金を特定できません`);
  const keys = stripeAccountKeys();
  if (keys.length === 0) throw new Error("STRIPE_SECRET_KEY が未設定です");

  const matches: Array<{ key: string; customerName: string; subscription: Subscription }> = [];
  for (const key of keys) {
    const customers = new Map<string, Customer>();
    for (const email of emails) {
      const params = new URLSearchParams({ query: `email:"${email}"`, limit: "5" });
      const body = await stripeGet(`/customers/search?${params.toString()}`, key);
      for (const customer of (body?.data ?? []) as Customer[]) {
        const id = String(customer.id ?? "");
        const customerEmail = String(customer.email ?? "").trim().toLowerCase();
        if (id && emails.includes(customerEmail)) customers.set(id, customer);
      }
    }
    for (const customer of customers.values()) {
      const params = new URLSearchParams({ customer: String(customer.id), status: "all", limit: "20" });
      const body = await stripeGet(`/subscriptions?${params.toString()}`, key);
      const subs = (body?.data ?? []) as Subscription[];
      const open = subs.filter((sub) => OPEN_STATUS.has(String(sub.status ?? "")));
      const priced = open.filter((sub) => MEMBERSHIP_AMOUNTS.has(Number(subscriptionAmountYen(sub))));
      const chosen = priced.length > 0 ? priced : open.length === 1 ? open : [];
      for (const subscription of chosen) {
        if (subscription.id) matches.push({ key, customerName: String(customer.name ?? ""), subscription });
      }
    }
  }
  if (matches.length === 0) throw new Error(`${input.memberName}（${input.memberCode}）の継続課金が見つかりません`);

  const first = matches[0]!;
  const statusBefore = String(first.subscription.status ?? "");
  const amountYen = subscriptionAmountYen(first.subscription);
  if (input.dryRun) {
    return {
      ok: true,
      dryRun: true,
      memberCode: input.memberCode,
      customerName: first.customerName,
      amountYen,
      statusBefore,
      statusAfter: statusBefore,
      refunded: false,
    };
  }

  for (const match of matches) {
    const subscriptionId = String(match.subscription.id ?? "");
    const openInvoices = await stripeGet(
      `/invoices?${new URLSearchParams({ subscription: subscriptionId, status: "open", limit: "10" }).toString()}`,
      match.key
    );
    for (const row of (openInvoices?.data ?? []) as Array<{ id?: string }>) {
      const id = String(row.id ?? "");
      if (id) await stripePost(`/invoices/${encodeURIComponent(id)}/void`, {}, match.key);
    }
    await stripeDelete(
      `/subscriptions/${encodeURIComponent(subscriptionId)}`,
      { invoice_now: "false", prorate: "false" },
      match.key
    );
  }

  const checked = (await stripeGet(
    `/subscriptions/${encodeURIComponent(String(first.subscription.id ?? ""))}`,
    first.key
  )) as Subscription;
  return {
    ok: true,
    dryRun: false,
    memberCode: input.memberCode,
    customerName: first.customerName,
    amountYen,
    statusBefore,
    statusAfter: String(checked.status ?? ""),
    refunded: false,
  };
}
