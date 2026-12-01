import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applySurveyPostback,
  applySurveyText,
  concernLabel,
  decodeSurveyState,
  encodeSurveyState,
  postbackData,
  sendsBookingForm,
  type TrialSurveyState,
} from "./trialLineSurvey.ts";

function stateAfter(encoded: string, action: string, value: string): TrialSurveyState {
  const result = applySurveyPostback(encoded, action, value);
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
  });

  it("悩みは複数選べて、その他のときは一文を聞く", () => {
    let state: TrialSurveyState = { step: "concern", gender: "m", concerns: [], triggers: [] };
    state = stateAfter(encodeSurveyState(state), "pick", "d");
    state = stateAfter(encodeSurveyState(state), "pick", "o");
    assert.deepEqual(state.concerns, ["d", "o"]);
    const other = applySurveyPostback(encodeSurveyState(state), "next", "");
    assert.equal(other?.state.step, "other");
    const period = applySurveyText(other!.state, "腰が痛い");
    assert.equal(period?.state.step, "period");
    assert.equal(period?.state.otherText, "腰が痛い");
  });

  it("すぐに、検討中、体験して決めたいだけ予約フォームの案内になる", () => {
    assert.equal(sendsBookingForm("now"), true);
    assert.equal(sendsBookingForm("think"), true);
    assert.equal(sendsBookingForm("try"), true);
    assert.equal(sendsBookingForm("next"), false);
    const done = applySurveyPostback("s=when&g=f&e=0&c=d&p=3m&t=r&w=", "pick", "next");
    assert.equal(done?.state.step, "done");
    assert.match(String(done?.messages[0]?.text), /来月に合わせて/);
  });

  it("カードのボタンデータは300文字以内", () => {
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
    assert.deepEqual(decodeSurveyState(encodeSurveyState(full))?.triggers, full.triggers);
  });
});
