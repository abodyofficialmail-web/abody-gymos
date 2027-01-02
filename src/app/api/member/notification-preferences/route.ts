import { NextResponse } from "next/server";
import { z } from "zod";
import { getNotificationPreferences } from "@/lib/notifications/sendSupportReplyPush";
import { resolvePhase1PilotMember } from "@/lib/phase1PilotServer";

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().optional();
const schema = z
  .object({
    support_reply_enabled: z.boolean().optional(),
    reservation_enabled: z.boolean().optional(),
    karte_enabled: z.boolean().optional(),
    weight_enabled: z.boolean().optional(),
    meal_enabled: z.boolean().optional(),
    important_enabled: z.boolean().optional(),
    quiet_start: timeSchema,
    quiet_end: timeSchema,
    max_per_week: z.number().int().min(0).max(50).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export async function GET() {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return NextResponse.json({ error: pilot.error }, { status: pilot.status });
  try {
    const preferences = await getNotificationPreferences(pilot.supabase, pilot.member.id);
    return NextResponse.json({ preferences });
  } catch {
    return NextResponse.json({ error: "notification_preferences_fetch_failed" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  const pilot = await resolvePhase1PilotMember();
  if (!pilot.ok) return NextResponse.json({ error: pilot.error }, { status: pilot.status });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  try {
    const current = await getNotificationPreferences(pilot.supabase, pilot.member.id);
    const next = { ...current, ...parsed.data };
    if ((next.quiet_start == null) !== (next.quiet_end == null)) {
      return NextResponse.json({ error: "quiet_hours_pair_required" }, { status: 400 });
    }
    const { error } = await (pilot.supabase as any).from("member_notification_preferences").upsert(
      {
        member_id: pilot.member.id,
        ...next,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "member_id" }
    );
    if (error) return NextResponse.json({ error: "notification_preferences_update_failed" }, { status: 500 });
    return NextResponse.json({ preferences: next });
  } catch {
    return NextResponse.json({ error: "notification_preferences_update_failed" }, { status: 500 });
  }
}
