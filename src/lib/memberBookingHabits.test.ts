import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { summarizeMemberBookingHabits } from "./memberBookingHabits.ts";

const now = "2026-11-30T03:00:00.000Z"; // 12:00 JST

describe("summarizeMemberBookingHabits", () => {
  it("rates same-day cancels against finished bookings and ranks start times", () => {
    const summary = summarizeMemberBookingHabits(
      [
        { start_at: "2026-11-02T03:00:00.000Z", status: "confirmed" },
        { start_at: "2026-11-09T03:00:00.000Z", status: "confirmed" },
        { start_at: "2026-11-16T11:00:00.000Z", status: "confirmed" },
        { start_at: "2026-11-20T03:00:00.000Z", status: "cancelled", updated_at: "2026-11-01T00:00:00.000Z" },
        {
          start_at: "2026-11-24T03:00:00.000Z",
          status: "cancelled",
          notes: "karte_consumed_cancel=same_day",
        },
        { start_at: "2026-11-30T11:00:00.000Z", status: "confirmed" },
      ],
      now
    );
    assert.equal(summary.settled, 5);
    assert.equal(summary.sameDay, 1);
    assert.equal(summary.sameDayRate, 20);
    assert.deepEqual(
      summary.slots.map((slot) => slot.time),
      ["12:00", "20:00"]
    );
    assert.equal(summary.slots[0].count, 4);
  });

  it("returns no rate when every booking is still ahead", () => {
    const summary = summarizeMemberBookingHabits(
      [{ start_at: "2026-12-01T03:00:00.000Z", status: "confirmed" }],
      now
    );
    assert.equal(summary.settled, 0);
    assert.equal(summary.sameDayRate, null);
    assert.equal(summary.slots[0].time, "12:00");
  });
});
