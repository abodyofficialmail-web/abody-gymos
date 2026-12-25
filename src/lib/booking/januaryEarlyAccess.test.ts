import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  JANUARY_EARLY_ACCESS_CODES,
  JANUARY_EARLY_AT_ISO,
  JANUARY_PUBLIC_AT_ISO,
  isJanuaryBookingMonth,
  isJanuaryEarlyAccessCode,
  isTokyoJanuaryStore,
  januaryBookingPhase,
} from "./januaryEarlyAccess.ts";

describe("january booking release", () => {
  it("opens to the listed members at 12:30 on 2026-12-25 and to everyone at 12:00 on 2026-12-27", () => {
    assert.equal(januaryBookingPhase(new Date("2026-12-25T12:29:59+09:00")), "hidden");
    assert.equal(januaryBookingPhase(new Date(JANUARY_EARLY_AT_ISO)), "early");
    assert.equal(januaryBookingPhase(new Date("2026-12-27T11:59:59+09:00")), "early");
    assert.equal(januaryBookingPhase(new Date(JANUARY_PUBLIC_AT_ISO)), "public");
    assert.equal(januaryBookingPhase(new Date(Number.NaN)), "hidden");
  });

  it("keeps the early list to the named members, including the five Fukuoka members", () => {
    assert.equal(JANUARY_EARLY_ACCESS_CODES.length, 72);
    assert.equal(new Set(JANUARY_EARLY_ACCESS_CODES).size, 72);
    assert.equal(isJanuaryEarlyAccessCode("EBI027"), true);
    assert.equal(isJanuaryEarlyAccessCode("UEN066"), true);
    assert.equal(isJanuaryEarlyAccessCode("FUK001"), true);
    assert.equal(isJanuaryEarlyAccessCode("FUK006"), true);
    assert.equal(isJanuaryEarlyAccessCode("FUK007"), true);
    assert.equal(isJanuaryEarlyAccessCode("FUK009"), true);
    assert.equal(isJanuaryEarlyAccessCode("FUK010"), true);
    assert.equal(isJanuaryEarlyAccessCode("FUK008"), false);
    assert.equal(isJanuaryBookingMonth("2027-01-04"), true);
    assert.equal(isJanuaryBookingMonth("2026-12-31"), false);
    assert.equal(isTokyoJanuaryStore("新宿"), true);
    assert.equal(isTokyoJanuaryStore("福岡"), false);
  });
});
