import crypto from "crypto";
import * as webPush from "web-push";

export type PushSubscriptionRecord = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export type PushPayload = {
  title: string;
  body: string;
  deepLink: string;
  eventId: string;
};

export function endpointHash(endpoint: string): string {
  return crypto.createHash("sha256").update(endpoint).digest("hex");
}

export function isPushConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() &&
      process.env.VAPID_PRIVATE_KEY?.trim() &&
      process.env.VAPID_SUBJECT?.trim()
  );
}

export function isExpiredPushStatus(statusCode: number | undefined): boolean {
  return statusCode === 404 || statusCode === 410;
}

export async function sendWebPush(
  subscription: PushSubscriptionRecord,
  payload: PushPayload
): Promise<{ ok: true } | { ok: false; expired: boolean; errorCode: string }> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) {
    return { ok: false, expired: false, errorCode: "vapid_not_configured" };
  }

  try {
    webPush.setVapidDetails(subject, publicKey, privateKey);
    await webPush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        deepLink: payload.deepLink,
        eventId: payload.eventId,
      }),
      { TTL: 60 * 60 * 24 }
    );
    return { ok: true };
  } catch (error) {
    const statusCode = Number((error as { statusCode?: unknown })?.statusCode);
    return {
      ok: false,
      expired: isExpiredPushStatus(Number.isFinite(statusCode) ? statusCode : undefined),
      errorCode: Number.isFinite(statusCode) ? `push_http_${statusCode}` : "push_send_failed",
    };
  }
}
