import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  rowsToRelease,
  trialConfirmCustomerLine,
  trialConfirmTrainerGroupLine,
  trialSlotLabel,
} from "./trialBookingConfirm.ts";

describe("trial booking confirm", () => {
  it("releases only the other unheld preferences for the same LINE user", () => {
    const ids = rowsToRelease(
      [
        { id: "a", status: "confirmed", blocks_capacity: false, notes: "created_from=trial_line_ueno|line=U1|rank=1" },
        { id: "b", status: "confirmed", blocks_capacity: false, notes: "created_from=trial_line_ueno|line=U1|rank=2" },
        { id: "c", status: "confirmed", blocks_capacity: true, notes: "created_from=trial_line_ueno|line=U1|rank=3" },
        { id: "d", status: "confirmed", blocks_capacity: false, notes: "created_from=trial_line_ueno|line=U9|rank=1" },
      ],
      "a",
      "U1"
    );
    assert.deepEqual(ids, ["b"]);
  });

  it("writes the confirmed time for the customer and the trainer group", () => {
    const slot = trialSlotLabel("2026-12-05T02:30:00.000Z", "2026-12-05T03:00:00.000Z");
    assert.equal(slot, "12月5日（土） 11:30〜12:00");
    const customer = trialConfirmCustomerLine({
      storeName: "上野",
      name: "テスト",
      kind: "トレーニングとストレッチ",
      startAt: "2026-12-05T02:30:00.000Z",
      endAt: "2026-12-05T03:00:00.000Z",
      trainerName: "山田",
    });
    assert.match(customer, /【ご予約確定】/);
    assert.match(customer, /店舗：上野店/);
    assert.match(customer, /担当：山田/);
    assert.match(customer, /台東4丁目31-5/);
    const group = trialConfirmTrainerGroupLine({
      storeName: "上野",
      name: "テスト",
      phone: "09066743843",
      kind: "トレーニングとストレッチ",
      startAt: "2026-12-05T02:30:00.000Z",
      endAt: "2026-12-05T03:00:00.000Z",
      trainerName: "山田",
    });
    assert.match(group, /【体験予約が確定しました】/);
    assert.match(group, /電話：09066743843/);
    assert.match(group, /担当：山田/);
  });
});
