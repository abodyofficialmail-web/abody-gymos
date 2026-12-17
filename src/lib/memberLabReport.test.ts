import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { acceptReportCopy, allowedReportNumbers, reportHasSignal, type LabReportFacts } from "./memberLabReport.ts";

const facts: LabReportFacts = {
  monthLabel: "12月",
  visitCount: 6,
  totalMinutes: 180,
  visitGoal: 8,
  goalRate: 75,
  personalBestCount: 1,
  highlights: [
    { name: "ベンチプレス", firstKg: 30, monthMaxKg: 50, priorBestKg: 40, growthKg: 20, updated: true },
  ],
  parts: [{ part: "胸", count: 3 }],
  weight: null,
  bodyFat: null,
  trainerComments: ["胸の動きが安定していました"],
};

describe("report copy checks", () => {
  it("keeps a summary that uses only the given numbers", () => {
    const allowed = allowedReportNumbers(facts);
    const accepted = acceptReportCopy({
      summary: "12月は6回来店し、ベンチプレスは40kgから50kgまで伸びました。",
      nextFocus: "来月は胸を同じ回数で続けましょう。",
      allowedNumbers: allowed,
      knownWords: ["ベンチプレス", "胸", "来店"],
    });
    assert.equal(accepted?.summary.includes("6回"), true);
    assert.equal(accepted?.nextFocus, "来月は胸を同じ回数で続けましょう。");
  });

  it("drops a summary that invents a ranking or an unknown number", () => {
    const allowed = allowedReportNumbers(facts);
    assert.equal(
      acceptReportCopy({
        summary: "12月は6回来店し、会員ランキングで上位に入りました。",
        nextFocus: "",
        allowedNumbers: allowed,
        knownWords: ["来店"],
      }),
      null
    );
    assert.equal(
      acceptReportCopy({
        summary: "12月は6回来店し、ベンチプレスは99kgまで伸びました。",
        nextFocus: "",
        allowedNumbers: allowed,
        knownWords: ["ベンチプレス"],
      }),
      null
    );
  });

  it("does not ask for a summary when the month has no record", () => {
    assert.equal(
      reportHasSignal({ ...facts, visitCount: 0, highlights: [], parts: [], trainerComments: [], personalBestCount: 0 }),
      false
    );
  });
});
