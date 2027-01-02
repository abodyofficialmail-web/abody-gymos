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
  openingSurveyMessages,
  restartSurveyMessages,
  trialGreetingText,
  isTrialBookingMenuTap,
  isTrialCampaignMenuTap,
  trialCampaignInterestMessages,
  trialCampaignInterestText,
  trialCampaignMenuMessages,
  sendsBookingForm,
  trialBookingMenuMessages,
  trialBookingMenuText,
  trialBookingUrl,
  trialBroadcastMessages,
  trialBroadcastPreviewText,
  trialBroadcastText,
  verifySurveyLink,
  signSurveyLink,
  type TrialSurveyState,
} from "./trialLineSurvey.ts";

const ctx = {
  userId: "U1",
  origin: "https://abody.example",
  secret: "secret",
  storeName: "上野",
  channelKey: "trial_ueno" as const,
};

function stateAfter(encoded: string, action: string, value: string): TrialSurveyState {
  const result = applySurveyPostback(encoded, action, value, ctx);
  assert.ok(result);
  return result.state;
}

describe("体験用アンケート", () => {
  it("配信文は寒い日の案内で、アンケートの案内で終わる", () => {
    const text = trialBroadcastText();
    assert.match(text, /^こんにちは！Abodyのトレーナー、ともきです😊/);
    assert.match(text, /今日は天気も悪く、一段と寒いですね🥶/);
    assert.match(text, /パーソナルストレッチ30分\n通常4,400円 → 1,100円/);
    assert.match(text, /［6問のアンケートに答える］$/);
    assert.equal(trialBroadcastPreviewText(), "寒さで身体がガチガチな方へ！パーソナルトレーニング+パーソナルストレッチ30分1,100円");
    assert.equal(openingSurveyMessages(ctx, { now: new Date("2027-01-25T00:00:00+09:00") })[1]?.altText, trialBroadcastPreviewText());
    const messages = trialBroadcastMessages(ctx);
    assert.equal(messages.length, 3);
    assert.equal(messages[0]?.type, "image");
    assert.match(String(messages[0]?.originalContentUrl), /\/trial-broadcast\/stretch-session.jpg$/);
    assert.equal(messages[1]?.type, "text");
    assert.equal(messages[1]?.text, text);
    assert.equal(messages[2]?.type, "flex");
    assert.equal(messages[2]?.altText, trialBroadcastPreviewText());
  });

  it("友だち追加時は挨拶文→横並びカード→アンケート→予約案内文を送る", () => {
    const during = new Date("2027-01-10T12:00:00+09:00");
    const messages = openingSurveyMessages(ctx, { displayName: "和", now: during });
    assert.equal(messages.length, 4);
    assert.match(String(messages[0]?.text), /^和さん、友だち追加ありがとうございます😊\n通い放題パーソナルジムAbody上野店です！/);
    assert.match(String(messages[0]?.text), /🎍新春特別キャンペーン🎍\n1\/4\(月\)〜1\/24\(日\)\n通常月額30,800円が初月500円（各店舗先着10名）/);
    assert.match(String(messages[0]?.text), /【Abodyの特徴】/);
    assert.match(String(messages[0]?.text), /📍御徒町駅から徒歩4分/);
    assert.match(String(messages[0]?.text), /和さんに合ったトレーニングや通い方/);
    const carousel = messages[1] as { type?: string; contents?: { type?: string; contents?: unknown[] } };
    assert.equal(carousel.type, "flex");
    assert.equal(carousel.contents?.type, "carousel");
    assert.equal(carousel.contents?.contents?.length, 2);
    assert.match(JSON.stringify(carousel), /trial-greeting\/campaign-ueno\.jpg/);
    assert.match(JSON.stringify(carousel), /trial-greeting\/features\.jpg/);
    assert.match(JSON.stringify(carousel), /"aspectRatio":"3:4"/);
    assert.match(JSON.stringify(carousel), /"aspectMode":"fit"/);
    assert.equal(messages[2]?.type, "flex");
    assert.equal(messages[3]?.text, "すぐに予約したい方は、下のメニュー「無料体験予約」からどうぞ。");
  });

  it("期間後と福岡ではキャンペーン文とカードを出さない", () => {
    const after = new Date("2027-01-25T00:00:00+09:00");
    const messages = openingSurveyMessages(ctx, { displayName: "和", now: after });
    assert.equal(messages.length, 3);
    assert.doesNotMatch(String(messages[0]?.text), /キャンペーン|初月500円/);
    assert.match(String(messages[0]?.text), /【Abodyの特徴】/);
    const fukuoka = openingSurveyMessages(
      { ...ctx, storeName: "福岡", channelKey: "trial_fukuoka" as const },
      { displayName: "和", now: new Date("2027-01-10T12:00:00+09:00") },
    );
    assert.equal(fukuoka.length, 3);
    assert.doesNotMatch(JSON.stringify(fukuoka), /キャンペーン|初月500円|campaign-/);
    assert.match(String(fukuoka[0]?.text), /📍赤坂駅から徒歩2分/);
  });

  it("挨拶文は表示名が取れなければ「あなた」になり、アクセスは画像表記に合う", () => {
    const during = new Date("2027-01-10T12:00:00+09:00");
    const text = trialGreetingText("恵比寿", "", during);
    assert.match(text, /^あなた、友だち追加ありがとうございます/);
    assert.doesNotMatch(text, /あなたさん/);
    assert.match(text, /📍恵比寿駅から徒歩5分/);
    assert.match(trialGreetingText("新宿", "和さん", during), /📍西新宿駅から徒歩4分/);
    assert.match(trialGreetingText("桜木町", "和", during), /📍桜木町駅から徒歩4分/);
  });

  it("挨拶文と予約案内文は保存済みテンプレートで差し替えられる", () => {
    const messages = openingSurveyMessages(ctx, {
      displayName: "和",
      now: new Date("2027-01-10T12:00:00+09:00"),
      greetingTemplate: "{name}さん、Abody{store}へようこそ。{campaign}",
      bookingTemplate: "{name}さん、予約はメニューからどうぞ。",
    });
    assert.match(String(messages[0]?.text), /^和さん、Abody上野店へようこそ。🎍新春特別キャンペーン🎍/);
    assert.equal(messages[3]?.text, "和さん、予約はメニューからどうぞ。");
    const noName = openingSurveyMessages(ctx, {
      greetingTemplate: "{name}さん、ようこそ。",
      bookingTemplate: "{name}さん、予約はメニューからどうぞ。",
    });
    assert.equal(noName[0]?.text, "あなた、ようこそ。");
    assert.equal(noName[3]?.text, "あなた、予約はメニューからどうぞ。");
  });

  it("再開時は友だち追加の挨拶を繰り返さない", () => {
    const messages = restartSurveyMessages(ctx, { displayName: "和" });
    assert.equal(messages.length, 3);
    assert.equal(messages[0]?.text, "和さんに合った体験内容をご案内するため、よければ6つだけ教えてください。");
    assert.doesNotMatch(JSON.stringify(messages), /友だち追加ありがとうございます/);
    assert.equal(messages[1]?.type, "flex");
    assert.match(String(messages[2]?.text), /無料体験予約/);
    assert.match(String(restartSurveyMessages(ctx)[0]?.text), /^あなたに合った/);
  });

  it("新しい質問は悩みから始まり、性別のあとにクーポンを渡す", () => {
    const opening = openingSurveyMessages(ctx, { now: new Date("2027-01-25T00:00:00+09:00") });
    assert.match(JSON.stringify(opening[1]), /1\/6/);
    assert.match(JSON.stringify(opening[1]), /今の悩みを教えてください/);
    assert.match(JSON.stringify(opening[1]), /trial-survey-images\/concern-v2.jpg/);
    assert.match(JSON.stringify(opening[1]), /16:9/);
    assert.match(JSON.stringify(opening[1]), /バルクアップ・筋力アップ/);
    const concern = stateAfter("s=concern", "tog", "d");
    const exercise = stateAfter(encodeSurveyState({ ...concern, step: "concern" }), "next", "");
    assert.equal(exercise.step, "exp");
    const period = stateAfter(encodeSurveyState(exercise), "pick", "0");
    assert.equal(period.step, "period");
    const trigger = stateAfter(encodeSurveyState({ ...period, period: "3m" }), "pick", "3m");
    assert.equal(trigger.step, "trigger");
    const when = stateAfter(encodeSurveyState({ ...trigger, triggers: ["r"] }), "next", "");
    assert.equal(when.step, "when");
    const genderCard = applySurveyPostback(encodeSurveyState(when), "pick", "now", ctx);
    assert.equal(genderCard?.state.step, "gender");
    assert.match(JSON.stringify(genderCard?.messages), /6\/6/);
    const gender = genderCard!.state;
    const done = applySurveyPostback(encodeSurveyState(gender), "pick", "f", ctx);
    assert.equal(done?.state.step, "done");
    assert.equal(done?.messages[1]?.type, "flex");
    assert.match(JSON.stringify(done?.messages[1]), /通常 4,400円/);
    assert.match(JSON.stringify(done?.messages[1]), /1,100円/);
    assert.match(JSON.stringify(done?.messages[1]), /このトークをスタッフに見せてください/);
    assert.match(JSON.stringify(done?.messages), /体験希望日時を選択する/);
    assert.match(JSON.stringify(done?.messages), /offer=coupon/);
    const later = applySurveyPostback(encodeSurveyState({ ...gender, when: "next" }), "pick", "m", ctx);
    assert.match(String(later?.messages[0]?.text), /来月に合わせて/);
    assert.equal(later?.messages[1]?.type, "flex");
    assert.match(JSON.stringify(later?.messages[1]), /1,100円/);
    assert.equal(later?.messages.length, 2);
  });

  it("性別の次に運動経験を聞き、女性の悩みは筋力アップと出る", () => {
    const gender = stateAfter("s=gender", "pick", "f");
    assert.equal(gender.step, "exp");
    const exp = stateAfter(encodeSurveyState(gender), "pick", "0");
    assert.equal(exp.step, "concern");
    assert.equal(concernLabel(exp.gender, "b"), "筋力アップ");
    assert.equal(concernLabel("m", "b"), "バルクアップ");
    const card = applySurveyPostback(encodeSurveyState(exp), "tog", "d", ctx);
    assert.equal(card?.state.step, "concern");
    assert.deepEqual(card?.state.concerns, ["d"]);
    assert.match(JSON.stringify(card?.messages), /✓ ダイエット/);
    assert.match(JSON.stringify(card?.messages), /trial-survey-images\/concern-v2.jpg/);
    const femaleExp = applySurveyPostback("s=gender", "pick", "f", ctx);
    assert.match(JSON.stringify(femaleExp?.messages), /trial-survey-images\/exp-v2.jpg/);
    const maleExp = applySurveyPostback("s=gender", "pick", "m", ctx);
    assert.match(JSON.stringify(maleExp?.messages), /trial-survey-images\/exp-m.jpg/);
    assert.doesNotMatch(JSON.stringify(card?.messages), /まとめて選ぶ/);
  });

  it("悩みはカード上で複数✓して、次へでまとめて進む", () => {
    const state: TrialSurveyState = { step: "concern", gender: "m", concerns: [], triggers: [] };
    const diet = applySurveyPostback(encodeSurveyState(state), "tog", "d", ctx);
    assert.ok(diet);
    const both = applySurveyPostback(encodeSurveyState(diet.state), "tog", "p", ctx);
    assert.ok(both);
    assert.deepEqual(both.state.concerns, ["d", "p"]);
    const off = applySurveyPostback(encodeSurveyState(both.state), "tog", "d", ctx);
    assert.deepEqual(off?.state.concerns, ["p"]);
    const next = applySurveyPostback(encodeSurveyState(both.state), "next", "", ctx);
    assert.equal(next?.state.step, "exp");
    const oldNext = applySurveyPostback(encodeSurveyState({ ...both.state, exp: "0" }), "next", "", ctx);
    assert.equal(oldNext?.state.step, "period");
    const other = applySurveyPostback(encodeSurveyState({ ...state, concerns: ["o"] }), "next", "", ctx);
    assert.equal(other?.state.step, "other");
    const empty = applySurveyPostback(encodeSurveyState(state), "next", "", ctx);
    assert.equal(empty?.state.step, "concern");
  });

  it("悩みはフォームからも一度に複数送れて、その他のときは一文を聞く", () => {
    const state: TrialSurveyState = { step: "concern", gender: "m", concerns: [], triggers: [] };
    const submitted = applyMultiSubmit(state, ["d", "o"], "腰が痛い", ctx);
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    assert.equal(submitted.state.step, "exp");
    assert.deepEqual(submitted.state.concerns, ["d", "o"]);
    assert.equal(submitted.state.otherText, "腰が痛い");
    const missing = applyMultiSubmit({ ...state, step: "concern" }, ["o"], "", ctx);
    assert.equal(missing.ok, true);
    if (missing.ok) assert.equal(missing.state.step, "other");
  });

  it("その他の一文の次は、悩みが先のときは運動、運動のあとのときは期間", () => {
    const exercise = applySurveyText(
      { step: "other", concerns: ["o"], otherText: undefined, triggers: [] },
      "腰が痛い",
      ctx
    );
    assert.equal(exercise?.state.step, "exp");
    const period = applySurveyText(
      { step: "other", gender: "m", exp: "0", concerns: ["o"], otherText: undefined, triggers: [] },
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
    const later = applySurveyPostback("s=when&g=f&e=0&c=d&p=3m&t=r", "pick", "next", ctx);
    assert.equal(later?.state.step, "done");
    assert.match(String(later?.messages[0]?.text), /来月に合わせて/);
    assert.equal(later?.messages.length, 2);
    assert.equal(later?.messages[1]?.type, "flex");
    assert.match(JSON.stringify(later?.messages[1]), /1,100円/);
    const book = applySurveyPostback("s=when&g=f&e=0&c=d&p=3m&t=r", "pick", "now", ctx);
    assert.equal(book?.state.step, "done");
    assert.match(JSON.stringify(book?.messages), /体験希望日時を選択する/);
    assert.match(JSON.stringify(book?.messages), /上野店 無料体験予約/);
    assert.match(String(trialBookingUrl(book!.state, ctx)), /\/trial-booking\?/);
    assert.doesNotMatch(String(trialBookingUrl(book!.state, ctx)), /offer=coupon/);
    assert.match(JSON.stringify(book?.messages), /offer=coupon/);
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

  it("無料体験予約のメニュー文章には予約フォームを返す", () => {
    assert.equal(isTrialBookingMenuTap("初回の無料体験希望ですね！ 上野店です"), true);
    assert.equal(isTrialBookingMenuTap("こんにちは"), false);
    const messages = trialBookingMenuMessages(ctx, "和");
    assert.match(trialBookingMenuText("和"), /^和さん、無料体験をご希望いただきありがとうございます/);
    assert.match(trialBookingMenuText("和"), /Abodyのひろむです！/);
    const during = trialBookingMenuText("和", "新宿", new Date("2027-01-24T23:59:00+09:00"));
    assert.match(during, /Abody新宿店のひろむです！/);
    assert.match(during, /1月24日までは新春キャンペーンで、初月500円・入会金無料です（各店舗先着10名）。/);
    const after = trialBookingMenuText("和", "新宿", new Date("2027-01-25T00:00:00+09:00"));
    assert.doesNotMatch(after, /新春キャンペーン/);
    assert.match(after, /下記のボタンから、ご希望の日時を第3希望までお選びください。/);
    assert.doesNotMatch(JSON.stringify(messages), /ご都合の良い日時を第3希望までお選びください/);
    assert.match(JSON.stringify(messages), /体験希望日時を選択する/);
    assert.match(JSON.stringify(messages), /上野店 無料体験予約/);
    assert.match(JSON.stringify(messages), /trial-booking/);
    assert.match(JSON.stringify(messages), /ch=trial_ueno/);
    const shinjuku = { ...ctx, storeName: "新宿", channelKey: "trial_shinjuku" as const };
    const shinjukuMessages = trialBookingMenuMessages(shinjuku);
    assert.match(JSON.stringify(shinjukuMessages), /新宿店 無料体験予約/);
    assert.match(JSON.stringify(shinjukuMessages), /Abody新宿店のひろむです！/);
    assert.match(JSON.stringify(shinjukuMessages), /ch=trial_shinjuku/);
    const sakuragicho = { ...ctx, storeName: "桜木町", channelKey: "trial_sakuragicho" as const };
    const sakuragichoMessages = trialBookingMenuMessages(sakuragicho, "和");
    assert.match(JSON.stringify(sakuragichoMessages), /Abody桜木町店のたけはるです！/);
  });

  it("お得なキャンペーンのメニューは、気になる体験を聞いてから予約フォームを返す", () => {
    assert.equal(isTrialCampaignMenuTap("＼上野店・新宿店限定！／12月10日まで通い放題"), true);
    assert.equal(isTrialCampaignMenuTap("お得なキャンペーン"), true);
    assert.equal(isTrialCampaignMenuTap("初回の無料体験希望ですね"), false);
    const messages = trialCampaignMenuMessages();
    const card = JSON.stringify(messages[0]);
    assert.match(card, /気になるメニューや体験は？/);
    assert.match(card, /パーソナルトレーニング/);
    assert.match(card, /パーソナルストレッチ/);
    assert.match(card, /ピラティス/);
    assert.match(card, /trial-interest:training/);
    const follow = trialCampaignInterestMessages(ctx);
    assert.equal(trialCampaignInterestText(), "今なら初回体験が無料+お得なキャンペーン実施中です\nこちらのフォームから簡単に予約できます");
    assert.match(String(follow[0]?.text), /今なら初回体験が無料\+お得なキャンペーン実施中です/);
    assert.match(JSON.stringify(follow[1]), /体験希望日時を選択する/);
    assert.match(JSON.stringify(follow[1]), /上野店 無料体験予約/);
  });
});
