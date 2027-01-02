export type NotificationCategory =
  | "support_reply"
  | "reservation"
  | "karte"
  | "weight"
  | "meal"
  | "important"
  | "test";

export type NotificationPreferences = {
  support_reply_enabled: boolean;
  reservation_enabled: boolean;
  karte_enabled: boolean;
  weight_enabled: boolean;
  meal_enabled: boolean;
  important_enabled: boolean;
  quiet_start: string | null;
  quiet_end: string | null;
  max_per_week: number;
  timezone: string;
};

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  support_reply_enabled: true,
  reservation_enabled: false,
  karte_enabled: false,
  weight_enabled: false,
  meal_enabled: false,
  important_enabled: true,
  quiet_start: null,
  quiet_end: null,
  max_per_week: 7,
  timezone: "Asia/Tokyo",
};

const CATEGORY_FIELD: Record<Exclude<NotificationCategory, "test">, keyof NotificationPreferences> = {
  support_reply: "support_reply_enabled",
  reservation: "reservation_enabled",
  karte: "karte_enabled",
  weight: "weight_enabled",
  meal: "meal_enabled",
  important: "important_enabled",
};

function minutesOfDay(value: string | null | undefined): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(String(value ?? ""));
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function isInQuietHours(
  preferences: Pick<NotificationPreferences, "quiet_start" | "quiet_end" | "timezone">,
  now = new Date()
): boolean {
  const start = minutesOfDay(preferences.quiet_start);
  const end = minutesOfDay(preferences.quiet_end);
  if (start == null || end == null || start === end) return false;

  let hour = now.getHours();
  let minute = now.getMinutes();
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: preferences.timezone || "Asia/Tokyo",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    hour = Number(parts.find((part) => part.type === "hour")?.value ?? hour);
    minute = Number(parts.find((part) => part.type === "minute")?.value ?? minute);
  } catch {
    // 不正なtimezoneではサーバー時刻で判定する。
  }
  const current = hour * 60 + minute;
  return start < end ? current >= start && current < end : current >= start || current < end;
}

export function canSendNotification(params: {
  preferences: NotificationPreferences;
  category: NotificationCategory;
  sentThisWeek: number;
  now?: Date;
}): { ok: true } | { ok: false; reason: "disabled" | "quiet_hours" | "weekly_limit" } {
  const { preferences, category, sentThisWeek } = params;
  if (category !== "test") {
    const field = CATEGORY_FIELD[category];
    if (!preferences[field]) return { ok: false, reason: "disabled" };
  }
  if (category !== "test" && category !== "important" && isInQuietHours(preferences, params.now)) {
    return { ok: false, reason: "quiet_hours" };
  }
  if (category !== "test" && sentThisWeek >= Math.max(0, preferences.max_per_week)) {
    return { ok: false, reason: "weekly_limit" };
  }
  return { ok: true };
}

export function normalizeNotificationPreferences(input: unknown): NotificationPreferences {
  const row = (input && typeof input === "object" ? input : {}) as Partial<NotificationPreferences>;
  const max = Number(row.max_per_week);
  return {
    support_reply_enabled: row.support_reply_enabled !== false,
    reservation_enabled: row.reservation_enabled === true,
    karte_enabled: row.karte_enabled === true,
    weight_enabled: row.weight_enabled === true,
    meal_enabled: row.meal_enabled === true,
    important_enabled: row.important_enabled !== false,
    quiet_start: typeof row.quiet_start === "string" ? row.quiet_start.slice(0, 5) : null,
    quiet_end: typeof row.quiet_end === "string" ? row.quiet_end.slice(0, 5) : null,
    max_per_week: Number.isFinite(max) ? Math.min(50, Math.max(0, Math.floor(max))) : 7,
    timezone: typeof row.timezone === "string" && row.timezone ? row.timezone : "Asia/Tokyo",
  };
}
