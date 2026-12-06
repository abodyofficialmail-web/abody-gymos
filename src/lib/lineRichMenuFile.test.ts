import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { actionSummary, menuFolderName, quietTrialBookingTap, richMenuCreateBody, validateRichMenu } from "./lineRichMenuFile.ts";

const menu = {
  name: "上野",
  chatBarText: "メニュー",
  selected: true,
  size: { width: 2500, height: 1686 },
  areas: [
    {
      bounds: { x: 0, y: 0, width: 2500, height: 843 },
      action: { type: "message", text: "立地" },
    },
  ],
};

describe("line rich menu files", () => {
  it("keeps Japanese names and avoids folder collisions", () => {
    const used = new Set<string>();
    assert.equal(menuFolderName("立地", used), "立地");
    assert.equal(menuFolderName("立地", used), "立地-2");
    assert.equal(menuFolderName("a/b", used), "a b");
  });

  it("sends only the fields LINE accepts", () => {
    const body = richMenuCreateBody(menu);
    assert.equal("richMenuId" in body, false);
    assert.equal(body.name, "上野");
    assert.equal(body.areas[0].action.text, "立地");
  });

  it("rejects a tap area outside the image", () => {
    const broken = structuredClone(menu);
    broken.areas[0].bounds.width = 3000;
    assert.equal(validateRichMenu(broken).length > 0, true);
    assert.equal(validateRichMenu(menu).length, 0);
    assert.match(actionSummary(menu.areas[0].action), /立地/);
  });

  it("turns the trial booking tap into a silent postback", () => {
    const quiet = quietTrialBookingTap({
      type: "message",
      text: "初回の無料体験希望ですね！😊\n新宿店とオンラインどちらご希望でしょうか？",
    });
    assert.deepEqual(quiet, { type: "postback", data: "trial-book" });
    assert.equal(quietTrialBookingTap({ type: "message", text: "立地" }).type, "message");
  });
});