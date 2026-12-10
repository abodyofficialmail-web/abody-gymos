import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatWeeklyLowVisitReport,
  isWeeklyLowVisitMember,
  joinMonthKey,
  monthlySessionCap,
  weeklyVisitDispatchKey,
  weeklyVisitRoundForDay,
  type WeeklyLowVisitReport,
} from "./weeklyLowVisitReport.ts";

describe("weekly low visit report", () => {
  it("uses the 8th, 15th, and 22nd as the three rounds", () => {
    assert.deepEqual(weeklyVisitRoundForDay(8), { round: 1, day: 8, maxSessions: 2 });
    assert.deepEqual(weeklyVisitRoundForDay(15), { round: 2, day: 15, maxSessions: 5 });
    assert.deepEqual(weeklyVisitRoundForDay(22), { round: 3, day: 22, maxSessions: 7 });
    assert.equal(weeklyVisitRoundForDay(7), null);
    assert.equal(weeklyVisitRoundForDay(23), null);
  });

  it("keeps active members under the round threshold and drops capped plans", () => {
    const base = {
      membershipStatus: "active",
      memberCode: "UEN010",
      joinedMonthKey: "2026-11",
      reportMonthKey: "2026-12",
      monthlyMax: null,
      maxSessions: 2,
    };
    assert.equal(isWeeklyLowVisitMember({ ...base, finished: 2 }), true);
    assert.equal(isWeeklyLowVisitMember({ ...base, finished: 3 }), false);
    assert.equal(isWeeklyLowVisitMember({ ...base, membershipStatus: "hiatus", finished: 0 }), false);
    assert.equal(isWeeklyLowVisitMember({ ...base, memberCode: "EBI020", finished: 0 }), false);
    assert.equal(isWeeklyLowVisitMember({ ...base, memberCode: "YUT001", finished: 0 }), false);
    assert.equal(isWeeklyLowVisitMember({ ...base, memberCode: "MPS001", finished: 0 }), false);
    assert.equal(isWeeklyLowVisitMember({ ...base, joinedMonthKey: "2026-12", finished: 0 }), false);
    assert.equal(isWeeklyLowVisitMember({ ...base, finished: 4, monthlyMax: 4, maxSessions: 5 }), false);
    assert.equal(isWeeklyLowVisitMember({ ...base, finished: 3, monthlyMax: 4, maxSessions: 5 }), true);
  });

  it("reads the monthly cap from the current plan, then the old plan", () => {
    assert.equal(monthlySessionCap("monthly_4", null), 4);
    assert.equal(monthlySessionCap("monthly_10", "4"), 10);
    assert.equal(monthlySessionCap(null, "8"), 8);
    assert.equal(monthlySessionCap("unlimited_30", null), null);
    assert.equal(joinMonthKey("2026-12-02T15:00:00.000Z", "2026-01-01T00:00:00.000Z"), "2026-12");
  });

  it("lists members with no upcoming booking first and includes a message to copy", () => {
    const report: WeeklyLowVisitReport = {
      monthKey: "2026-12",
      monthLabel: "12月",
      asOfLabel: "12/8",
      round: { round: 1, day: 8, maxSessions: 2 },
      stores: [
        {
          name: "上野",
          members: [
            {
              memberCode: "UEN001",
              name: "山田",
              store: "上野",
              finished: 1,
              upcoming: 2,
              hasLine: false,
              planNote: "月4回",
            },
            {
              memberCode: "UEN002",
              name: "佐藤",
              store: "上野",
              finished: 0,
              upcoming: 0,
              hasLine: true,
              planNote: null,
            },
          ],
        },
        { name: "福岡", members: [] },
      ],
    };
    const text = formatWeeklyLowVisitReport(report);
    assert.match(text, /【12月 来店フォロー 1周目】12\/8時点/);
    assert.match(text, /対象 2人（予約なし 1人）/);
    const ueno = text.slice(text.indexOf("━━ 上野 ━━"), text.indexOf("━━ 福岡 ━━"));
    assert.ok(ueno.indexOf("UEN002") < ueno.indexOf("UEN001"));
    assert.match(ueno, /UEN001 山田 1回・予約あと2 月4回 LINEなし/);
    assert.match(text, /━━ 福岡 ━━\n該当なし/);
    assert.match(text, /【会員に送る文面】/);
    assert.match(text, /12月のセッションがまだ少ないので/);
    assert.equal(weeklyVisitDispatchKey("2026-12", 1), "2026-12-r1");
  });

  it("mentions the automatic follow-up only on the second round", () => {
    const report: WeeklyLowVisitReport = {
      monthKey: "2026-12",
      monthLabel: "12月",
      asOfLabel: "12/15",
      round: { round: 2, day: 15, maxSessions: 5 },
      stores: [],
    };
    assert.match(formatWeeklyLowVisitReport(report), /10時に案内LINEが自動で届きます/);
  });
});
