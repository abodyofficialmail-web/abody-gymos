import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_TRIAL_BOOKING_MENU_TEMPLATE,
  loadLineCopyTemplate,
  renderLineCopyTemplate,
  validateLineCopyBody,
} from "./museLineCopy";

describe("LINE文面テンプレート", () => {
  it("プレースホルダを置換し、期間中はキャンペーン文が入る", () => {
    const text = renderLineCopyTemplate(DEFAULT_TRIAL_BOOKING_MENU_TEMPLATE, {
      name: "和",
      storeName: "新宿",
      host: "ひろむ",
      now: new Date("2027-01-10T12:00:00+09:00"),
    });
    assert.match(text, /^和さん、無料体験をご希望いただきありがとうございます😊\nAbody新宿店のひろむです！/);
    assert.match(text, /初月500円・入会金無料/);
  });

  it("期間後はキャンペーン文と余分な空行が消え、店舗不明時はAbodyの〜になる", () => {
    const text = renderLineCopyTemplate(DEFAULT_TRIAL_BOOKING_MENU_TEMPLATE, {
      name: "和",
      storeName: "",
      host: "ひろむ",
      now: new Date("2027-01-25T00:00:00+09:00"),
    });
    assert.match(text, /Abodyのひろむです！/);
    assert.doesNotMatch(text, /キャンペーン/);
    assert.doesNotMatch(text, /\n{3,}/);
  });

  it("空・長すぎる文面は拒否する", () => {
    assert.equal(validateLineCopyBody("").ok, false);
    assert.equal(validateLineCopyBody("あ".repeat(2001)).ok, false);
    assert.equal(validateLineCopyBody("こんにちは").ok, true);
  });

  it("DB読み取り失敗時はnullでデフォルトにフォールバックできる", async () => {
    const broken = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => {
              throw new Error("no table");
            },
          }),
        }),
      }),
    };
    assert.equal(await loadLineCopyTemplate(broken as never, "trial_booking_menu_text"), null);
  });
});
