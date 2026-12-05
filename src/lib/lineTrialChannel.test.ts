import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countsAsMemberLineFollow,
  isTrialLineChannelKey,
  trialChannelKeyFromNotes,
  trialLineSourceTag,
} from "./lineTrialChannel.ts";

describe("体験用LINEチャネル", () => {
  it("体験用アカウントだけを体験用と判定する", () => {
    for (const key of ["trial_ebisu", "trial_ueno", "trial_sakuragicho", "trial_shinjuku", "trial_fukuoka"]) {
      assert.equal(isTrialLineChannelKey(key), true);
      assert.equal(countsAsMemberLineFollow(key), false);
    }
    assert.equal(isTrialLineChannelKey("ueno"), false);
    assert.equal(isTrialLineChannelKey("default"), false);
    assert.equal(countsAsMemberLineFollow("ueno"), true);
  });

  it("予約メモから店舗の体験用チャネルを読む", () => {
    assert.equal(trialLineSourceTag("trial_shinjuku"), "trial_line_shinjuku");
    assert.equal(trialChannelKeyFromNotes("created_from=trial_line_ueno|line=U1|rank=1"), "trial_ueno");
    assert.equal(trialChannelKeyFromNotes("created_from=trial_line_fukuoka|line=U1"), "trial_fukuoka");
    assert.equal(trialChannelKeyFromNotes("created_from=member"), null);
  });
});
