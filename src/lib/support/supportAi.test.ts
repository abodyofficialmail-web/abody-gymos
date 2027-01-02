import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseSupportAiResult } from "./supportAi.ts";

describe("parseSupportAiResult", () => {
  it("accepts a valid result", () => {
    assert.deepEqual(
      parseSupportAiResult({
        category: "reservation",
        priority: "normal",
        summary: "予約変更の相談",
        draft_reply: "確認します。",
        confidence: 0.8,
        needs_human_reason: null,
      }),
      {
        category: "reservation",
        priority: "normal",
        summary: "予約変更の相談",
        draft_reply: "確認します。",
        confidence: 0.8,
        needs_human_reason: null,
      }
    );
  });

  it("rejects invalid JSON, category and confidence", () => {
    assert.equal(parseSupportAiResult("not json"), null);
    assert.equal(
      parseSupportAiResult({
        category: "unknown",
        priority: "normal",
        summary: "x",
        draft_reply: "y",
        confidence: 0.5,
      }),
      null
    );
    assert.equal(
      parseSupportAiResult({
        category: "general",
        priority: "normal",
        summary: "x",
        draft_reply: "y",
        confidence: 2,
      }),
      null
    );
  });
});
