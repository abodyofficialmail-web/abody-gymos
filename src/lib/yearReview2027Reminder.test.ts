import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { YEAR_REVIEW_ACCENT, YEAR_REVIEW_MARKER } from "./yearReview2027.ts";
import {
  YEAR_REVIEW_REMINDER_EXCLUDE_CODES,
  YEAR_REVIEW_REMINDER_MARKER,
  YEAR_REVIEW_REMINDER_SLOTS,
  buildYearReviewReminderMessages,
  isYearReviewReminderExcluded,
  yearReviewReminderMode,
  yearReviewReminderPreviewSequence,
  yearReviewReminderSlotAt,
  yearReviewReminderSlotById,
  type YearReviewReminderMember,
} from "./yearReview2027Reminder.ts";

const HIATUS_KEEP = ["SAK021", "SAK039", "SHI016", "UEN054", "UEN061"];

function member(overrides: Partial<YearReviewReminderMember> = {}): YearReviewReminderMember {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    member_code: "UEN001",
    name: "佐藤晃哉",
    display_name: "佐藤晃哉",
    membership_status: "active",
    line_user_id: "Uline",
    ...overrides,
  };
}

describe("year review reminder schedule", () => {
  it("uses the same answer marker and button color as the form", () => {
    assert.equal(YEAR_REVIEW_REMINDER_MARKER, YEAR_REVIEW_MARKER);
    assert.equal(YEAR_REVIEW_ACCENT, "#0f766e");
  });

  it("opens only inside the two-hour window on the scheduled day", () => {
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-12T18:00:00+09:00"))?.id, "2026-12-12");
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-12T19:59:00+09:00"))?.id, "2026-12-12");
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-12T10:00:00+09:00")), null);
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-12T17:59:00+09:00")), null);
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-12T20:00:00+09:00")), null);
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-16T18:00:00+09:00")), null);
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-16T19:00:00+09:00"))?.kind, "survey");
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-30T19:00:00+09:00"))?.id, "2026-12-30");
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-31T10:00:00+09:00"))?.kind, "final");
    assert.equal(yearReviewReminderSlotAt(new Date("2026-12-31T18:00:00+09:00")), null);
  });

  it("previews every text, with the 12/31 greeting before the survey", () => {
    assert.deepEqual(
      yearReviewReminderPreviewSequence().map((item) => `${item.id} ${item.mode}`),
      [
        "2026-12-12 survey",
        "2026-12-16 survey",
        "2026-12-20 survey",
        "2026-12-23 survey",
        "2026-12-27 survey",
        "2026-12-30 survey",
        "2026-12-31 greeting",
        "2026-12-31 survey",
      ]
    );
  });

  it("keeps the seven send times", () => {
    assert.deepEqual(
      YEAR_REVIEW_REMINDER_SLOTS.map((item) => `${item.date} ${item.hour} ${item.kind}`),
      [
        "2026-12-12 18 survey",
        "2026-12-16 19 survey",
        "2026-12-20 18 survey",
        "2026-12-23 19 survey",
        "2026-12-27 18 survey",
        "2026-12-30 19 survey",
        "2026-12-31 10 final",
      ]
    );
  });
});

describe("year review reminder audience", () => {
  it("keeps the five hiatus members and drops the named exclusions", () => {
    for (const code of HIATUS_KEEP) {
      assert.equal(YEAR_REVIEW_REMINDER_EXCLUDE_CODES.includes(code as never), false);
      assert.equal(isYearReviewReminderExcluded(member({ member_code: code, membership_status: "hiatus" })), false);
    }
    assert.equal(isYearReviewReminderExcluded(member({ member_code: "SAK012", membership_status: "hiatus" })), false);
    for (const code of ["SAK029", "SHI015", "UEN027", "ZAI001", "EBI020", "SAK050"]) {
      assert.equal(isYearReviewReminderExcluded(member({ member_code: code })), true);
    }
    assert.equal(isYearReviewReminderExcluded(member({ membership_status: "withdrawn" })), true);
    assert.equal(isYearReviewReminderExcluded(member({ name: "テスト太郎" })), true);
    assert.equal(isYearReviewReminderExcluded(member({ member_code: "MPS002" })), true);
    assert.equal(isYearReviewReminderExcluded(member({ line_user_id: null })), true);
  });

  it("sends a survey until they answer, then only the 12/31 greeting", () => {
    const survey = yearReviewReminderSlotById("2026-12-16");
    const finalSlot = yearReviewReminderSlotById("2026-12-31");
    assert.ok(survey && finalSlot);
    assert.equal(yearReviewReminderMode(survey, false), "survey");
    assert.equal(yearReviewReminderMode(survey, true), "skip");
    assert.equal(yearReviewReminderMode(finalSlot, false), "survey");
    assert.equal(yearReviewReminderMode(finalSlot, true), "greeting");
  });
});

describe("year review reminder copy", () => {
  it("puts the button only on survey messages", () => {
    const slot = yearReviewReminderSlotById("2026-12-12");
    const finalSlot = yearReviewReminderSlotById("2026-12-31");
    assert.ok(slot && finalSlot);
    const survey = buildYearReviewReminderMessages(slot, "survey", "https://abody.example/year-review?s=1");
    assert.equal(survey.length, 2);
    assert.equal(survey[0].type, "text");
    const surveyText = survey[0].type === "text" ? survey[0].text : "";
    assert.match(surveyText, /^今年も一緒にトレーニングできて\nうれしかったです/);
    assert.doesNotMatch(surveyText, /^ともきです/);
    assert.match(surveyText, /\n\n/);
    assert.equal(survey[1].type, "flex");
    const greeting = buildYearReviewReminderMessages(finalSlot, "greeting", "https://abody.example/year-review");
    assert.equal(greeting.length, 1);
    assert.equal(greeting[0].type, "text");
    const greetingText = greeting[0].type === "text" ? greeting[0].text : "";
    assert.match(greetingText, /トレーナーみんなでサポートします。/);
    assert.match(greetingText, /よいお年をお迎えください！/);
    assert.doesNotMatch(greetingText, /^ともきです/);
    assert.doesNotMatch(greetingText, /アンケート/);
    const last = buildYearReviewReminderMessages(finalSlot, "survey", "https://abody.example/year-review?s=1");
    assert.match(last[0].type === "text" ? last[0].text : "", /今日中に、来年の目標を\n預からせてもらえませんか？/);
    assert.doesNotMatch(last[0].type === "text" ? last[0].text : "", /23:59/);
    for (const item of YEAR_REVIEW_REMINDER_SLOTS) {
      assert.doesNotMatch(item.surveyText, /^ともきです/);
      assert.match(item.surveyText, /\n\n/);
      if (item.greetingText) {
        assert.doesNotMatch(item.greetingText, /^ともきです/);
        assert.match(item.greetingText, /\n\n/);
      }
    }
  });
});
