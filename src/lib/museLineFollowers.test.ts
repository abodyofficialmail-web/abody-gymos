import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aggregateLineFollowers } from "./museLineFollowers.ts";
import { countsAsMemberLineFollow } from "./lineTrialChannel.ts";

const stores = [
  { id: "s1", name: "新宿" },
  { id: "s2", name: "桜木町" },
];

describe("aggregateLineFollowers", () => {
  it("counts follows/unfollows/net per store and excludes trial channels", () => {
    const result = aggregateLineFollowers({
      stores,
      events: [
        { store_id: "s1", line_channel_key: "shinjuku", event_type: "follow" },
        { store_id: "s1", line_channel_key: "shinjuku", event_type: "follow" },
        { store_id: "s1", line_channel_key: "shinjuku", event_type: "unfollow" },
        // 体験用LINEは会員向けの数字に混ぜない
        { store_id: "s1", line_channel_key: "trial_shinjuku", event_type: "follow" },
        { store_id: "s2", line_channel_key: "sakuragicho", event_type: "unfollow" },
      ],
      snapshots: [],
      countsAsMemberLineFollow,
    });
    assert.equal(result.length, 2);
    assert.deepEqual(
      result.map((r) => [r.store_name, r.follows, r.unfollows, r.net]),
      [
        ["新宿", 2, 1, 1],
        ["桜木町", 0, 1, -1],
      ]
    );
  });

  it("uses the latest snapshot per store and null when missing", () => {
    const result = aggregateLineFollowers({
      stores,
      events: [],
      snapshots: [
        { store_id: "s1", snapshot_date: "2026-12-30", followers_count: 108, blocks: 19 },
        { store_id: "s1", snapshot_date: "2027-01-01", followers_count: 109, blocks: 19 },
        { store_id: "s1", snapshot_date: "2026-12-31", followers_count: 999, blocks: 99 },
      ],
      countsAsMemberLineFollow,
    });
    assert.equal(result[0].followers_latest, 109);
    assert.equal(result[0].followers_latest_date, "2027-01-01");
    assert.equal(result[0].blocks_latest, 19);
    assert.equal(result[1].followers_latest, null);
    assert.equal(result[1].followers_latest_date, null);
    assert.equal(result[1].blocks_latest, null);
  });

  it("puts events without a known store in an unknown bucket only when present", () => {
    const result = aggregateLineFollowers({
      stores,
      events: [{ store_id: null, line_channel_key: "default", event_type: "follow" }],
      snapshots: [],
      countsAsMemberLineFollow,
    });
    assert.equal(result.length, 3);
    assert.equal(result[2].store_id, null);
    assert.equal(result[2].follows, 1);
    assert.equal(result[2].net, 1);
  });
});
