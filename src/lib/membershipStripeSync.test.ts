import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  billingActionForStatus,
  customerBelongsToMember,
  describeBillingSync,
  membershipBillingReportText,
  pickMembershipSubscriptions,
  tokyoDateLabel,
} from "./membershipStripeSync.ts";

describe("billingActionForStatus", () => {
  it("stops on withdrawal, pauses on hiatus, and resumes when active", () => {
    assert.equal(billingActionForStatus("withdrawn"), "stop");
    assert.equal(billingActionForStatus("hiatus"), "pause");
    assert.equal(billingActionForStatus("active"), "resume");
  });
});

describe("customerBelongsToMember", () => {
  it("matches the payment email even when the card name is romaji", () => {
    assert.equal(
      customerBelongsToMember({
        customerName: "MINATO FUKUSHIMA",
        customerEmail: "member@outlook.jp",
        memberName: "福島",
        emails: ["member@outlook.jp"],
      }),
      true
    );
  });

  it("does not treat another Fukushima as the same member", () => {
    assert.equal(
      customerBelongsToMember({
        customerName: "FUMIE FUKUSHIMA",
        customerEmail: "other@yahoo.co.jp",
        memberName: "福島",
        emails: ["member@outlook.jp"],
      }),
      false
    );
  });

  it("does not use a short name when the member has a different payment email", () => {
    assert.equal(
      customerBelongsToMember({
        customerName: "福島",
        customerEmail: "other@example.com",
        memberName: "福島",
        emails: ["member@outlook.jp"],
      }),
      false
    );
  });

  it("matches a Japanese name with different spacing", () => {
    assert.equal(
      customerBelongsToMember({
        customerName: "木村　太茂",
        customerEmail: "",
        memberName: "木村太茂",
        emails: [],
      }),
      true
    );
  });
});

describe("pickMembershipSubscriptions", () => {
  it("keeps the monthly plan and leaves a different open charge alone", () => {
    const picked = pickMembershipSubscriptions([
      { status: "active", amountYen: 30800 },
      { status: "active", amountYen: 3300 },
      { status: "canceled", amountYen: 30800 },
    ]);
    assert.deepEqual(picked, [{ status: "active", amountYen: 30800 }]);
  });

  it("reports a single canceled plan so withdrawal is not treated as missing", () => {
    const picked = pickMembershipSubscriptions([{ status: "canceled", amountYen: 30800 }]);
    assert.equal(picked.length, 1);
    assert.equal(picked[0]?.status, "canceled");
  });

  it("uses the only open subscription when the amount is not a listed plan", () => {
    const picked = pickMembershipSubscriptions([
      { status: "active", amountYen: 980 },
      { status: "canceled", amountYen: 30800 },
    ]);
    assert.equal(picked.length, 1);
    assert.equal(picked[0]?.amountYen, 980);
  });
});

describe("describeBillingSync", () => {
  it("says future charges were stopped", () => {
    const text = describeBillingSync({
      action: "stop",
      updated: 1,
      already: 0,
      needsNewLink: 0,
      missing: false,
      periodEndLabel: "12月17日",
      error: null,
    });
    assert.equal(text.ok, true);
    assert.equal(text.summary, "今後の請求を止めました");
  });

  it("warns when a withdrawal has no subscription to stop", () => {
    const text = describeBillingSync({
      action: "stop",
      updated: 0,
      already: 0,
      needsNewLink: 0,
      missing: true,
      periodEndLabel: null,
      error: null,
    });
    assert.equal(text.ok, false);
    assert.match(text.summary, /止めていません/);
  });

  it("reports when returning to active finds no subscription", () => {
    const text = describeBillingSync({
      action: "resume",
      updated: 0,
      already: 0,
      needsNewLink: 0,
      missing: true,
      periodEndLabel: null,
      error: null,
    });
    assert.equal(text.ok, false);
    assert.match(text.summary, /再開していません/);
  });

  it("asks for a new payment link when a canceled plan is turned back on", () => {
    const text = describeBillingSync({
      action: "resume",
      updated: 0,
      already: 0,
      needsNewLink: 1,
      missing: false,
      periodEndLabel: null,
      error: null,
    });
    assert.equal(text.ok, false);
    assert.match(text.summary, /新しい決済リンク/);
  });
});

describe("membershipBillingReportText", () => {
  it("tells the test account whether the link worked", () => {
    const ok = membershipBillingReportText({
      ok: true,
      memberCode: "SAK071",
      memberName: "福島",
      storeName: "桜木町",
      status: "withdrawn",
      summary: "今後の請求を止めました",
    });
    assert.match(ok, /連動しました/);
    assert.match(ok, /桜木町/);
    assert.match(ok, /福島（SAK071）/);
    assert.match(ok, /今後の請求を止めました/);

    const failed = membershipBillingReportText({
      ok: false,
      memberCode: "SAK071",
      memberName: "福島",
      storeName: "桜木町",
      status: "hiatus",
      summary: "継続課金が見つからなかったので、請求は止めていません",
    });
    assert.match(failed, /連動できませんでした/);
    assert.match(failed, /休会/);
  });
});

describe("tokyoDateLabel", () => {
  it("formats the period end in Tokyo", () => {
    assert.equal(tokyoDateLabel(Date.parse("2026-12-17T00:00:00+09:00") / 1000), "12月17日");
  });
});
