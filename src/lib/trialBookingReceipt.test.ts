import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { trialBookingReceiptLine } from "./trialBookingReceipt.ts";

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
});
