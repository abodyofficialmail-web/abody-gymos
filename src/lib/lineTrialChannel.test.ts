import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countsAsMemberLineFollow, isTrialLineChannelKey } from "./lineTrialChannel.ts";

describe("体験用LINEチャネル", () => {
  it("上野の体験用だけを体験用と判定する", () => {
    assert.equal(isTrialLineChannelKey("trial_ueno"), true);
    assert.equal(isTrialLineChannelKey("ueno"), false);
    assert.equal(isTrialLineChannelKey("default"), false);
  });

  it("会員の追加数から体験用の追加を外す", () => {
    assert.equal(countsAsMemberLineFollow("ueno"), true);
    assert.equal(countsAsMemberLineFollow("trial_ueno"), false);
  });
});
