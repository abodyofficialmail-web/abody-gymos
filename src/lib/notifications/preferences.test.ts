import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  canSendNotification,
  isInQuietHours,
} from "./preferences.ts";

describe("notification preferences", () => {
  it("respects category switches", () => {
    assert.deepEqual(
      canSendNotification({
        preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, support_reply_enabled: false },
        category: "support_reply",
        sentThisWeek: 0,
      }),
      { ok: false, reason: "disabled" }
    );
  });

  it("respects quiet hours across midnight in Asia/Tokyo", () => {
    const preferences = {
      ...DEFAULT_NOTIFICATION_PREFERENCES,
      quiet_start: "22:00",
      quiet_end: "07:00",
    };
    assert.equal(isInQuietHours(preferences, new Date("2027-01-02T14:30:00.000Z")), true);
    assert.equal(isInQuietHours(preferences, new Date("2027-01-02T03:00:00.000Z")), false);
  });

  it("respects weekly limit but allows test notifications", () => {
    assert.deepEqual(
      canSendNotification({
        preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, max_per_week: 2 },
        category: "support_reply",
        sentThisWeek: 2,
      }),
      { ok: false, reason: "weekly_limit" }
    );
    assert.deepEqual(
      canSendNotification({
        preferences: { ...DEFAULT_NOTIFICATION_PREFERENCES, max_per_week: 0 },
        category: "test",
        sentThisWeek: 99,
      }),
      { ok: true }
    );
  });
});
