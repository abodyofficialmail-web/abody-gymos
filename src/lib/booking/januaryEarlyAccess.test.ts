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

  it("keeps the early list to the remaining named members", () => {
    assert.equal(JANUARY_EARLY_ACCESS_CODES.length, 61);
    assert.equal(new Set(JANUARY_EARLY_ACCESS_CODES).size, 61);
    assert.equal(isJanuaryEarlyAccessCode("UEN066"), true);
    assert.equal(isJanuaryEarlyAccessCode("UEN001"), true);
    assert.equal(isJanuaryEarlyAccessCode("EBI027"), false);
    assert.equal(isJanuaryEarlyAccessCode("EBI031"), false);
    assert.equal(isJanuaryEarlyAccessCode("SAK053"), false);
    assert.equal(isJanuaryEarlyAccessCode("UEN014"), false);
    assert.equal(isJanuaryEarlyAccessCode("UEN027"), false);
    assert.equal(isJanuaryEarlyAccessCode("UEN050"), false);
    assert.equal(isJanuaryEarlyAccessCode("FUK001"), false);
    assert.equal(isJanuaryEarlyAccessCode("FUK006"), false);
    assert.equal(isJanuaryEarlyAccessCode("FUK007"), false);
    assert.equal(isJanuaryEarlyAccessCode("FUK009"), false);
    assert.equal(isJanuaryEarlyAccessCode("FUK010"), false);
    assert.equal(isJanuaryBookingMonth("2027-01-04"), true);
    assert.equal(isJanuaryBookingMonth("2026-12-31"), false);
    assert.equal(isTokyoJanuaryStore("新宿"), true);
    assert.equal(isTokyoJanuaryStore("福岡"), false);
  });
});
