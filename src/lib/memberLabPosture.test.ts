import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  parsePostureType,
  postureConfidenceLabel,
  postureSourceKey,
  sanitizeMemberLabPosture,
} from "./memberLabPosture.ts";

describe("parsePostureType", () => {
  it("maps the three standing types and speech variants", () => {
    assert.equal(parsePostureType("kypho_lordosis"), "kypho_lordosis");
    assert.equal(parsePostureType("カイフォシス・ロードシス"), "kypho_lordosis");
    assert.equal(parsePostureType("スウェイ"), "sway");
    assert.equal(parsePostureType("sway"), "sway");
    assert.equal(parsePostureType("スウェイバック"), "sway_back");
    assert.equal(parsePostureType("sway-back"), "sway_back");
    assert.equal(parsePostureType(""), "unclear");
  });
});

describe("sanitizeMemberLabPosture", () => {
  it("keeps the type, tight muscles, and training notes", () => {
    const result = sanitizeMemberLabPosture({
      posture_type: "カイフォシス・ロードシス",
      summary: "  頭が前に出て、背中が丸く見えやすい。  ",
      observations: [{ region: "頭・頸部", finding: "耳が肩より前に見える" }],
      tight: [{ target: "大胸筋", why: "肩が前に入りやすい" }],
      stretch: ["胸鎖乳突筋（頭が前）"],
      strengthen: [{ muscle: "下部僧帽筋", reason: "肩甲骨を後ろへ" }],
      limits: "右横が無く、骨盤の前後は仮説",
      confidence: 1.4,
    });

    assert.ok(result);
    assert.equal(result.posture_type, "kypho_lordosis");
    assert.equal(result.posture_label, "カイフォシス・ロードシス");
    assert.equal(result.summary, "頭が前に出て、背中が丸く見えやすい。");
    assert.deepEqual(result.tight, [{ target: "大胸筋", why: "肩が前に入りやすい" }]);
    assert.deepEqual(result.release, [{ target: "胸鎖乳突筋", why: "頭が前" }]);
    assert.deepEqual(result.strengthen, [{ target: "下部僧帽筋", why: "肩甲骨を後ろへ" }]);
    assert.equal(result.confidence, 1);
  });

  it("reads a nested payload and rejects an empty one", () => {
    const nested = sanitizeMemberLabPosture({
      analysis: { posture_type: "sway_back", summary: "骨盤が前に出やすい。", confidence: 0.4 },
    });
    assert.equal(nested?.posture_type, "sway_back");
    assert.equal(sanitizeMemberLabPosture({ summary: "  ", tight: [] }), null);
    assert.equal(sanitizeMemberLabPosture(null), null);
  });
});

describe("postureConfidenceLabel", () => {
  it("labels how firmly the photo can be read", () => {
    assert.equal(postureConfidenceLabel(0.8), "写真から読み取りやすい");
    assert.equal(postureConfidenceLabel(0.5), "一部は仮説");
    assert.equal(postureConfidenceLabel(0.2), "写真だけでは断定しにくい");
  });
});

describe("postureSourceKey", () => {
  it("changes when the photo set is updated", () => {
    const base = {
      front_path: "m/2026-10-31/front.jpg",
      back_path: null,
      side_left_path: null,
      side_right_path: null,
      updated_at: "2026-10-31T01:00:00.000Z",
    };
    const first = postureSourceKey(base);
    const second = postureSourceKey({ ...base, updated_at: "2026-10-31T02:00:00.000Z" });
    assert.notEqual(first, second);
    assert.match(first, /front\.jpg\|\|\|/);
  });
});
