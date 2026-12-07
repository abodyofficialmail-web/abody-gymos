import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { trialBookingReceiptLine, trialBookingThanksEmail } from "./trialBookingReceipt.ts";

describe("trial booking receipt", () => {
  it("repeats the store, kind, and three preferences", () => {
    const text = trialBookingReceiptLine({
      name: "テスト",
      storeName: "上野",
      kindText: "トレーニングとストレッチ",
      choices: ["12月5日（土）11:30", "12月12日（土）15:00", "12月12日（土）10:00"],
    });
    assert.equal(
      text,
      `テスト様

ご希望の日時をお送りいただきありがとうございます😊

下記の内容で確認させていただきます！

【体験店舗】
Abody上野店

【体験内容】
トレーニングとストレッチ

【ご希望日時】
第1希望：12月5日（土）11:30
第2希望：12月12日（土）15:00
第3希望：12月12日（土）10:00

空き枠を確認し、改めてご連絡させていただきますので、少々お待ちくださいませ🙇`
    );
  });

  it("thanks the guest by email and says a trainer will follow up", () => {
    const mail = trialBookingThanksEmail({
      name: "佐藤",
      storeName: "桜木町",
      kindText: "トレーニングとストレッチ",
      choices: ["12月16日（水）10:30", "12月17日（木）14:30", "12月9日（水）15:00"],
    });
    assert.equal(mail.subject, "【Abody桜木町店】体験予約フォームを受け付けました");
    assert.match(mail.text, /体験予約フォームの送信ありがとうございます/);
    assert.match(mail.text, /第1希望：12月16日（水）10:30/);
    assert.match(mail.text, /第3希望：12月9日（水）15:00/);
    assert.match(mail.text, /トレーナーから追ってご連絡いたします/);
  });
});
