import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isMuseLineSendEnabled,
  museAuthScope,
  museCapabilities,
  requireMuseAuth,
  timingSafeEqualString,
} from "./museApiAuth.ts";
import { parseMuseDateRange, parseMusePagination } from "./museApi.ts";

const env = {
  MUSE_API_KEY_READ: "read-key-0123456789",
  MUSE_API_KEY_WRITE: "write-key-0123456789",
};

function req(token?: string): Request {
  return new Request("https://example.test/api/muse/health", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

describe("museApiAuth", () => {
  it("compares keys in constant time and rejects empties", () => {
    assert.equal(timingSafeEqualString("abc", "abc"), true);
    assert.equal(timingSafeEqualString("abc", "abd"), false);
    assert.equal(timingSafeEqualString("", ""), false);
    assert.equal(timingSafeEqualString("abc", ""), false);
  });

  it("grants read scope to the read key and write scope to the write key", () => {
    assert.equal(museAuthScope(req(env.MUSE_API_KEY_READ), env), "read");
    assert.equal(museAuthScope(req(env.MUSE_API_KEY_WRITE), env), "write");
    assert.equal(museAuthScope(req("wrong"), env), null);
    assert.equal(museAuthScope(req(), env), null);
  });

  it("fails closed when env keys are missing", () => {
    const empty = {};
    assert.deepEqual(requireMuseAuth(req("anything"), "read", empty), {
      ok: false,
      status: 503,
      error: "muse_api_not_configured",
    });
    assert.deepEqual(requireMuseAuth(req("anything"), "write", empty), {
      ok: false,
      status: 503,
      error: "muse_write_key_not_configured",
    });
    assert.deepEqual(museCapabilities(empty), {
      read_configured: false,
      write_configured: false,
      line_send_enabled: false,
    });
  });

  it("requires the write key for write operations", () => {
    assert.deepEqual(requireMuseAuth(req(env.MUSE_API_KEY_READ), "write", env), {
      ok: false,
      status: 403,
      error: "write_key_required",
    });
    assert.deepEqual(requireMuseAuth(req(env.MUSE_API_KEY_WRITE), "write", env), {
      ok: true,
      scope: "write",
    });
    assert.deepEqual(requireMuseAuth(req(env.MUSE_API_KEY_WRITE), "read", env), {
      ok: true,
      scope: "write",
    });
    assert.equal(requireMuseAuth(req("nope"), "read", env).ok, false);
  });

  it("only enables LINE sending with an explicit true", () => {
    assert.equal(isMuseLineSendEnabled({ MUSE_LINE_SEND_ENABLED: "true" }), true);
    assert.equal(isMuseLineSendEnabled({ MUSE_LINE_SEND_ENABLED: " TRUE " }), true);
    assert.equal(isMuseLineSendEnabled({ MUSE_LINE_SEND_ENABLED: "false" }), false);
    assert.equal(isMuseLineSendEnabled({}), false);
  });
});

describe("museApi date range / pagination", () => {
  it("builds a JST range with an exclusive end", () => {
    const parsed = parseMuseDateRange(
      new URLSearchParams("from=2027-01-04&to=2027-01-18"),
      62
    );
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.range.fromIso, "2027-01-04T00:00:00+09:00");
      assert.equal(parsed.range.toExclusiveIso, "2027-01-19T00:00:00+09:00");
      assert.equal(parsed.range.toExclusiveYmd, "2027-01-19");
    }
  });

  it("rejects invalid, reversed, and over-long ranges", () => {
    assert.equal(parseMuseDateRange(new URLSearchParams("from=2027-13-01"), 62).ok, false);
    assert.equal(
      parseMuseDateRange(new URLSearchParams("from=2027-01-10&to=2027-01-09"), 62).ok,
      false
    );
    assert.equal(
      parseMuseDateRange(new URLSearchParams("from=2027-01-01&to=2027-12-31"), 62).ok,
      false
    );
  });

  it("clamps pagination", () => {
    assert.deepEqual(parseMusePagination(new URLSearchParams(""), 100, 500), {
      limit: 100,
      offset: 0,
    });
    assert.deepEqual(
      parseMusePagination(new URLSearchParams("limit=9999&offset=-5"), 100, 500),
      { limit: 500, offset: 0 }
    );
  });
});
