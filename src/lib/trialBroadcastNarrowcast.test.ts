import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DateTime } from "luxon";
import { trialBroadcastMessages } from "./trialLineSurvey.ts";
import { trialBroadcastSlot, trialNarrowcastBody } from "./trialBroadcastNarrowcast.ts";

const ctx = {
  userId: "U-should-not-appear",
  origin: "https://abody.example",
  secret: "secret",
  storeName: "上野",
  channelKey: "trial_ueno" as const,
};

describe("体験配信の絞り込み", () => {
  it("20:15から45分だけ送る", () => {
    const at = (iso: string) => DateTime.fromISO(iso, { zone: "Asia/Tokyo" });
    assert.equal(trialBroadcastSlot(at("2026-12-10T20:14:59")), "early");
    assert.equal(trialBroadcastSlot(at("2026-12-10T20:15:00")), "send");
    assert.equal(trialBroadcastSlot(at("2026-12-10T21:00:00")), "send");
    assert.equal(trialBroadcastSlot(at("2026-12-10T21:00:01")), "late");
    assert.equal(trialBroadcastSlot(at("2026-12-11T20:15:00")), "late");
  });

  it("オーディエンスを除外し、画像、文章、1問目の順にする", () => {
    const messages = trialBroadcastMessages(ctx);
    assert.equal(messages[0]?.type, "image");
    assert.equal(messages[1]?.type, "text");
    assert.equal(messages[2]?.type, "flex");
    assert.doesNotMatch(JSON.stringify(messages), /U-should-not-appear/);
    const one = trialNarrowcastBody(messages, [10]);
    assert.deepEqual(one.exclusion, { type: "audience", audienceGroupId: 10 });
    const two = trialNarrowcastBody(messages, [10, 20]);
    assert.deepEqual(two.exclusion, {
      type: "operator",
      or: [
        { type: "audience", audienceGroupId: 10 },
        { type: "audience", audienceGroupId: 20 },
      ],
    });
    assert.equal(trialNarrowcastBody(messages, []).exclusion, undefined);
  });
});
