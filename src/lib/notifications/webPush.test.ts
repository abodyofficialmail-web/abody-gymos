import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { endpointHash, isExpiredPushStatus } from "./webPush.ts";

describe("web push helpers", () => {
  it("hashes endpoints without returning the endpoint", () => {
    const endpoint = "https://push.example.test/subscription/secret";
    const hash = endpointHash(endpoint);
    assert.equal(hash.length, 64);
    assert.equal(hash.includes(endpoint), false);
    assert.equal(hash, endpointHash(endpoint));
  });

  it("detects expired subscriptions", () => {
    assert.equal(isExpiredPushStatus(404), true);
    assert.equal(isExpiredPushStatus(410), true);
    assert.equal(isExpiredPushStatus(500), false);
    assert.equal(isExpiredPushStatus(undefined), false);
  });
});
