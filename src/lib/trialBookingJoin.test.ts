import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isTrialEmail,
  normalizeTrialEmail,
  notesWithLineUser,
  trialJoinCodeFromText,
  trialJoinEmailText,
  trialJoinPendingReply,
  trialJoinReply,
  trialLineLinks,
  trialReminderText,
} from "./trialBookingJoin.ts";

describe("trial booking line join", () => {
  it("accepts an email and a join code", () => {
    assert.equal(normalizeTrialEmail("  Hana@Example.com "), "hana@example.com");
    assert.equal(isTrialEmail("hana@example.com"), true);
    assert.equal(isTrialEmail("hana"), false);
    assert.equal(trialJoinCodeFromText(" tb-ab23cd45 "), "TB-AB23CD45");
    assert.equal(trialJoinCodeFromText("こんにちは"), "");
  });

  it("keeps the first LINE user on the reservation", () => {
    const notes = "created_from=trial_line_shinjuku|ig=one|join=TB-AB23CD45|choices=a";
    assert.equal(notesWithLineUser(notes, "U1"), `${notes}|line=U1`);
    assert.equal(notesWithLineUser(`${notes}|line=U1`, "U2"), `${notes}|line=U1`);
  });

  it("builds the store LINE links and the confirmation mail", () => {
    const links = trialLineLinks("@abody-shinjuku", "TB-AB23CD45");
    assert.equal(links?.addUrl, "https://line.me/R/ti/p/@abody-shinjuku");
    assert.match(links?.messageUrl ?? "", /oaMessage\/@abody-shinjuku\/\?TB-AB23CD45/);
    assert.equal(trialLineLinks("abody", "TB-AB23CD45"), null);
    const mail = trialJoinEmailText({
      name: "佐藤",
      storeName: "新宿",
      when: "12月8日（火） 10:00〜10:30",
      trainerName: "山田",
      code: "TB-AB23CD45",
      addUrl: links?.addUrl ?? "",
      messageUrl: links?.messageUrl ?? "",
    });
    assert.match(mail, /新宿店の体験予約が確定しました/);
    assert.match(mail, /文章欄に文字が入った状態になります/);
    assert.match(mail, /そのまま送信してください/);
    assert.match(mail, /TB-AB23CD45/);
    assert.match(trialJoinReply({ linked: "ok", customerText: "詳細" }), /リマインドはこの公式LINEにお送りします/);
    assert.match(trialJoinPendingReply("佐藤"), /予約が確定したら、リマインドをこのLINEにお送りします/);
    assert.match(trialReminderText({ name: "佐藤", storeName: "新宿", when: "12月8日（火）10:00", trainerName: "山田" }), /体験のリマインド/);
  });
});
