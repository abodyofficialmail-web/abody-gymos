import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { groupTrialBookingRows, type TrialBookingRow } from "./trialBookingInbox.ts";

const stores = new Map([["store-ueno", "上野"]]);

function row(partial: Partial<TrialBookingRow> & Pick<TrialBookingRow, "id" | "start_at" | "notes">): TrialBookingRow {
  return {
    guest_name: "テスト・第1希望",
    end_at: partial.start_at,
    status: "confirmed",
    blocks_capacity: false,
    created_at: "2026-12-04T09:00:00.000Z",
    store_id: "store-ueno",
    ...partial,
  };
}

describe("groupTrialBookingRows", () => {
  it("groups three preferences for one LINE user", () => {
    const cards = groupTrialBookingRows(
      [
        row({
          id: "a",
          guest_name: "テスト・第1希望",
          start_at: "2026-12-10T01:00:00.000Z",
          notes: "created_from=trial_line_ueno|line=U1|rank=1|kind=both|phone=09012345678|choices=a",
        }),
        row({
          id: "b",
          guest_name: "テスト・第2希望",
          start_at: "2026-12-11T05:00:00.000Z",
          created_at: "2026-12-04T09:00:01.000Z",
          notes: "created_from=trial_line_ueno|line=U1|rank=2|kind=both|phone=09012345678|choices=a",
        }),
        row({
          id: "c",
          guest_name: "テスト・第3希望",
          start_at: "2026-12-12T09:00:00.000Z",
          notes: "created_from=trial_line_ueno|line=U1|rank=3|kind=both|phone=09012345678|choices=a",
        }),
      ],
      stores
    );
    assert.equal(cards.length, 1);
    assert.equal(cards[0]?.name, "テスト");
    assert.equal(cards[0]?.phone, "09012345678");
    assert.equal(cards[0]?.kind, "トレーニングとストレッチ");
    assert.equal(cards[0]?.storeName, "上野");
    assert.equal(cards[0]?.held, false);
    assert.equal(cards[0]?.trainerName, "");
    assert.deepEqual(
      cards[0]?.choices.map((choice) => choice.reservationId),
      ["a", "b", "c"]
    );
    assert.deepEqual(
      cards[0]?.choices.map((choice) => choice.rank),
      [1, 2, 3]
    );
    assert.equal(cards[0]?.choices[0]?.label, "12/10（木） 10:00");
    assert.equal(cards[0]?.via, "line");
  });

  it("keeps each Instagram booking separate", () => {
    const cards = groupTrialBookingRows(
      [
        row({
          id: "a",
          guest_name: "佐藤・第1希望",
          start_at: "2026-12-10T01:00:00.000Z",
          notes: "created_from=trial_line_shinjuku|ig=one|rank=1|kind=training|phone=09011112222|email=sato@example.com|join=TB-ABCD2345|choices=a",
        }),
        row({
          id: "b",
          guest_name: "佐藤・第2希望",
          start_at: "2026-12-11T01:00:00.000Z",
          notes: "created_from=trial_line_shinjuku|ig=one|rank=2|kind=training|phone=09011112222|choices=a",
        }),
        row({
          id: "c",
          guest_name: "鈴木・第1希望",
          start_at: "2026-12-12T01:00:00.000Z",
          notes: "created_from=trial_line_shinjuku|ig=two|rank=1|kind=stretch|phone=09033334444|choices=b",
        }),
      ],
      new Map([["store-ueno", "新宿"]])
    );
    assert.equal(cards.length, 2);
    assert.equal(cards.find((card) => card.name === "佐藤")?.via, "instagram");
    assert.equal(cards.find((card) => card.name === "佐藤")?.phone, "09011112222");
    assert.equal(cards.find((card) => card.name === "佐藤")?.email, "sato@example.com");
    assert.equal(cards.find((card) => card.name === "佐藤")?.choices.length, 2);
    assert.equal(cards.find((card) => card.name === "鈴木")?.phone, "09033334444");
  });

  it("marks a preference as held when the slot is blocked", () => {
    const cards = groupTrialBookingRows(
      [
        row({
          id: "a",
          start_at: "2026-12-10T01:00:00.000Z",
          blocks_capacity: true,
          trainer_id: "trainer-1",
          notes: "created_from=trial_line_ueno|line=U2|rank=1|kind=training|phone=|choices=a",
        }),
      ],
      stores,
      new Map([["trainer-1", "山田"]])
    );
    assert.equal(cards[0]?.held, true);
    assert.equal(cards[0]?.trainerName, "山田");
    assert.equal(cards[0]?.kind, "トレーニング");
    assert.equal(cards[0]?.phone, "");
  });
});
