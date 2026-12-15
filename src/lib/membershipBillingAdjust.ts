import { DateTime } from "luxon";

const TZ = "Asia/Tokyo";

/** 直近の決済だけを返す。それより古い請求は返金しない。 */
export const REFUND_WINDOW_DAYS = 21;

const OPEN_SUBSCRIPTION = new Set(["active", "trialing", "past_due", "unpaid", "paused"]);

export type PaidInvoice = {
  id: string;
  status: string;
  amountPaid: number;
  created: number;
  paymentIntentId: string;
  chargeId: string;
  amountRefunded: number;
  fullyRefunded: boolean;
};

export type RefundClassification =
  | { kind: "none" }
  | { kind: "already_refunded"; invoice: PaidInvoice }
  | { kind: "outside_window"; invoice: PaidInvoice }
  | { kind: "refundable"; invoice: PaidInvoice };

export function compactName(value: string): string {
  return value.normalize("NFKC").replace(/[\s　]+/g, "").trim();
}

export function nameMatchesMember(customerName: string, memberName: string): boolean {
  const customer = compactName(customerName);
  const member = compactName(memberName);
  if (!customer || !member) return false;
  return customer === member;
}

/** 漢字・カナ・ローマ字のゆれを、畠憲之さんに限って拾う。 */
export function nameLooksLikeMember(customerName: string, memberName: string): boolean {
  if (nameMatchesMember(customerName, memberName)) return true;
  const customer = compactName(customerName).toLowerCase();
  const member = compactName(memberName);
  if (!customer || member !== "畠憲之") return false;
  const family = /畠|ハタ|hata/.test(customer);
  const given = /憲之|ノリユキ|noriyuki/.test(customer);
  return family && given;
}

export function customerNameQueries(memberName: string): string[] {
  const compact = compactName(memberName);
  if (!compact) return [];
  const queries = [`name~"${compact}"`];
  if (compact.length >= 2) queries.push(`name~"${compact.slice(-2)}"`);
  return [...new Set(queries)];
}

export function tokyoStartUnix(ymd: string, now = DateTime.now().setZone(TZ)): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    throw new Error("次回の請求日は YYYY-MM-DD で指定してください");
  }
  const start = DateTime.fromISO(ymd, { zone: TZ }).startOf("day");
  if (!start.isValid) throw new Error("次回の請求日を読み取れませんでした");
  if (start.toUTC().toMillis() <= now.toUTC().toMillis()) {
    throw new Error("次回の請求日は今日より後にしてください");
  }
  return Math.floor(start.toSeconds());
}

export function invoiceWithinRefundWindow(createdUnix: number, nowUnix: number, days = REFUND_WINDOW_DAYS): boolean {
  return createdUnix >= nowUnix - days * 24 * 60 * 60;
}

export function classifyLatestPaidInvoice(
  invoices: PaidInvoice[],
  nowUnix: number,
  windowDays = REFUND_WINDOW_DAYS
): RefundClassification {
  const paid = invoices
    .filter((row) => row.status === "paid" && row.amountPaid > 0)
    .sort((a, b) => b.created - a.created);
  const latest = paid[0];
  if (!latest) return { kind: "none" };
  if (latest.fullyRefunded || latest.amountRefunded >= latest.amountPaid) {
    return { kind: "already_refunded", invoice: latest };
  }
  if (!invoiceWithinRefundWindow(latest.created, nowUnix, windowDays)) {
    return { kind: "outside_window", invoice: latest };
  }
  return { kind: "refundable", invoice: latest };
}

export function subscriptionAmountYen(sub: {
  items?: { data?: Array<{ price?: { unit_amount?: number | null } | null }> };
}): number | null {
  const amount = sub.items?.data?.[0]?.price?.unit_amount;
  return typeof amount === "number" ? amount : null;
}

export function pickOpenSubscription<T extends { id?: string; status?: string }>(subs: T[]): T | null {
  const open = subs.filter((sub) => OPEN_SUBSCRIPTION.has(String(sub.status ?? "")));
  if (open.length === 1) return open[0] ?? null;
  return null;
}
