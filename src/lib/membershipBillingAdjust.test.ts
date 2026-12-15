import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DateTime } from "luxon";
import {
  classifyLatestPaidInvoice,
  compactName,
  customerNameQueries,
  invoiceWithinRefundWindow,
  nameLooksLikeMember,
  nameMatchesMember,
  pickOpenSubscription,
  tokyoStartUnix,
  type PaidInvoice,
} from "./membershipBillingAdjust.ts";

const now = DateTime.fromISO("2026-12-14T17:00:00", { zone: "Asia/Tokyo" });
const nowUnix = Math.floor(now.toUTC().toSeconds());

function invoice(partial: Partial<PaidInvoice> & Pick<PaidInvoice, "id" | "created">): PaidInvoice {
  return {
    status: "paid",
    amountPaid: 30800,
    paymentIntentId: "pi_1",
    chargeId: "ch_1",
    amountRefunded: 0,
    fullyRefunded: false,
    ...partial,
  };
}

describe("月会費の請求日と返金対象", () => {
  it("空白を除いた氏名だけを同一とみなす", () => {
    assert.equal(compactName("畠 憲之"), "畠憲之");
    assert.equal(nameMatchesMember("畠 憲之", "畠憲之"), true);
    assert.equal(nameMatchesMember("川畠絢子", "畠憲之"), false);
    assert.equal(nameLooksLikeMember("NORIYUKI HATA", "畠憲之"), true);
    assert.equal(nameLooksLikeMember("川畠絢子", "畠憲之"), false);
  });

  it("氏名の検索語を作る", () => {
    assert.deepEqual(customerNameQueries("畠憲之"), [`name~"畠憲之"`, `name~"憲之"`]);
  });

  it("次回請求日は東京の0時で、今日以前は受け付けない", () => {
    const unix = tokyoStartUnix("2027-02-13", now);
    const label = DateTime.fromSeconds(unix, { zone: "utc" }).setZone("Asia/Tokyo").toFormat("yyyy-LL-dd HH:mm");
    assert.equal(label, "2027-02-13 00:00");
    assert.throws(() => tokyoStartUnix("2026-12-14", now), /今日より後/);
  });

  it("直近21日の未返金だけを返す", () => {
    const recent = invoice({ id: "in_new", created: nowUnix - 2 * 24 * 60 * 60 });
    const old = invoice({ id: "in_old", created: nowUnix - 40 * 24 * 60 * 60 });
    assert.equal(classifyLatestPaidInvoice([old, recent], nowUnix).kind, "refundable");
    assert.equal(invoiceWithinRefundWindow(old.created, nowUnix), false);
    const refunded = invoice({
      id: "in_back",
      created: nowUnix - 24 * 60 * 60,
      amountRefunded: 30800,
      fullyRefunded: true,
    });
    assert.equal(classifyLatestPaidInvoice([refunded], nowUnix).kind, "already_refunded");
    assert.equal(classifyLatestPaidInvoice([old], nowUnix).kind, "outside_window");
  });

  it("継続中の定期課金が1件のときだけ選ぶ", () => {
    const active = { id: "sub_a", status: "active" };
    const canceled = { id: "sub_b", status: "canceled" };
    assert.equal(pickOpenSubscription([canceled, active])?.id, "sub_a");
    assert.equal(pickOpenSubscription([active, { id: "sub_c", status: "past_due" }]), null);
  });
});
