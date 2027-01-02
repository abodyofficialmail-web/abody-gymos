import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPhase1PilotEnabled, isPhase1PilotMemberCode } from "./phase1Pilot.ts";

describe("phase1 pilot", () => {
  it("allows only EBI020", () => {
    assert.equal(isPhase1PilotMemberCode("EBI020", undefined), true);
    assert.equal(isPhase1PilotMemberCode("ebi-020", undefined), true);
    assert.equal(isPhase1PilotMemberCode("EBI０２０", undefined), true);
    assert.equal(isPhase1PilotMemberCode("EBI 020", undefined), true);
    assert.equal(isPhase1PilotMemberCode("EBI_020", undefined), true);
    assert.equal(isPhase1PilotMemberCode("SAK015", undefined), false);
    assert.equal(isPhase1PilotMemberCode("", undefined), false);
    assert.equal(isPhase1PilotMemberCode(null, undefined), false);
  });

  it("can be stopped by env", () => {
    assert.equal(isPhase1PilotEnabled(undefined), true);
    assert.equal(isPhase1PilotEnabled("true"), true);
    assert.equal(isPhase1PilotEnabled("false"), false);
    assert.equal(isPhase1PilotMemberCode("EBI020", "false"), false);
  });
});
