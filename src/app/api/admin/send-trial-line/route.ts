import { z } from "zod";
import { getAppUrl } from "@/lib/constants";
import { trialIgSlugForChannel, trialLineChannelByKey, type TrialLineChannelKey } from "@/lib/lineTrialChannel";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import {
  buildTrialOfferButtonOnlyMessages,
  buildTrialOfferMessages,
  matchTrialOfferRecipient,
  type NamedLineUser,
} from "@/lib/trialOfferLine";

export const runtime = "nodejs";
export const maxDuration = 60;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function mustAuth(req: Request): boolean {
  const gateSecret = process.env.TRAINER_GATE_SECRET?.trim();
  const cronSecret = process.env.CRON_SECRET?.trim();
  const testKey = req.headers.get("x-goal-hearing-test-key") ?? req.headers.get("x-reservation-reminder-test-key") ?? "";
  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  if (gateSecret && (testKey === gateSecret || bearer === gateSecret)) return true;
  if (cronSecret && (testKey === cronSecret || bearer === cronSecret)) return true;
  return false;
}

const bodySchema = z
  .object({
    channel: z.enum(["trial_ebisu", "trial_ueno", "trial_sakuragicho", "trial_shinjuku", "trial_fukuoka"]),
    display_name: z.string().trim().min(1).max(40),
    text: z.string().trim().min(1).max(4800).optional(),
    alt_text: z.string().trim().min(1).max(400).optional(),
    dry_run: z.boolean().optional().default(false),
    other_datetime: z.boolean().optional().default(false),
    button_only: z.boolean().optional().default(false),
    cards: z
      .array(
        z.object({
          date_label: z.string().trim().min(1).max(40),
          time_label: z.string().trim().min(1).max(40),
          start_at: z.string().trim().min(16),
          end_at: z.string().trim().min(16),
          test: z.boolean().optional(),
        })
      )
      .max(10)
      .optional()
      .default([]),
  })
  .superRefine((value, ctx) => {
    if (value.button_only) return;
    if (!value.text) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "text_required", path: ["text"] });
    if (value.cards.length < 1) ctx.addIssue({ code: z.ZodIssueCode.custom, message: "cards_required", path: ["cards"] });
  });

function trialOfferFormUrl(channel: TrialLineChannelKey): string | null {
  const slug = trialIgSlugForChannel(channel);
  if (!slug) return null;
  return `${getAppUrl()}/trial-booking/ig/${slug}`;
}

async function listFollowerIds(token: string): Promise<{ ids: string[]; error?: string }> {
  const ids: string[] = [];
  let start = "";
  for (let page = 0; page < 20; page += 1) {
    const url = new URL("https://api.line.me/v2/bot/followers/ids");
    url.searchParams.set("limit", "300");
    if (start) url.searchParams.set("start", start);
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const body = await res.text();
    if (!res.ok) return { ids, error: `${res.status} ${body.slice(0, 160)}` };
    const parsed = JSON.parse(body) as { userIds?: string[]; next?: string };
    ids.push(...(parsed.userIds ?? []));
    if (!parsed.next) return { ids };
    start = parsed.next;
  }
  return { ids };
}

async function profilesFor(token: string, ids: string[]): Promise<NamedLineUser[]> {
  const people: NamedLineUser[] = [];
  let cursor = 0;
  async function worker() {
    while (cursor < ids.length) {
      const index = cursor;
      cursor += 1;
      const id = ids[index];
      const res = await fetch(`https://api.line.me/v2/bot/profile/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) continue;
      const body = (await res.json().catch(() => null)) as { displayName?: string } | null;
      const displayName = String(body?.displayName ?? "").trim();
      if (displayName) people.push({ id, displayName });
    }
  }
  const workers = Math.min(8, ids.length);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return people;
}

async function knownLineUserIds(channel: TrialLineChannelKey): Promise<string[]> {
  const supabase = createSupabaseServiceClient();
  const source = `created_from=trial_line_${channel.slice("trial_".length)}`;
  const [reservations, sessions] = await Promise.all([
    supabase.from("reservations").select("notes").ilike("notes", `%${source}%`).limit(200),
    supabase.from("line_sessions").select("user_id").limit(300),
  ]);
  const ids = new Set<string>();
  for (const row of reservations.data ?? []) {
    const line = String(row.notes ?? "").match(/(?:^|\|)line=([^|]+)/)?.[1] ?? "";
    if (line) ids.add(line);
  }
  for (const row of sessions.data ?? []) {
    if (row.user_id) ids.add(row.user_id);
  }
  return [...ids];
}

export async function POST(req: Request) {
  try {
    if (!mustAuth(req)) return json({ error: "unauthorized" }, 401);
    const parsed = bodySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return json({ error: "invalid_body", detail: parsed.error.flatten() }, 400);

    const channel = trialLineChannelByKey(parsed.data.channel);
    const token = channel?.token?.trim() ?? "";
    if (!channel || !token) return json({ error: "token_missing", channel: parsed.data.channel }, 500);

    const followers = await listFollowerIds(token);
    const ids = followers.ids.length > 0 ? followers.ids : await knownLineUserIds(parsed.data.channel);
    const people = await profilesFor(token, ids);
    const matched = matchTrialOfferRecipient(people, parsed.data.display_name);
    if (!matched.ok) {
      return json(
        {
          error: matched.reason,
          names: matched.names,
          checked: people.length,
          seen: people.length <= 40 ? people.map((person) => person.displayName) : [],
          follower_list: followers.error ? "unavailable" : "ok",
          follower_error: followers.error ? followers.error.slice(0, 180) : "",
        },
        404
      );
    }

    const attachButton = parsed.data.other_datetime || parsed.data.button_only;
    const formUrl = attachButton ? trialOfferFormUrl(parsed.data.channel) : null;
    if (attachButton && !formUrl) return json({ error: "form_url_missing", channel: parsed.data.channel }, 500);

    if (parsed.data.dry_run) {
      return json({
        ok: true,
        dry_run: true,
        display_name: matched.person.displayName,
        cards: parsed.data.button_only ? 0 : parsed.data.cards.length,
        button: Boolean(formUrl),
        form_url: formUrl,
      });
    }

    const messages = parsed.data.button_only
      ? buildTrialOfferButtonOnlyMessages(formUrl ?? "", parsed.data.alt_text)
      : buildTrialOfferMessages({
          text: parsed.data.text ?? "",
          altText: parsed.data.alt_text,
          storeName: `${channel.storeName}店`,
          otherDatetimeUrl: formUrl ?? undefined,
          cards: parsed.data.cards.map((card) => ({
            dateLabel: card.date_label,
            timeLabel: card.time_label,
            startAt: card.start_at,
            endAt: card.end_at,
            test: card.test === true,
          })),
        });
    if (messages.length === 0) return json({ error: "empty_messages" }, 400);
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ to: matched.person.id, messages }),
    });
    const body = await res.text();
    if (!res.ok) return json({ error: "line_push_failed", status: res.status, detail: body.slice(0, 200) }, 502);
    return json({
      ok: true,
      display_name: matched.person.displayName,
      cards: parsed.data.button_only ? 0 : parsed.data.cards.length,
      button: Boolean(formUrl),
      form_url: formUrl,
    });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "send_failed" }, 500);
  }
}
