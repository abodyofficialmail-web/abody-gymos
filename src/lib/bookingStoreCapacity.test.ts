import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { effectiveBookingCapacity } from "./bookingStoreCapacity.ts";

describe("store booth capacity", () => {
  it("keeps Shinjuku and Ebisu at one booth", () => {
    assert.equal(effectiveBookingCapacity({ storeName: "新宿", trainerCount: 2 }), 1);
    assert.equal(effectiveBookingCapacity({ storeName: "恵比寿", trainerCount: 2 }), 1);
  });

  it("keeps Ueno and Sakuragicho at two booths", () => {
    assert.equal(effectiveBookingCapacity({ storeName: "上野", trainerCount: 1 }), 2);
    assert.equal(effectiveBookingCapacity({ storeName: "桜木町店", trainerCount: 1 }), 2);
  });

  it("follows the shift count at other stores", () => {
    assert.equal(effectiveBookingCapacity({ storeName: "福岡", trainerCount: 1 }), 1);
    assert.equal(effectiveBookingCapacity({ storeName: "上野", trainerCount: 0 }), 0);
  });
});
