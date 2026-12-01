import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSakuragichoSameDayFreeze } from "./sakuragichoTodayFreeze.ts";

const NOW = "2026-10-19T00:59:00.000Z";

describe("isSakuragichoSameDayFreeze", () => {
  it("stops Sakuragicho on the freeze date while that day is still today", () => {
    assert.equal(
      isSakuragichoSameDayFreeze({ storeName: "桜木町", dateYmd: "2026-10-19", nowIso: NOW }),
      true
    );
  });

  it("leaves other stores and other dates open", () => {
    assert.equal(
      isSakuragichoSameDayFreeze({ storeName: "恵比寿", dateYmd: "2026-10-19", nowIso: NOW }),
      false
    );
    assert.equal(
      isSakuragichoSameDayFreeze({ storeName: "桜木町", dateYmd: "2026-10-20", nowIso: NOW }),
      false
    );
  });

  it("expires after the freeze date", () => {
    assert.equal(
      isSakuragichoSameDayFreeze({
        storeName: "桜木町",
        dateYmd: "2026-10-19",
        nowIso: "2026-10-19T15:00:00.000Z",
      }),
      false
    );
  });
});
