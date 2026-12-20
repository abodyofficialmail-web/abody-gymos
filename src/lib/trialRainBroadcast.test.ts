import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildTrialRainBroadcastMessages,
  TRIAL_RAIN_PREVIEW_TEXT,
  trialRainBroadcastText,
  trialRainNarrowcastBody,
} from "./trialRainBroadcast.ts";

describe("雨の日の体験LINE配信", () => {
  it("画像、動画、本文、フォームボタンの順で、一覧の冒頭文を指定文にする", () => {
    const messages = buildTrialRainBroadcastMessages({
      channel: "trial_shinjuku",
      origin: "https://abody-gymos.vercel.app",
    });
    assert.equal(messages.length, 5);
    assert.equal(messages[0]?.type, "image");
    assert.equal(messages[1]?.type, "image");
    assert.equal(messages[2]?.type, "video");
    assert.equal(messages[3]?.type, "text");
    assert.equal(messages[4]?.type, "flex");
    assert.equal(messages[4]?.altText, TRIAL_RAIN_PREVIEW_TEXT);
    assert.match(String(messages[0]?.originalContentUrl), /\/trial-broadcast\/rain-20261220\/rain\.jpg$/);
    assert.match(String(messages[2]?.originalContentUrl), /\/online\.mp4$/);
    assert.match(String(messages[3]?.text), /こんばんは！Abodyのともきです😊/);
    assert.match(JSON.stringify(messages[4]), /trial-booking\/ig\/shinjuku/);
    assert.match(JSON.stringify(messages[4]), /体験予約はこちら/);
    assert.equal(trialRainBroadcastText().includes("【体験予約はこちら】"), true);
  });

  it("オーディエンス除外は recipient の not に入れる", () => {
    const messages = [{ type: "text", text: "x" }];
    assert.deepEqual(trialRainNarrowcastBody(messages, [10]).recipient, {
      type: "operator",
      not: { type: "audience", audienceGroupId: 10 },
    });
    assert.deepEqual(trialRainNarrowcastBody(messages, [10, 20]).recipient, {
      type: "operator",
      not: {
        type: "operator",
        or: [
          { type: "audience", audienceGroupId: 10 },
          { type: "audience", audienceGroupId: 20 },
        ],
      },
    });
    assert.equal(trialRainNarrowcastBody(messages, []).recipient, undefined);
    assert.equal("exclusion" in trialRainNarrowcastBody(messages, [10]), false);
  });

  it("名前指定の除外オーディエンスも recipient の not に含める", () => {
    const messages = [{ type: "text", text: "x" }];
    assert.deepEqual(trialRainNarrowcastBody(messages, [10, 20, 30]).recipient, {
      type: "operator",
      not: {
        type: "operator",
        or: [
          { type: "audience", audienceGroupId: 10 },
          { type: "audience", audienceGroupId: 20 },
          { type: "audience", audienceGroupId: 30 },
        ],
      },
    });
  });
});
