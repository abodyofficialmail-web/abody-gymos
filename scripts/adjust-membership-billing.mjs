/**
 * 本番のStripe鍵はVercelに置いたまま、月会費の返金と次回請求日を変える。
 *
 *   node scripts/adjust-membership-billing.mjs --member=SHI029 --dry-run
 *   node scripts/adjust-membership-billing.mjs --member=SHI029 --refund-latest --next-charge-on=2027-02-13
 *
 * 認証は MEMBERSHIP_BILLING_SECRET。鍵の中身は表示しない。
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const here = path.dirname(fileURLToPath(import.meta.url));

function arg(name) {
  const hit = process.argv.find((item) => item.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3).trim() : "";
}

function hasFlag(name) {
  return process.argv.includes(`--${name}`);
}

function loadEnv() {
  const keys = ["MEMBERSHIP_BILLING_SECRET", "SUPABASE_SERVICE_ROLE_KEY"];
  const roots = [path.resolve(here, ".."), path.resolve(here, "../.."), path.resolve(here, "../../..")];
  const names = [".env.billing.local", ".env.local", ".env.local.bak-before-vercel-run"];
  for (const root of roots) {
    for (const name of names) {
      const file = path.join(root, name);
      if (!fs.existsSync(file)) continue;
      for (const line of fs.readFileSync(file, "utf8").split("\n")) {
        const text = line.trim();
        if (!text || text.startsWith("#") || !text.includes("=")) continue;
        const index = text.indexOf("=");
        const key = text.slice(0, index).trim();
        if (!keys.includes(key) || process.env[key]?.trim()) continue;
        let value = text.slice(index + 1).trim();
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        if (value) process.env[key] = value;
      }
    }
  }
}

loadEnv();

const member = arg("member");
const nameQuery = arg("name");
const nextChargeOn = arg("next-charge-on");
const dryRun = hasFlag("dry-run");
const refundLatest = hasFlag("refund-latest");
const origin = (process.env.MEMBERSHIP_BILLING_ORIGIN || "https://abody-gymos.vercel.app").replace(/\/$/, "");
const secret = process.env.MEMBERSHIP_BILLING_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";

if (!member && !nameQuery) {
  console.error("会員番号か検索名を指定してください。例: --member=SHI029 / --name=hata");
  process.exit(1);
}
if (!secret) {
  console.error("MEMBERSHIP_BILLING_SECRET がありません。");
  process.exit(1);
}
if (!nameQuery && !dryRun && !refundLatest && !nextChargeOn) {
  console.error("確認なら --dry-run、実行なら --refund-latest か --next-charge-on=YYYY-MM-DD を付けてください。");
  process.exit(1);
}

const response = await fetch(`${origin}/api/admin/membership-billing`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${secret}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(
    nameQuery
      ? {
          name_query: nameQuery,
          next_charge_on: nextChargeOn || null,
          dry_run: dryRun,
        }
      : {
          member_code: member,
          refund_latest: refundLatest,
          next_charge_on: nextChargeOn || null,
          dry_run: dryRun,
        }
  ),
});
const body = await response.json().catch(() => ({}));
if (!response.ok) {
  console.error(body.error || `HTTP ${response.status}`);
  process.exit(1);
}
if (nameQuery && !nextChargeOn) {
  console.log(
    JSON.stringify(
      {
        query: body.query,
        scannedCharges: body.scannedCharges ?? null,
        chargesWithName: body.chargesWithName ?? null,
        matches: body.matches ?? [],
      },
      null,
      2
    )
  );
  process.exit(0);
}
if (nameQuery) {
  console.log(
    JSON.stringify(
      {
        dryRun: body.dryRun,
        found: body.found,
        accountId: body.accountId,
        name: body.name,
        email: body.email,
        invoiceStatus: body.invoiceStatus,
        subscriptionStatus: body.subscriptionStatus,
        nextChargeOn: body.nextChargeOn,
        billing: body.billing,
        connectedAccounts: body.connectedAccounts ?? [],
        probes: body.probes ?? [],
        nearby: body.nearby ?? [],
      },
      null,
      2
    )
  );
  process.exit(0);
}
const invoice = body.latestInvoice;
console.log(
  JSON.stringify(
    {
      dryRun: body.dryRun,
      member: `${body.memberName}（${body.memberCode}）`,
      status: body.membershipStatus,
      hiatus: body.hiatusStartAt && body.hiatusEndAt ? `${body.hiatusStartAt} 〜 ${body.hiatusEndAt}` : null,
      account: body.account,
      subscriptionStatus: body.subscriptionStatus,
      amountYen: body.amountYen,
      latestInvoice: invoice
        ? { amountYen: invoice.amountYen, created: invoice.created, refunded: invoice.refunded }
        : null,
      refundYen: body.refund?.amountYen ?? null,
      nextChargeOn: body.nextChargeOn,
      billing: body.billing,
    },
    null,
    2
  )
);
