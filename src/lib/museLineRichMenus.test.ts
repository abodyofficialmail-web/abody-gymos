import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { summarizeRichMenuAction, summarizeRichMenus } from "./museLineRichMenus.ts";
import { actionSummary } from "./lineRichMenuFile.ts";

describe("summarizeRichMenuAction", () => {
  it("summarizes message / uri / postback / richmenuswitch actions", () => {
    assert.deepEqual(summarizeRichMenuAction({ type: "message", text: "体験希望" }, actionSummary), {
      type: "message",
      text: "体験希望",
      summary: "メッセージ「体験希望」",
    });
    assert.equal(
      summarizeRichMenuAction({ type: "uri", uri: "https://example.com" }, actionSummary).summary,
      "リンク https://example.com",
    );
    assert.equal(summarizeRichMenuAction({ type: "postback", data: "trial-book" }, actionSummary).data, "trial-book");
    assert.equal(
      summarizeRichMenuAction({ type: "richmenuswitch", richMenuAliasId: "menu-b" }, actionSummary).summary,
      "メニュー切替 menu-b",
    );
    assert.deepEqual(summarizeRichMenuAction(undefined, actionSummary), { type: "", summary: "未設定" });
  });
});

describe("summarizeRichMenus", () => {
  it("marks the default menu and attaches aliases per menu", () => {
    const result = summarizeRichMenus({
      menus: [
        {
          richMenuId: "m1",
          name: "通常メニュー",
          chatBarText: "メニュー",
          selected: true,
          size: { width: 2500, height: 1686 },
          areas: [
            { bounds: { x: 0, y: 0, width: 1250, height: 843 }, action: { type: "uri", uri: "https://example.com" } },
            { action: { type: "message", text: "予約" } },
          ],
        },
        { richMenuId: "m2", name: "予備", chatBarText: "開く", selected: false, areas: [] },
      ],
      aliases: [{ richMenuAliasId: "main", richMenuId: "m1" }],
      defaultId: "m1",
      actionSummary,
    });
    assert.equal(result.length, 2);
    assert.equal(result[0].is_default, true);
    assert.deepEqual(result[0].aliases, ["main"]);
    assert.deepEqual(result[0].size, { width: 2500, height: 1686 });
    assert.equal(result[0].areas[0].action.summary, "リンク https://example.com");
    assert.equal(result[0].areas[1].bounds, null);
    assert.equal(result[1].is_default, false);
    assert.equal(result[1].size, null);
    assert.deepEqual(result[1].aliases, []);
  });

  it("handles empty input", () => {
    assert.deepEqual(summarizeRichMenus({ menus: [], aliases: [], defaultId: "", actionSummary }), []);
  });
});
