import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildLabExerciseRecords,
  buildLabInsight,
  buildPartInsight,
  summarizeLabPartDetails,
  summarizeLabParts,
  sumAttendedSessionMinutes,
} from "./memberLabActivity.ts";

const bench = (date: string, kg: number) => ({
  date,
  content: `【本日のトレーニング内容】\n部位: 胸\n■ ベンチプレス\n  ${kg}kg×10回`,
});

describe("buildLabExerciseRecords", () => {
  it("separates the first record from a best updated this month", () => {
    const records = buildLabExerciseRecords(
      [bench("2026-10-02", 30), bench("2026-11-12", 40), bench("2026-12-08", 50)],
      "2026-12"
    );
    assert.equal(records.length, 1);
    const row = records[0];
    assert.equal(row?.name, "ベンチプレス");
    assert.equal(row?.firstKg, 30);
    assert.equal(row?.latestKg, 50);
    assert.equal(row?.bestKg, 50);
    assert.equal(row?.priorBestKg, 40);
    assert.equal(row?.prevMonthMaxKg, 40);
    assert.equal(row?.updatedThisMonth, true);
    assert.equal(row?.growthKg, 20);
    assert.equal(row?.growthPct, 66.7);
    assert.equal(row?.trainedThisMonth, true);
  });

  it("does not call the first recorded weight a personal best update", () => {
    const records = buildLabExerciseRecords([bench("2026-12-03", 40)], "2026-12");
    assert.equal(records[0]?.updatedThisMonth, false);
    assert.equal(records[0]?.growthKg, 0);
  });
});

describe("sumAttendedSessionMinutes", () => {
  it("adds only sessions that already started this month", () => {
    const minutes = sumAttendedSessionMinutes(
      [
        { start_at: "2026-12-01T01:00:00.000Z", end_at: "2026-12-01T01:30:00.000Z", status: "confirmed" },
        { start_at: "2026-12-20T01:00:00.000Z", end_at: "2026-12-20T02:00:00.000Z", status: "confirmed" },
        { start_at: "2026-12-02T01:00:00.000Z", end_at: "2026-12-02T01:30:00.000Z", status: "cancelled" },
      ],
      "2026-12",
      "2026-12-10T03:00:00.000Z"
    );
    assert.equal(minutes, 30);
  });
});

describe("summarizeLabParts", () => {
  it("counts a hip thrust as glutes in addition to the written part", () => {
    const summary = summarizeLabParts(
      [
        {
          date: "2026-12-08",
          content: "【本日のトレーニング内容】\n部位: 脚\n■ ヒップスラスト\n  40kg×8回",
        },
      ],
      "2026-12-10T03:00:00.000Z"
    );
    const month = Object.fromEntries(summary.thisMonth.map((row) => [row.part, row.count]));
    assert.equal(month["脚"], 1);
    assert.equal(month["お尻"], 1);
  });

  it("counts the body part written on the karte", () => {
    const summary = summarizeLabParts(
      [bench("2026-12-08", 50), { date: "2026-12-09", content: "【本日のトレーニング内容】\n部位: 背中 / 脚" }],
      "2026-12-10T03:00:00.000Z"
    );
    const month = Object.fromEntries(summary.thisMonth.map((row) => [row.part, row.count]));
    assert.equal(month["胸"], 1);
    assert.equal(month["背中"], 1);
    assert.equal(month["脚"], 1);
    assert.equal(month["肩"], 0);
  });

  it("counts the same part once when two notes share a day", () => {
    const summary = summarizeLabParts(
      [bench("2026-12-08", 40), bench("2026-12-08", 50)],
      "2026-12-10T03:00:00.000Z"
    );
    const month = Object.fromEntries(summary.thisMonth.map((row) => [row.part, row.count]));
    assert.equal(month["胸"], 1);
  });
});

describe("summarizeLabPartDetails", () => {
  it("counts the same part once on one day and keeps hip thrust on legs and glutes", () => {
    const summary = summarizeLabPartDetails(
      [
        bench("2026-12-08", 40),
        bench("2026-12-08", 50),
        {
          date: "2026-12-09",
          content: "【本日のトレーニング内容】\n部位: 脚\n■ ヒップスラスト\n  40kg×8回",
        },
      ],
      "2026-12-10T03:00:00.000Z"
    );
    const chest = summary.thisMonth.parts.find((row) => row.part === "胸");
    const legs = summary.thisMonth.parts.find((row) => row.part === "脚");
    const glutes = summary.thisMonth.parts.find((row) => row.part === "お尻");
    assert.equal(chest?.count, 1);
    assert.equal(chest?.exercises[0]?.name, "ベンチプレス");
    assert.equal(chest?.exercises[0]?.count, 1);
    assert.equal(legs?.count, 1);
    assert.equal(glutes?.count, 1);
    assert.equal(glutes?.exercises[0]?.name, "ヒップスラスト");
  });

  it("keeps unclassified exercises separate from parts with zero sessions", () => {
    const summary = summarizeLabPartDetails(
      [
        {
          date: "2026-12-08",
          content: "【本日のトレーニング内容】\n■ オリジナル種目\n  20kg×10回",
        },
      ],
      "2026-12-10T03:00:00.000Z"
    );
    const shoulder = summary.thisMonth.parts.find((row) => row.part === "肩");
    assert.equal(shoulder?.count, 0);
    assert.equal(summary.thisMonth.unclassified[0]?.name, "オリジナル種目");
    assert.equal(summary.thisMonth.recorded, true);
    assert.match(buildPartInsight(summary.thisMonth) ?? "", /未分類/);
  });
});

describe("buildLabInsight", () => {
  it("mentions a real personal best and stays quiet when there is no record", () => {
    const records = buildLabExerciseRecords(
      [bench("2026-11-01", 40), bench("2026-12-08", 50)],
      "2026-12"
    );
    assert.match(buildLabInsight(records, 2) ?? "", /ベンチプレスは今月50kgまで伸び/);
    assert.equal(buildLabInsight([], 0), null);
  });
});
