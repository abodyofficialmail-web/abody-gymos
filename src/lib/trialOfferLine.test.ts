import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildTrialOfferButtonOnlyMessages,
  buildTrialOfferConfirmMessage,
  buildTrialOfferMessages,
  matchTrialOfferRecipient,
  parseTrialOfferSlot,
  TRIAL_OFFER_OTHER_DATETIME_TEXT,
} from "./trialOfferLine.ts";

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
        {
          dateLabel: "12月20日（日）",
          timeLabel: "9:00〜10:00",
          startAt: "2026-12-20T00:00:00.000Z",
          endAt: "2026-12-20T01:00:00.000Z",
        },
        {
          dateLabel: "12月28日（月）",
          timeLabel: "12:00〜13:00",
          startAt: "2026-12-28T03:00:00.000Z",
          endAt: "2026-12-28T04:00:00.000Z",
        },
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
    assert.match(encoded, /task\|2026-12-28T03:00:00.000Z\|2026-12-28T04:00:00.000Z/);
    assert.doesNotMatch(encoded, /displayText/);
    assert.doesNotMatch(encoded, /予約します/);
    assert.match(encoded, /ご予約フォームをお送りいただき、ありがとうございます。/);
    assert.doesNotMatch(encoded, /カードを横にスライド/);
  });

  it("uses the given preview text before the talk is opened", () => {
    const messages = buildTrialOfferMessages({
      text: "本文",
      storeName: "新宿店",
      altText: "【ご予約の案内】松浦大樹様　ご予約フォームをお送りいただきありがとうございます！Abody新宿店です☺️",
      cards: [
        {
          dateLabel: "12月20日（日）",
          timeLabel: "9:00〜10:00",
          startAt: "2026-12-20T00:00:00.000Z",
          endAt: "2026-12-20T01:00:00.000Z",
        },
      ],
    });
    const flex = messages[1] as { altText: string };
    assert.equal(flex.altText, "【ご予約の案内】松浦大樹様　ご予約フォームをお送りいただきありがとうございます！Abody新宿店です☺️");
  });

  it("asks to confirm the slot without posting a chat message", () => {
    const startAt = "2026-12-28T03:00:00.000Z";
    const endAt = "2026-12-28T04:00:00.000Z";
    const message = buildTrialOfferConfirmMessage({ storeName: "新宿店", startAt, endAt });
    const encoded = JSON.stringify(message);
    assert.match(encoded, /この日時でご予約を確定しますか？/);
    assert.match(encoded, /確定する/);
    assert.doesNotMatch(encoded, /displayText/);
    const parsed = parseTrialOfferSlot(`tok|${startAt}|${endAt}`);
    assert.equal(parsed?.kind, "confirm");
    assert.equal(parsed?.test, false);
    assert.equal(parseTrialOfferSlot("trial-campaign"), null);
  });

  it("keeps a test card bookable only from that card", () => {
    const startAt = "2026-12-20T11:00:00.000Z";
    const endAt = "2026-12-20T12:00:00.000Z";
    const messages = buildTrialOfferMessages({
      text: "テスト枠です。",
      storeName: "新宿店",
      cards: [{ dateLabel: "12月20日（日）", timeLabel: "20:00〜21:00", startAt, endAt, test: true }],
    });
    const encoded = JSON.stringify(messages);
    assert.match(encoded, /task\|2026-12-20T11:00:00.000Z\|2026-12-20T12:00:00.000Z\|t/);
    const confirm = buildTrialOfferConfirmMessage({ storeName: "新宿店", startAt, endAt, test: true });
    assert.match(JSON.stringify(confirm), /tok\|2026-12-20T11:00:00.000Z\|2026-12-20T12:00:00.000Z\|t/);
    const parsed = parseTrialOfferSlot(`tok|${startAt}|${endAt}|t`);
    assert.equal(parsed?.kind, "confirm");
    assert.equal(parsed?.test, true);
  });

  it("puts the other-datetime button after the slot cards", () => {
    const messages = buildTrialOfferMessages({
      text: "アンケートありがとうございます！体験の空き枠をお送りします😊",
      storeName: "恵比寿店",
      otherDatetimeUrl: "https://abody-gymos.vercel.app/trial-booking/ig/ebisu",
      cards: [
        {
          dateLabel: "12月21日（月）",
          timeLabel: "17:30〜18:30",
          startAt: "2026-12-21T08:30:00.000Z",
          endAt: "2026-12-21T09:30:00.000Z",
        },
      ],
    });
    assert.equal(messages.length, 3);
    assert.equal((messages[0] as { type: string }).type, "text");
    assert.equal((messages[1] as { type: string }).type, "flex");
    const encoded = JSON.stringify(messages[2]);
    assert.match(encoded, /別の日時を希望する/);
    assert.match(encoded, /https:\/\/abody-gymos.vercel.app\/trial-booking\/ig\/ebisu/);
    assert.match(encoded, new RegExp(TRIAL_OFFER_OTHER_DATETIME_TEXT));
    assert.equal((messages[2] as { altText: string }).altText, "別の日時を希望する");
  });

  it("can send only the form button after the cards", () => {
    const messages = buildTrialOfferButtonOnlyMessages(
      "https://abody-gymos.vercel.app/trial-booking/ig/ueno",
      "アンケートありがとうございます！体験の空き枠をお送りします😊"
    );
    assert.equal(messages.length, 1);
    const encoded = JSON.stringify(messages[0]);
    assert.match(encoded, /trial-booking\/ig\/ueno/);
    assert.match(encoded, new RegExp(TRIAL_OFFER_OTHER_DATETIME_TEXT));
    assert.equal((messages[0] as { altText: string }).altText, "アンケートありがとうございます！体験の空き枠をお送りします😊");
  });
});
