import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { JANUARY_EARLY_ACCESS_CODES } from "./januaryEarlyAccess.ts";

const JANUARY_EARLY_LINE_MESSAGE = readFileSync(new URL("./januaryEarlyLine.ts", import.meta.url), "utf8");

describe("january early line", () => {
  it("sends the requested notice only to the remaining early-access members", () => {
    assert.equal(JANUARY_EARLY_ACCESS_CODES.length, 61);
    assert.equal(JANUARY_EARLY_ACCESS_CODES.includes("UEN013"), true);
    assert.equal(JANUARY_EARLY_ACCESS_CODES.includes("EBI027"), false);
    assert.equal(JANUARY_EARLY_ACCESS_CODES.includes("FUK001"), false);
    assert.match(JANUARY_EARLY_LINE_MESSAGE, /1月分のご予約を先行開放いたしました/);
    assert.match(JANUARY_EARLY_LINE_MESSAGE, /1月1日〜1月3日の年始3日間は全店お休み/);
    assert.equal(JANUARY_EARLY_LINE_MESSAGE.includes("12月30日"), false);
  });
});
