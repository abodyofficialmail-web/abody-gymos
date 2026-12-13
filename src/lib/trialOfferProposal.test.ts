import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTrialOfferDraft, buildTrialOfferSlots, describeTrialOfferChoices } from "./trialOfferProposal.ts";

const shift = { date: "2026-12-20", startLocal: "09:00", endLocal: "17:00" };

describe("trial offer proposal", () => {
  it("offers 60 minutes inside the shift and skips a full booth", () => {
    const slots = buildTrialOfferSlots({
      storeName: "新宿",
      shifts: [shift],
      busy: [{ startAt: "2026-12-20T01:00:00.000Z", endAt: "2026-12-20T01:30:00.000Z" }],
      dates: ["2026-12-20"],
    });
    const at = (label: string) => slots.find((slot) => slot.timeLabel === label);
    assert.equal(at("09:00〜10:00")?.open, true);
    assert.equal(at("09:30〜10:30")?.open, false);
    assert.equal(at("10:30〜11:30")?.open, true);
    assert.equal(slots.some((slot) => slot.timeLabel === "16:30〜17:30"), false);
  });

  it("keeps a second booth open at Ueno", () => {
    const slots = buildTrialOfferSlots({
      storeName: "上野",
      shifts: [shift],
      busy: [{ startAt: "2026-12-20T01:00:00.000Z", endAt: "2026-12-20T02:00:00.000Z" }],
      dates: ["2026-12-20"],
    });
    assert.equal(slots.find((slot) => slot.timeLabel === "10:00〜11:00")?.open, true);
  });

  it("writes the blocked hope and the selected cards", () => {
    const choices = describeTrialOfferChoices({
      storeName: "新宿",
      shifts: [shift],
      busy: [{ startAt: "2026-12-20T03:00:00.000Z", endAt: "2026-12-20T03:30:00.000Z" }],
      choices: [{ rank: 1, startAt: "2026-12-20T03:00:00.000Z", endAt: "2026-12-20T03:30:00.000Z" }],
    });
    assert.equal(choices[0]?.state, "busy");
    const draft = buildTrialOfferDraft({
      name: "松浦大樹",
      storeName: "新宿",
      choices,
      slots: [
        {
          startAt: "2026-12-20T00:00:00.000Z",
          endAt: "2026-12-20T01:00:00.000Z",
          dateKey: "2026-12-20",
          dateLabel: "12月20日（日）",
          timeLabel: "09:00〜10:00",
          open: true,
        },
      ],
    });
    assert.match(draft.text, /松浦大樹様/);
    assert.match(draft.text, /第1希望の12月20日（日）12:00は、すでにご予約が埋まっております/);
    assert.match(draft.text, /09:00〜10:00/);
    assert.match(draft.altText, /【ご予約の案内】松浦大樹様/);
    assert.doesNotMatch(draft.text, /担当/);
  });
});
