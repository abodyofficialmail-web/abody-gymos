import { NextResponse } from "next/server";
import { z } from "zod";
import { endpointHash, isPushConfigured } from "@/lib/notifications/webPush";
import { resolvePhase1PilotMember } from "@/lib/phase1PilotServer";

const schema = z.object({
  endpoint: z.string().url().max(4096),
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(512),
  }),
  platform: z.enum(["ios", "android", "desktop", "unknown"]).optional(),
});

export async function POST(req: Request) {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return NextResponse.json({ error: pilot.error }, { status: pilot.status });
  if (!isPushConfigured()) return NextResponse.json({ error: "push_not_configured" }, { status: 503 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const now = new Date().toISOString();
  const { error } = await (pilot.supabase as any).from("member_push_subscriptions").upsert(
    {
      member_id: pilot.member.id,
      endpoint: parsed.data.endpoint,
      endpoint_hash: endpointHash(parsed.data.endpoint),
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      user_agent: req.headers.get("user-agent")?.slice(0, 512) ?? null,
      platform: parsed.data.platform ?? "unknown",
      last_seen_at: now,
      revoked_at: null,
      updated_at: now,
    },
    { onConflict: "endpoint_hash" }
  );
  if (error) return NextResponse.json({ error: "push_subscribe_failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return NextResponse.json({ error: pilot.error }, { status: pilot.status });
  const body = (await req.json().catch(() => null)) as { endpoint?: unknown } | null;
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint : "";
  if (!endpoint) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  const now = new Date().toISOString();
  const { error } = await (pilot.supabase as any)
    .from("member_push_subscriptions")
    .update({ revoked_at: now, updated_at: now })
    .eq("member_id", pilot.member.id)
    .eq("endpoint_hash", endpointHash(endpoint));
  if (error) return NextResponse.json({ error: "push_unsubscribe_failed" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
