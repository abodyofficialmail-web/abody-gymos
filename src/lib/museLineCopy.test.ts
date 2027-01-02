import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_TRIAL_BOOKING_MENU_TEMPLATE,
  DEFAULT_TRIAL_GREETING_BOOKING_TEMPLATE,
  DEFAULT_TRIAL_GREETING_TEMPLATE,
  TRIAL_GREETING_BOOKING_COPY_KEY,
  TRIAL_GREETING_COPY_KEY,
  loadLineCopyTemplate,
  loadLineCopyTemplateWithDiagnostics,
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

  it("挨拶文テンプレートは表示名・店舗・キャンペーンを置換する", () => {
    assert.equal(TRIAL_GREETING_COPY_KEY, "trial_greeting_text");
    assert.equal(TRIAL_GREETING_BOOKING_COPY_KEY, "trial_greeting_booking_text");
    const during = renderLineCopyTemplate(DEFAULT_TRIAL_GREETING_TEMPLATE, {
      name: "和",
      storeName: "新宿",
      now: new Date("2027-01-24T23:59:00+09:00"),
    });
    assert.match(during, /^和さん、友だち追加ありがとうございます😊\n通い放題パーソナルジムAbody新宿店です！/);
    assert.match(during, /初月500円・入会金無料です（各店舗先着10名）。/);
    assert.match(during, /📍西新宿駅から徒歩4分/);
    const after = renderLineCopyTemplate(DEFAULT_TRIAL_GREETING_TEMPLATE, {
      name: "和",
      storeName: "",
      now: new Date("2027-01-25T00:00:00+09:00"),
    });
    assert.match(after, /通い放題パーソナルジムAbodyです！/);
    assert.doesNotMatch(after, /キャンペーン|\n{3,}/);
    assert.equal(
      DEFAULT_TRIAL_GREETING_BOOKING_TEMPLATE,
      "すぐに予約したい方は、下のメニュー「無料体験予約」からどうぞ。",
    );
  });

  it("空・長すぎる文面は拒否する", () => {
    assert.equal(validateLineCopyBody("").ok, false);
    assert.equal(validateLineCopyBody("あ".repeat(2001)).ok, false);
    assert.equal(validateLineCopyBody("こんにちは").ok, true);
  });

  it("DB読み取り失敗時はnullでデフォルトにフォールバックでき、診断にエラーが残る", async () => {
    const broken = {
      from: () => ({
        select: async () => {
          throw new Error("no table");
        },
      }),
    };
    assert.equal(await loadLineCopyTemplate(broken as never, "trial_booking_menu_text"), null);
    const diag = await loadLineCopyTemplateWithDiagnostics(broken as never, "trial_booking_menu_text");
    assert.equal(diag.template, null);
    assert.match(diag.dbError ?? "", /no table/);
  });

  it("保存済み行をkey一致で読み、他keyの行は無視する", async () => {
    const client = {
      from: () => ({
        select: async () => ({
          data: [
            { key: "other", body: "別文面", updated_at: "2027-01-01T00:00:00Z" },
            { key: "trial_booking_menu_text", body: "保存した文面", updated_at: "2027-01-01T06:00:00Z" },
          ],
          error: null,
        }),
      }),
    };
    const diag = await loadLineCopyTemplateWithDiagnostics(client as never, "trial_booking_menu_text");
    assert.equal(diag.template?.body, "保存した文面");
    assert.equal(diag.template?.updatedAt, "2027-01-01T06:00:00Z");
    assert.equal(diag.dbError, null);
    assert.equal(diag.rowCount, 2);
  });

  it("行が無い場合はエラーではなくrowCountで分かる", async () => {
    const client = { from: () => ({ select: async () => ({ data: [], error: null }) }) };
    const diag = await loadLineCopyTemplateWithDiagnostics(client as never, "trial_booking_menu_text");
    assert.equal(diag.template, null);
    assert.equal(diag.dbError, null);
    assert.equal(diag.rowCount, 0);
  });

  it("PostgRESTエラーオブジェクトのcode/messageを診断に残す", async () => {
    const client = {
      from: () => ({
        select: async () => ({ data: null, error: { code: "42P01", message: "relation does not exist" } }),
      }),
    };
    const diag = await loadLineCopyTemplateWithDiagnostics(client as never, "trial_booking_menu_text");
    assert.match(diag.dbError ?? "", /42P01/);
    assert.match(diag.dbError ?? "", /relation does not exist/);
  });
});
