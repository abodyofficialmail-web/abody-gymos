import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { effectiveBookingCapacity, trialBoothCapacity } from "./bookingStoreCapacity.ts";

describe("member booking capacity", () => {
  it("follows the trainers on shift", () => {
    assert.equal(effectiveBookingCapacity({ storeName: "上野", trainerCount: 1 }), 1);
    assert.equal(effectiveBookingCapacity({ storeName: "桜木町店", trainerCount: 1 }), 1);
    assert.equal(effectiveBookingCapacity({ storeName: "恵比寿", trainerCount: 2 }), 2);
    assert.equal(effectiveBookingCapacity({ storeName: "福岡", trainerCount: 1 }), 1);
  });

  it("keeps Shinjuku at one slot even with two trainers", () => {
    assert.equal(effectiveBookingCapacity({ storeName: "新宿", trainerCount: 2 }), 1);
  });

  it("closes a store with nobody on shift", () => {
    assert.equal(effectiveBookingCapacity({ storeName: "上野", trainerCount: 0 }), 0);
  });
});

describe("trial booth capacity", () => {
  it("keeps Shinjuku and Ebisu at one booth", () => {
    assert.equal(trialBoothCapacity({ storeName: "新宿", trainerCount: 2 }), 1);
    assert.equal(trialBoothCapacity({ storeName: "恵比寿", trainerCount: 2 }), 1);
  });

  it("keeps a second booth at Ueno and Sakuragicho", () => {
    assert.equal(trialBoothCapacity({ storeName: "上野", trainerCount: 1 }), 2);
    assert.equal(trialBoothCapacity({ storeName: "桜木町店", trainerCount: 1 }), 2);
  });

  it("follows the shift count at other stores", () => {
    assert.equal(trialBoothCapacity({ storeName: "福岡", trainerCount: 1 }), 1);
    assert.equal(trialBoothCapacity({ storeName: "上野", trainerCount: 0 }), 0);
  });
});
