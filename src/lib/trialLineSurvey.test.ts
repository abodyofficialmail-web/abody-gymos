import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyMultiSubmit,
  applySurveyPostback,
  applySurveyText,
  concernLabel,
  decodeSurveyState,
  encodeSurveyState,
  postbackData,
  sendsBookingForm,
  verifySurveyLink,
  signSurveyLink,
  type TrialSurveyState,
} from "./trialLineSurvey.ts";

const ctx = { userId: "U1", origin: "https://abody.example", secret: "secret" };

function stateAfter(encoded: string, action: string, value: string): TrialSurveyState {
  const result = applySurveyPostback(encoded, action, value, ctx);
  assert.ok(result);
  return result.state;
}

describe("体験用アンケート", () => {
  it("性別の次に運動経験を聞き、女性の悩みは筋力アップと出る", () => {
    const gender = stateAfter("s=gender", "pick", "f");
    assert.equal(gender.step, "exp");
    const exp = stateAfter(encodeSurveyState(gender), "pick", "0");
    assert.equal(exp.step, "concern");
    assert.equal(concernLabel(exp.gender, "b"), "筋力アップ");
    assert.equal(concernLabel("m", "b"), "バルクアップ");
    const card = applySurveyPostback(encodeSurveyState(exp), "pick", "d", ctx);
    assert.equal(card?.state.step, "concern");
    assert.match(JSON.stringify(card?.messages), /まとめて選ぶ/);
    assert.match(JSON.stringify(card?.messages), /trial-survey-images\/concern.jpg/);
  });

  it("悩みは一度に複数送れて、その他のときは一文を聞く", () => {
    const state: TrialSurveyState = { step: "concern", gender: "m", concerns: [], triggers: [] };
    const submitted = applyMultiSubmit(state, ["d", "o"], "腰が痛い", ctx);
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    assert.equal(submitted.state.step, "period");
    assert.deepEqual(submitted.state.concerns, ["d", "o"]);
    assert.equal(submitted.state.otherText, "腰が痛い");
    const missing = applyMultiSubmit({ ...state, step: "concern" }, ["o"], "", ctx);
    assert.equal(missing.ok, true);
    if (missing.ok) assert.equal(missing.state.step, "other");
  });

  it("その他の一文の次は期間のカード", () => {
    const period = applySurveyText(
      { step: "other", gender: "m", concerns: ["o"], otherText: undefined, triggers: [] },
      "腰が痛い",
      ctx
    );
    assert.equal(period?.state.step, "period");
  });

  it("すぐに、検討中、体験して決めたいだけ予約フォームの案内になる", () => {
    assert.equal(sendsBookingForm("now"), true);
    assert.equal(sendsBookingForm("think"), true);
    assert.equal(sendsBookingForm("try"), true);
    assert.equal(sendsBookingForm("next"), false);
    const done = applySurveyPostback("s=when&g=f&e=0&c=d&p=3m&t=r", "pick", "next", ctx);
    assert.equal(done?.state.step, "done");
    assert.match(String(done?.messages[0]?.text), /来月に合わせて/);
  });

  it("カードのボタンデータは300文字以内で、選択リンクを検証できる", () => {
    const full: TrialSurveyState = {
      step: "trigger",
      gender: "f",
      exp: "2",
      concerns: ["d", "b", "p", "h", "o"],
      otherText: "腰と姿勢が気になる",
      period: "more",
      triggers: ["u", "r", "s", "c", "f"],
      when: "try",
    };
    assert.ok(postbackData(full, "pick", "s").length <= 300);
    const encoded = encodeSurveyState(full);
    const sig = signSurveyLink("U1", encoded, "secret");
    assert.equal(verifySurveyLink("U1", encoded, sig, "secret"), true);
    assert.equal(verifySurveyLink("U1", encoded, sig, "other"), false);
    assert.deepEqual(decodeSurveyState(encoded)?.triggers, full.triggers);
  });
});
