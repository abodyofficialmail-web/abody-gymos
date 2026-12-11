import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  YEAR_REVIEW_Q8_MAX,
  buildYearReviewKarteContent,
  isYearReviewKarteContent,
  parseYearReviewKarteContent,
  toggleYearReviewChoice,
  validateYearReviewAnswers,
  yearReviewShowsChangeDetail,
} from "./yearReview2027.ts";

const MEMBER = "11111111-1111-4111-8111-111111111111";

function base(overrides: Record<string, unknown> = {}) {
  return {
    q1: "clear",
    q2: ["weight"],
    q3: ["strength"],
    q4: "春までに週2回通えるようになりたい",
    q5: ["menu"],
    q6_photo_path: `${MEMBER}/year-review-2027/goal.jpg`,
    q7: "この頃みたいにデニムをすっきり履きたい",
    q8: ["thirty"],
    q9: ["slots"],
    q10: ["wd_20_22"],
    q11: "火曜の夜に空き枠が増えると通いやすいです",
    ...overrides,
  };
}

describe("2027年の目標アンケート", () => {
  it("変化を感じているときだけ詳細を受け付ける", () => {
    assert.equal(yearReviewShowsChangeDetail("clear"), true);
    assert.equal(yearReviewShowsChangeDetail("none"), false);
    const hidden = validateYearReviewAnswers(base({ q1: "early", q2: ["weight"], q2_other: "無視" }), {
      memberId: MEMBER,
    });
    assert.equal(hidden.ok, true);
    if (hidden.ok) {
      assert.deepEqual(hidden.value.q2, []);
      assert.equal(hidden.value.q2_other, null);
    }
  });

  it("必須の目標がなく、その他が空なら送れない", () => {
    assert.equal(validateYearReviewAnswers(base({ q3: [] })).ok, false);
    const other = validateYearReviewAnswers(base({ q3: ["other"], q3_other: "  " }));
    assert.equal(other.ok, false);
  });

  it("好きなところは3つまで、特にないは単独", () => {
    const tooMany = validateYearReviewAnswers(
      base({ q8: ["teaching", "talk", "private", "thirty"] })
    );
    assert.equal(tooMany.ok, false);
    const mixed = validateYearReviewAnswers(base({ q9: ["none", "slots"] }));
    assert.equal(mixed.ok, false);
    const kept = toggleYearReviewChoice(["teaching", "talk", "private"], "thirty", { max: YEAR_REVIEW_Q8_MAX });
    assert.deepEqual(kept, ["teaching", "talk", "private"]);
    assert.deepEqual(toggleYearReviewChoice(["slots", "line"], "none", { exclusive: "none" }), ["none"]);
  });

  it("写真は本人の保存先だけ受け、カルテ本文に残す", () => {
    const bad = validateYearReviewAnswers(base({ q6_photo_path: "other/year-review-2027/goal.jpg" }), {
      memberId: MEMBER,
    });
    assert.equal(bad.ok, false);
    assert.equal(validateYearReviewAnswers(base({ q6_photo_path: "" }), { memberId: MEMBER }).ok, false);
    assert.equal(validateYearReviewAnswers(base({ q4: "  " }), { memberId: MEMBER }).ok, false);
    assert.equal(validateYearReviewAnswers(base({ q11: "" }), { memberId: MEMBER }).ok, false);
    const ok = validateYearReviewAnswers(base(), { memberId: MEMBER });
    assert.equal(ok.ok, true);
    if (!ok.ok) return;
    const content = buildYearReviewKarteContent({
      memberCode: "EBI020",
      memberName: "山田",
      answeredAtYmd: "2026-12-09",
      answers: ok.value,
    });
    assert.equal(isYearReviewKarteContent(content), true);
    assert.match(content, /春までに週2回/);
    assert.match(content, /目標イメージ写真\nあり/);
    const parsed = parseYearReviewKarteContent(content);
    assert.equal(parsed.photoPath, `${MEMBER}/year-review-2027/goal.jpg`);
    const detail = parsed.sections.find((section) => section.title === "具体的にこうなりたい");
    assert.match(detail?.body ?? "", /春までに週2回/);
    assert.equal(parsed.sections.find((section) => section.title === "目標イメージ写真")?.body, "あり");
    assert.equal(parsed.sections.some((section) => section.body.includes("写真パス")), false);
  });
});
