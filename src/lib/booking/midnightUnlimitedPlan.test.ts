import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  MIDNIGHT_UNLIMITED_END_ISO,
  MIDNIGHT_UNLIMITED_START_ISO,
  midnightUnlimitedPlan,
  midnightUnlimitedWindow,
  selectMidnightUnlimitedChanges,
} from "./midnightUnlimitedPlan.ts";

const base = {
  id: "m1",
  member_code: "EBI001",
  name: "山田",
  membership_status: "active",
  is_active: true,
  membership_plan: "monthly_10",
};

describe("midnight unlimited plan", () => {
  it("opens from 00:00 through 02:59 JST on 2026-12-01", () => {
    assert.equal(midnightUnlimitedWindow(new Date("2026-11-30T23:59:59+09:00")), "before");
    assert.equal(midnightUnlimitedWindow(new Date(MIDNIGHT_UNLIMITED_START_ISO)), "open");
    assert.equal(midnightUnlimitedWindow(new Date("2026-12-01T02:59:59+09:00")), "open");
    assert.equal(midnightUnlimitedWindow(new Date(MIDNIGHT_UNLIMITED_END_ISO)), "after");
    assert.equal(midnightUnlimitedWindow(new Date(Number.NaN)), "before");
  });

  it("moves monthly 10 to 30-minute unlimited and monthly 20 to 60-minute unlimited", () => {
    assert.equal(midnightUnlimitedPlan(base), "unlimited_30");
    assert.equal(midnightUnlimitedPlan({ ...base, membership_plan: "monthly_20" }), "session_60");
    assert.equal(midnightUnlimitedPlan({ ...base, membership_status: "hiatus", membership_plan: "monthly_10" }), "unlimited_30");
  });

  it("leaves monthly 4, current unlimited plans, and withdrawn members", () => {
    assert.equal(midnightUnlimitedPlan({ ...base, membership_plan: "monthly_4" }), null);
    assert.equal(midnightUnlimitedPlan({ ...base, membership_plan: "unlimited_30" }), null);
    assert.equal(midnightUnlimitedPlan({ ...base, membership_plan: "session_60" }), null);
    assert.equal(midnightUnlimitedPlan({ ...base, membership_plan: null }), null);
    assert.equal(midnightUnlimitedPlan({ ...base, membership_status: "withdrawn", is_active: false }), null);
    const selected = selectMidnightUnlimitedChanges([
      base,
      { ...base, id: "m2", member_code: "SHI006", membership_plan: "monthly_20" },
      { ...base, id: "m3", member_code: "SAK008", membership_plan: "monthly_4" },
      { ...base, id: "m4", member_code: "SAK002", membership_status: "withdrawn", is_active: false },
    ]);
    assert.deepEqual(
      selected.map((member) => [member.member_code, member.nextPlan]),
      [
        ["EBI001", "unlimited_30"],
        ["SHI006", "session_60"],
      ]
    );
  });

  it("is scheduled at 00:00–02:00 JST on 2026-12-01", () => {
    const vercel = readFileSync(new URL("../../../vercel.json", import.meta.url), "utf8");
    const route = readFileSync(new URL("../../app/api/cron/midnight-unlimited-plan/route.ts", import.meta.url), "utf8");
    assert.match(vercel, /\/api\/cron\/midnight-unlimited-plan/);
    assert.match(vercel, /0 15-17 30 11 \*/);
    assert.match(route, /midnightUnlimitedWindow/);
  });
});
