import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countAttendedVisits, isTrainingVisitNote, listAttendedVisitDates } from "./attendedVisit.ts";

const now = "2026-11-30T03:00:00.000Z"; // 11/30 12:00 JST

describe("isTrainingVisitNote", () => {
  it("counts a training karte and skips a consumed cancel", () => {
    assert.equal(isTrainingVisitNote({ content: "【本日のトレーニング内容】 部位: 胸" }), true);
    assert.equal(isTrainingVisitNote({ content: "【予約消化】\n未来店", note_kind: "consumed_cancel" }), false);
    assert.equal(isTrainingVisitNote({ content: "【目標ヒアリング 2026-08-04】" }), false);
  });
});

describe("countAttendedVisits", () => {
  it("counts a started reservation and a karte whose reservation was cancelled", () => {
    const count = countAttendedVisits({
      monthKey: "2026-11",
      nowIso: now,
      reservations: [
        { start_at: "2026-11-28T00:00:00.000Z", status: "confirmed" },
        { start_at: "2026-11-30T11:00:00.000Z", status: "confirmed" },
      ],
      notes: [
        { date: "2026-11-28", content: "【本日のトレーニング内容】" },
        { date: "2026-11-07", content: "【本日のトレーニング内容】" },
        { date: "2026-11-07", content: "【本日のトレーニング内容】" },
      ],
    });
    assert.equal(count, 2);
  });

  it("does not add a karte when that day already has a started reservation", () => {
    const count = countAttendedVisits({
      monthKey: "2026-11",
      nowIso: now,
      reservations: [{ start_at: "2026-11-07T02:30:00.000Z", status: "confirmed" }],
      notes: [
        { date: "2026-11-07", content: "【本日のトレーニング内容】" },
        { date: "2026-11-07", content: "【本日のトレーニング内容】" },
      ],
    });
    assert.equal(count, 1);
  });
});

describe("listAttendedVisitDates", () => {
  it("marks started days and a karte day, and skips a future reservation", () => {
    const dates = listAttendedVisitDates({
      fromYmd: "2026-11-23",
      toYmd: "2026-11-29",
      nowIso: "2026-11-26T03:00:00.000Z",
      reservations: [
        { start_at: "2026-11-24T02:00:00.000Z", status: "confirmed" },
        { start_at: "2026-11-28T02:00:00.000Z", status: "confirmed" },
      ],
      notes: [{ date: "2026-11-26", content: "【本日のトレーニング内容】" }],
    });
    assert.deepEqual(dates, ["2026-11-24", "2026-11-26"]);
  });
});
