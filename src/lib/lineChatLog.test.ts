import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lineChatBody } from "./lineChatLog.ts";

describe("lineChatBody", () => {
  it("本文のあるテキストを残す", () => {
    assert.equal(lineChatBody({ type: "text", text: " お願いします！ " }), "お願いします！");
  });

  it("空のテキストは残さない", () => {
    assert.equal(lineChatBody({ type: "text", text: "  " }), null);
  });

  it("画像は本文を持たない", () => {
    assert.equal(lineChatBody({ type: "image", id: "1" }), null);
  });

  it("ファイル名を残す", () => {
    assert.equal(lineChatBody({ type: "file", fileName: "予約.png" }), "予約.png");
  });
});
