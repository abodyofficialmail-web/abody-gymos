import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inviteSlotCapacity } from "./bookingStoreCapacity.ts";

describe("invite slot capacity", () => {
  it("allows one extra person at Shinjuku on 2026-12-07 from 20:00 to 22:00", () => {
    assert.equal(
      inviteSlotCapacity({
        storeName: "新宿",
        shiftDate: "2026-12-07",
        startAt: "2026-12-07T11:00:00.000Z",
        endAt: "2026-12-07T11:30:00.000Z",
      }),
      2
    );
    assert.equal(
      inviteSlotCapacity({
        storeName: "新宿",
        shiftDate: "2026-12-07",
        startAt: "2026-12-07T12:30:00.000Z",
        endAt: "2026-12-07T13:00:00.000Z",
      }),
      2
    );
  });

  it("keeps Shinjuku at one person outside that window", () => {
    assert.equal(
      inviteSlotCapacity({
        storeName: "新宿",
        shiftDate: "2026-12-07",
        startAt: "2026-12-07T10:30:00.000Z",
        endAt: "2026-12-07T11:00:00.000Z",
      }),
      1
    );
    assert.equal(
      inviteSlotCapacity({
        storeName: "新宿",
        shiftDate: "2026-12-08",
        startAt: "2026-12-08T11:00:00.000Z",
        endAt: "2026-12-08T11:30:00.000Z",
      }),
      1
    );
    assert.equal(
      inviteSlotCapacity({
        storeName: "上野",
        shiftDate: "2026-12-07",
        startAt: "2026-12-07T11:00:00.000Z",
        endAt: "2026-12-07T11:30:00.000Z",
      }),
      1
    );
  });
});
