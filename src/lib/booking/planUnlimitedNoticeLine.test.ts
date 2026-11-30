import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  PLAN_UNLIMITED_NOTICE_END_ISO,
  PLAN_UNLIMITED_NOTICE_MESSAGE,
  PLAN_UNLIMITED_NOTICE_START_ISO,
  isPlanUnlimitedNoticeMember,
  planUnlimitedNoticeWindow,
  selectPlanUnlimitedNoticeMembers,
} from "./planUnlimitedNoticeAudience.ts";

const base = {
  id: "m1",
  member_code: "EBI001",
  name: "山田",
  display_name: null,
  membership_status: "active",
  is_active: true,
  membership_plan: "unlimited_30",
};

describe("plan unlimited notice line", () => {
  it("keeps the requested announcement verbatim", () => {
    const src = readFileSync(new URL("./planUnlimitedNoticeAudience.ts", import.meta.url), "utf8");
    assert.ok(src.includes(PLAN_UNLIMITED_NOTICE_MESSAGE));
    assert.match(PLAN_UNLIMITED_NOTICE_MESSAGE, /12月1日（火）午前0時/);
    assert.match(PLAN_UNLIMITED_NOTICE_MESSAGE, /月4回プラン契約者様は除きます/);
  });

  it("opens from 18:00 through 21:59 JST on 2026-11-30", () => {
    assert.equal(planUnlimitedNoticeWindow(new Date("2026-11-30T17:59:59+09:00")), "before");
    assert.equal(planUnlimitedNoticeWindow(new Date(PLAN_UNLIMITED_NOTICE_START_ISO)), "open");
    assert.equal(planUnlimitedNoticeWindow(new Date("2026-11-30T21:59:59+09:00")), "open");
    assert.equal(planUnlimitedNoticeWindow(new Date(PLAN_UNLIMITED_NOTICE_END_ISO)), "after");
    assert.equal(planUnlimitedNoticeWindow(new Date("2026-12-01T00:00:00+09:00")), "after");
    assert.equal(planUnlimitedNoticeWindow(new Date(Number.NaN)), "before");
  });

  it("sends to unlimited, monthly 10, and monthly 20, including hiatus", () => {
    for (const plan of ["unlimited_30", "session_60", "monthly_10", "monthly_20"]) {
      assert.equal(isPlanUnlimitedNoticeMember({ ...base, membership_plan: plan }), true, plan);
    }
    assert.equal(
      isPlanUnlimitedNoticeMember({ ...base, membership_status: "hiatus", membership_plan: "monthly_10" }),
      true
    );
  });

  it("skips withdrawn members, monthly 4, and plans that are not moving to unlimited", () => {
    assert.equal(isPlanUnlimitedNoticeMember({ ...base, membership_status: "withdrawn", is_active: false }), false);
    assert.equal(isPlanUnlimitedNoticeMember({ ...base, membership_plan: "monthly_4" }), false);
    assert.equal(isPlanUnlimitedNoticeMember({ ...base, membership_plan: "monthly_8" }), false);
    assert.equal(isPlanUnlimitedNoticeMember({ ...base, membership_plan: "ticket" }), false);
    assert.equal(isPlanUnlimitedNoticeMember({ ...base, membership_plan: "this_month_10" }), false);
    assert.equal(isPlanUnlimitedNoticeMember({ ...base, membership_plan: null }), false);
    assert.equal(isPlanUnlimitedNoticeMember({ ...base, name: "テスト太郎" }), false);
    assert.equal(isPlanUnlimitedNoticeMember({ ...base, member_code: "MPS001" }), false);
  });

  it("does not send twice", () => {
    const selected = selectPlanUnlimitedNoticeMembers([base, { ...base, id: "m2", member_code: "UEN001" }], new Set(["m1"]));
    assert.deepEqual(selected.map((member) => member.id), ["m2"]);
  });

  it("is scheduled at 18:00–21:00 JST on 2026-11-30", () => {
    const vercel = readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8");
    const route = readFileSync(new URL("../../app/api/cron/plan-unlimited-notice-line/route.ts", import.meta.url), "utf8");
    assert.match(vercel, /\/api\/cron\/plan-unlimited-notice-line/);
    assert.match(vercel, /0 9-12 30 11 \*/);
    assert.match(route, /planUnlimitedNoticeWindow/);
    assert.match(route, /dry/);
  });
});
