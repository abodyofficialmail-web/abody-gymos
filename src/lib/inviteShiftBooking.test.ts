import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inviteSlotCapacity, isInviteSlotAvailable } from "./bookingStoreCapacity.ts";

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

describe("invite-only second booth", () => {
  const capacity = inviteSlotCapacity({
    storeName: "新宿",
    shiftDate: "2026-12-20",
    startAt: "2026-12-20T07:00:00.000Z",
    endAt: "2026-12-20T07:30:00.000Z",
    bookingVisibility: "invite",
  });

  it("adds one invite-only slot on top of the usual Shinjuku slot", () => {
    assert.equal(capacity, 2);
  });

  it("allows booking alongside an existing main-booth reservation", () => {
    assert.equal(
      isInviteSlotAvailable({
        bookingVisibility: "invite",
        totalBooked: 1,
        trainerBooked: 0,
        capacity,
      }),
      true
    );
  });

  it("closes once the invite trainer is booked, even if the main booth is empty", () => {
    assert.equal(
      isInviteSlotAvailable({
        bookingVisibility: "invite",
        totalBooked: 1,
        trainerBooked: 1,
        capacity,
      }),
      false
    );
  });

  it("closes when both booths are booked", () => {
    assert.equal(
      isInviteSlotAvailable({
        bookingVisibility: "invite",
        totalBooked: 2,
        trainerBooked: 0,
        capacity,
      }),
      false
    );
  });
});
