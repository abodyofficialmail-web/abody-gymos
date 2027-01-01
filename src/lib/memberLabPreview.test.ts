import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isMemberLabPreview, normalizeMemberCode } from "./memberLabPreview.ts";

describe("isMemberLabPreview", () => {
  it("opens the new mypage for gym members", () => {
    assert.equal(isMemberLabPreview("SAK004"), true);
    assert.equal(isMemberLabPreview("ebi020"), true);
    assert.equal(isMemberLabPreview("ＵＥＮ０５４"), true);
  });

  it("keeps meal-personal standalone accounts on the classic page", () => {
    assert.equal(isMemberLabPreview("MPS001"), false);
    assert.equal(isMemberLabPreview(""), false);
    assert.equal(isMemberLabPreview(null), false);
  });
});

describe("normalizeMemberCode", () => {
  it("normalizes width, case, and separators", () => {
    assert.equal(normalizeMemberCode(" sak-004 "), "SAK004");
  });
});
