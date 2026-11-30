import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changeLogMark, consumedCancelMark, reservationMark } from "./reservationAppearance.ts";

const now = "2026-11-30T03:00:00.000Z";

describe("reservationMark", () => {
  it("keeps a future booking and a finished visit apart from cancels", () => {
    assert.equal(reservationMark({ status: "confirmed", start_at: "2026-11-30T11:00:00.000Z" }, now), "upcoming");
    assert.equal(reservationMark({ status: "confirmed", start_at: "2026-11-28T00:00:00.000Z" }, now), "visited");
  });

  it("colors an advance cancel, a same-day cancel, and a no-show differently", () => {
    assert.equal(
      reservationMark({
        status: "cancelled",
        start_at: "2026-11-21T04:30:00.000Z",
        updated_at: "2026-11-18T03:00:00.000Z",
      }),
      "cancel"
    );
    assert.equal(
      reservationMark({
        status: "cancelled",
        start_at: "2026-11-24T11:30:00.000Z",
        notes: "karte_consumed_cancel=same_day",
      }),
      "same_day"
    );
    assert.equal(
      reservationMark({
        status: "cancelled",
        start_at: "2026-11-24T11:30:00.000Z",
        notes: "same_day_cancel=no_show",
      }),
      "no_show"
    );
  });

  it("treats a same-day status change without a note as a same-day cancel", () => {
    assert.equal(
      reservationMark({
        status: "cancelled",
        start_at: "2026-11-24T11:30:00.000Z",
        updated_at: "2026-11-24T02:00:00.000Z",
      }),
      "same_day"
    );
  });
});

describe("changeLogMark", () => {
  it("marks a cancel made on the session day", () => {
    assert.equal(
      changeLogMark({
        action: "cancel",
        created_at: "2026-11-24T02:00:00.000Z",
        before_start_at: "2026-11-24T11:30:00.000Z",
      }),
      "same_day"
    );
    assert.equal(
      changeLogMark({
        action: "cancel",
        created_at: "2026-11-18T03:00:00.000Z",
        before_start_at: "2026-11-24T11:30:00.000Z",
      }),
      "cancel"
    );
  });
});

describe("consumedCancelMark", () => {
  it("reads the reason written on the karte", () => {
    assert.equal(consumedCancelMark({ content: "【予約消化】\n当日キャンセルのため", note_kind: "consumed_cancel" }), "same_day");
    assert.equal(consumedCancelMark({ content: "【予約消化】\n未来店のため", note_kind: "consumed_cancel" }), "no_show");
    assert.equal(consumedCancelMark({ content: "【本日のトレーニング内容】" }), null);
  });
});
