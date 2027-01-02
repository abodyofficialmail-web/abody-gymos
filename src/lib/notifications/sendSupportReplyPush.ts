import { isPhase1PilotMemberCode } from "@/lib/phase1Pilot";
import type { createSupabaseServiceClient } from "@/lib/supabase/admin";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  canSendNotification,
  normalizeNotificationPreferences,
  type NotificationCategory,
  type NotificationPreferences,
} from "./preferences";
import { isPushConfigured, sendWebPush } from "./webPush";

type Supabase = ReturnType<typeof createSupabaseServiceClient>;

export async function getNotificationPreferences(
  supabase: Supabase,
  memberId: string
): Promise<NotificationPreferences> {
  const { data, error } = await (supabase as any)
    .from("member_notification_preferences")
    .select("*")
    .eq("member_id", memberId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? normalizeNotificationPreferences(data) : { ...DEFAULT_NOTIFICATION_PREFERENCES };
}

export async function sendPhase1Push(params: {
  supabase: Supabase;
  memberId: string;
  memberCode: string;
  category: NotificationCategory;
  dedupeKey: string;
  title: string;
  body: string;
  deepLink: string;
}): Promise<{ status: string; sent: number }> {
  if (!isPhase1PilotMemberCode(params.memberCode)) return { status: "skipped", sent: 0 };
  if (!params.deepLink.startsWith("/") || params.deepLink.startsWith("//")) {
    return { status: "skipped", sent: 0 };
  }

  const preferences = await getNotificationPreferences(params.supabase, params.memberId);
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { count } = await (params.supabase as any)
    .from("notification_events")
    .select("id", { count: "exact", head: true })
    .eq("member_id", params.memberId)
    .in("status", ["sent", "partial"])
    .gte("created_at", since);
  const allowed = canSendNotification({
    preferences,
    category: params.category,
    sentThisWeek: count ?? 0,
  });

  const { data: event, error: eventError } = await (params.supabase as any)
    .from("notification_events")
    .insert({
      member_id: params.memberId,
      category: params.category,
      dedupe_key: params.dedupeKey,
      title: params.title,
      body: params.body,
      deep_link: params.deepLink,
      status: allowed.ok && isPushConfigured() ? "pending" : "skipped",
      updated_at: new Date().toISOString(),
    })
    .select("id")
    .maybeSingle();
  if (eventError) {
    if (/duplicate|unique/i.test(String(eventError.message ?? ""))) {
      return { status: "duplicate", sent: 0 };
    }
    throw new Error(eventError.message);
  }
  if (!event || !allowed.ok || !isPushConfigured()) return { status: "skipped", sent: 0 };

  const { data: subscriptions, error: subError } = await (params.supabase as any)
    .from("member_push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("member_id", params.memberId)
    .is("revoked_at", null)
    .limit(20);
  if (subError) throw new Error(subError.message);
  if (!subscriptions?.length) {
    await (params.supabase as any)
      .from("notification_events")
      .update({ status: "skipped", updated_at: new Date().toISOString() })
      .eq("id", event.id);
    return { status: "skipped", sent: 0 };
  }

  let sent = 0;
  for (const subscription of subscriptions) {
    const result = await sendWebPush(subscription, {
      title: params.title,
      body: params.body,
      deepLink: params.deepLink,
      eventId: event.id,
    });
    await (params.supabase as any).from("notification_deliveries").insert({
      event_id: event.id,
      subscription_id: subscription.id,
      channel: "pwa",
      status: result.ok ? "sent" : "failed",
      error_code: result.ok ? null : result.errorCode,
      attempted_at: new Date().toISOString(),
    });
    if (result.ok) {
      sent += 1;
    } else if (result.expired) {
      await (params.supabase as any)
        .from("member_push_subscriptions")
        .update({ revoked_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", subscription.id);
    }
  }

  const status = sent === subscriptions.length ? "sent" : sent > 0 ? "partial" : "failed";
  await (params.supabase as any)
    .from("notification_events")
    .update({
      status,
      sent_at: sent > 0 ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", event.id);
  return { status, sent };
}
