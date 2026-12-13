import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTrialOfferMessages, matchTrialOfferRecipient } from "./trialOfferLine.ts";

describe("trial offer line", () => {
  it("matches the display name after ignoring spaces", () => {
    const people = [
      { id: "a", displayName: "テスト赤" },
      { id: "b", displayName: "松浦大樹" },
    ];
    const hit = matchTrialOfferRecipient(people, "テスト 赤");
    assert.equal(hit.ok && hit.person.id, "a");
    assert.equal(matchTrialOfferRecipient(people, "いない").ok, false);
    const ambiguous = matchTrialOfferRecipient(
      [
        { id: "a", displayName: "テスト赤1" },
        { id: "b", displayName: "テスト赤2" },
      ],
      "テスト赤"
    );
    assert.equal(ambiguous.ok, false);
    if (!ambiguous.ok) assert.deepEqual(ambiguous.names, ["テスト赤1", "テスト赤2"]);
  });

  it("sends the text and one card per offered time", () => {
    const messages = buildTrialOfferMessages({
      text: "ご予約フォームをお送りいただき、ありがとうございます。",
      storeName: "新宿店",
      cards: [
        { dateLabel: "12月20日（日）", timeLabel: "9:00〜10:00", replyText: "12月20日（日）9:00〜10:00で予約します" },
        { dateLabel: "12月28日（月）", timeLabel: "12:00〜13:00", replyText: "12月28日（月）12:00〜13:00で予約します" },
      ],
    });
    assert.equal(messages.length, 2);
    const text = messages[0] as { type: string };
    const flex = messages[1] as { type: string; contents: { contents: object[] } };
    assert.equal(text.type, "text");
    assert.equal(flex.type, "flex");
    assert.equal(flex.contents.contents.length, 2);
    const encoded = JSON.stringify(flex);
    assert.match(encoded, /この枠で予約する/);
    assert.match(encoded, /12月28日（月）12:00〜13:00で予約します/);
    assert.match(encoded, /ご予約フォームをお送りいただき、ありがとうございます。/);
    assert.doesNotMatch(encoded, /カードを横にスライド/);
  });

  it("uses the given preview text before the talk is opened", () => {
    const messages = buildTrialOfferMessages({
      text: "本文",
      storeName: "新宿店",
      altText: "【ご予約の案内】松浦大樹様　ご予約フォームをお送りいただきありがとうございます！Abody新宿店です☺️",
      cards: [{ dateLabel: "12月20日（日）", timeLabel: "9:00〜10:00", replyText: "12月20日（日）9:00〜10:00で予約します" }],
    });
    const flex = messages[1] as { altText: string };
    assert.equal(flex.altText, "【ご予約の案内】松浦大樹様　ご予約フォームをお送りいただきありがとうございます！Abody新宿店です☺️");
  });
});
