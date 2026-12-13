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

  it("releases only the other preferences from the same Instagram booking", () => {
    const ids = rowsToRelease(
      [
        { id: "a", status: "confirmed", blocks_capacity: false, notes: "created_from=trial_line_shinjuku|ig=one|rank=1" },
        { id: "b", status: "confirmed", blocks_capacity: false, notes: "created_from=trial_line_shinjuku|ig=one|rank=2" },
        { id: "c", status: "confirmed", blocks_capacity: false, notes: "created_from=trial_line_shinjuku|ig=two|rank=1" },
      ],
      "a",
      "one"
    );
    assert.deepEqual(ids, ["b"]);
  });

  it("writes the confirmed time for the customer and the trainer group", () => {
    const slot = trialSlotLabel("2026-12-05T02:30:00.000Z", "2026-12-05T03:00:00.000Z");
    assert.equal(slot, "12月5日（土） 11:30〜12:00");
    const customer = trialConfirmCustomerLine({
      name: "テスト",
      startAt: "2026-12-05T02:30:00.000Z",
      endAt: "2026-12-05T03:00:00.000Z",
    });
    assert.match(customer, /^テスト様/);
    assert.match(customer, /Abodyのひろむです/);
    assert.match(customer, /日時：12月5日　（土）11:30〜12:00/);
    assert.match(customer, /美容室【EIGHT】/);
    assert.match(customer, /東京メトロ日比谷線上野駅徒歩7分$/);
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
    const unassigned = trialConfirmTrainerGroupLine({
      storeName: "新宿",
      name: "松浦大樹",
      phone: "",
      kind: "トレーニングとストレッチ",
      startAt: "2026-12-20T05:00:00.000Z",
      endAt: "2026-12-20T06:00:00.000Z",
      trainerName: "",
    });
    assert.match(unassigned, /日時：12月20日（日） 14:00〜15:00/);
    assert.doesNotMatch(unassigned, /担当/);
    const shinjuku = trialConfirmCustomerLine({
      name: "テスト",
      storeName: "新宿",
      startAt: "2026-12-05T02:30:00.000Z",
      endAt: "2026-12-05T03:00:00.000Z",
    });
    assert.match(shinjuku, /新宿店パーソナルorスタジオ/);
    assert.match(shinjuku, /Abodyのひろむです/);
    assert.match(shinjuku, /📍住所\n東京都新宿区西新宿7-22-39興亜第二マンション401/);
    assert.match(shinjuku, /マイバスケットの裏の奥のマンションです！ドアから奥進んでもらいますとエレベーターございますので4階401号室までお越しください！$/);
    assert.doesNotMatch(shinjuku, /美容室【EIGHT】/);
    const sakuragicho = trialConfirmCustomerLine({
      name: "テスト",
      storeName: "桜木町",
      startAt: "2026-12-05T02:30:00.000Z",
      endAt: "2026-12-05T03:00:00.000Z",
    });
    assert.match(sakuragicho, /桜木町店パーソナルorスタジオ/);
    assert.match(sakuragicho, /Abodyのたけはるです/);
    assert.doesNotMatch(sakuragicho, /ひろむ/);
    assert.match(sakuragicho, /📍住所\n神奈川県横浜市中区野毛町2丁目59-4 パストラル野毛マリヤ201\n（JR桜木町駅徒歩4分）\n蕎麦屋の左側奥のエレベーターから2階に上がって奥の部屋がエーボディのジムになります！$/);
    assert.doesNotMatch(sakuragicho, /美容室【EIGHT】/);
    const ebisu = trialConfirmCustomerLine({
      name: "テスト",
      storeName: "恵比寿",
      startAt: "2026-12-05T02:30:00.000Z",
      endAt: "2026-12-05T03:00:00.000Z",
    });
    assert.match(ebisu, /恵比寿店パーソナルorスタジオ/);
    assert.match(ebisu, /Abodyのひろむです/);
    assert.match(ebisu, /📍住所\n\n〒150-0022\n東京都渋谷区恵比寿南1-14-9\nアルティｕｎ 304\n\n⚠️Googleマップに出てくる住所と異なりますので上記の住所までお越しください。$/);
    assert.doesNotMatch(ebisu, /美容室【EIGHT】/);
  });
});
