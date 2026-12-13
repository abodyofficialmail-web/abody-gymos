import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shiftWindowCoversSlot, trainerIdsInShiftWindow, trainerIdsOnShiftForSlot } from "./onShiftTrainers.ts";

describe("shift window for trial offers", () => {
  const shift = { id: "s1", trainer_id: "yuto", start_local: "09:00", end_local: "17:00", is_break: false };
  const breaks = new Map([["s1", [{ start_time: "11:00", end_time: "11:30" }, { start_time: "15:00", end_time: "15:30" }]]]);

  it("keeps a slot inside the shift even when it overlaps a break", () => {
    assert.equal(
      shiftWindowCoversSlot({ shifts: [shift], slotStartMin: 10 * 60 + 30, slotEndMin: 11 * 60 + 30 }),
      true
    );
    assert.equal(
      trainerIdsOnShiftForSlot({
        shifts: [shift],
        breaksByShiftId: breaks,
        slotStartMin: 10 * 60 + 30,
        slotEndMin: 11 * 60 + 30,
      }).length,
      0
    );
  });

  it("keeps the trainer inside the shift window during a break", () => {
    assert.deepEqual(
      trainerIdsInShiftWindow({ shifts: [shift], slotStartMin: 10 * 60 + 30, slotEndMin: 11 * 60 + 30 }),
      ["yuto"]
    );
  });

  it("rejects a slot outside the shift", () => {
    assert.equal(
      shiftWindowCoversSlot({ shifts: [shift], slotStartMin: 20 * 60, slotEndMin: 21 * 60 }),
      false
    );
  });
});
