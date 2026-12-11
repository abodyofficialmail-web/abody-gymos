import type { SupabaseClient } from "@supabase/supabase-js";
import { linePushTokenForMemberRow } from "@/lib/lineChannel";
import { YEAR_REVIEW_MARKER } from "@/lib/yearReview2027";
import {
  YEAR_REVIEW_REMINDER_ORIGINAL_REASON,
  buildYearReviewReminderMessages,
  isYearReviewReminderExcluded,
  normalizeMemberCode,
  yearReviewReminderLedgerReason,
  yearReviewReminderMode,
  yearReviewReminderPreviewSequence,
  yearReviewReminderSlotAt,
  yearReviewReminderSlotById,
  type YearReviewLineMessage,
  type YearReviewReminderMember,
  type YearReviewReminderSlot,
} from "@/lib/yearReview2027Reminder";
import { signYearReviewPayload, yearReviewPageUrl } from "@/lib/yearReview2027Signed";

const DEFAULT_APP_URL = "https://abody-gymos.vercel.app";
const PAGE = 1000;
const PREVIEW_CODE = "EBI020";

type MemberRow = YearReviewReminderMember & {
  line_channel_key?: string | null;
};

export type YearReviewReminderSendSummary = {
  ok: boolean;
  skipped: boolean;
  slot: string | null;
  surveySent: number;
  greetingSent: number;
  skippedAnswered: number;
  skippedAlready: number;
  skippedExcluded: number;
  failed: { memberCode: string; error: string }[];
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchAll(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  table: string,
  select: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  apply?: (q: any) => any
) {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q = (supabase as any).from(table).select(select).range(from, from + PAGE - 1);
    if (apply) q = apply(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as Record<string, unknown>[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

async function memberIdsForReason(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  reason: string
): Promise<Set<string>> {
  const rows = await fetchAll(supabase, "member_ticket_ledger", "member_id", (q) => q.eq("reason", reason));
  return new Set(rows.map((row) => String(row.member_id ?? "")).filter(Boolean));
}

async function answeredMemberIds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>
): Promise<Set<string>> {
  const rows = await fetchAll(supabase, "client_notes", "member_id, content", (q) =>
    q.ilike("content", `%${YEAR_REVIEW_MARKER}%`)
  );
  const ids = new Set<string>();
  for (const row of rows) {
    if (String(row.content ?? "").includes(YEAR_REVIEW_MARKER) && row.member_id) ids.add(String(row.member_id));
  }
  return ids;
}

async function pushMessages(token: string, to: string, messages: YearReviewLineMessage[]) {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, messages }),
  });
  const body = await res.text().catch(() => "");
  return { ok: res.ok, status: res.status, body: body.slice(0, 180) };
}

function appUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL?.trim()?.replace(/\/$/, "") || DEFAULT_APP_URL;
}

async function sendOne(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  member: MemberRow,
  slot: YearReviewReminderSlot,
  mode: "survey" | "greeting"
): Promise<{ ok: true } | { ok: false; error: string }> {
  const code = normalizeMemberCode(member.member_code);
  const line = linePushTokenForMemberRow(member);
  if (!line.token || !member.line_user_id) return { ok: false, error: "no_token" };
  let surveyUrl = "";
  if (mode === "survey") {
    if (!signYearReviewPayload({ member_id: member.id, invite_id: null })) return { ok: false, error: "no_sign" };
    surveyUrl = yearReviewPageUrl(appUrl(), { member_id: member.id, invite_id: null });
  }
  const pushed = await pushMessages(
    line.token,
    member.line_user_id,
    buildYearReviewReminderMessages(slot, mode, surveyUrl)
  );
  if (!pushed.ok) return { ok: false, error: pushed.body || String(pushed.status) };
  const ledger = await supabase.from("member_ticket_ledger").insert({
    member_id: member.id,
    delta: 0,
    reason: yearReviewReminderLedgerReason(slot, mode),
    note: slot.date,
  });
  if (ledger.error) return { ok: false, error: `sent_but_log_failed:${code}` };
  return { ok: true };
}

export async function sendYearReviewReminders(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  opts: { now?: Date } = {}
): Promise<YearReviewReminderSendSummary> {
  const slot = yearReviewReminderSlotAt(opts.now ?? new Date());
  const summary: YearReviewReminderSendSummary = {
    ok: true,
    skipped: !slot,
    slot: slot?.id ?? null,
    surveySent: 0,
    greetingSent: 0,
    skippedAnswered: 0,
    skippedAlready: 0,
    skippedExcluded: 0,
    failed: [],
  };
  if (!slot) return summary;

  const [originalIds, surveyIds, thanksIds, members] = await Promise.all([
    memberIdsForReason(supabase, YEAR_REVIEW_REMINDER_ORIGINAL_REASON),
    memberIdsForReason(supabase, slot.reason),
    slot.thanksReason ? memberIdsForReason(supabase, slot.thanksReason) : Promise.resolve(new Set<string>()),
    fetchAll(
      supabase,
      "members",
      "id, member_code, name, display_name, membership_status, line_user_id, line_channel_key"
    ),
  ]);
  let answered = await answeredMemberIds(supabase);
  const targets = (members as MemberRow[])
    .filter((member) => member.id && originalIds.has(member.id))
    .sort((a, b) => normalizeMemberCode(a.member_code).localeCompare(normalizeMemberCode(b.member_code), "ja"));

  for (let i = 0; i < targets.length; i += 1) {
    if (i % 20 === 0 && i > 0) answered = await answeredMemberIds(supabase);
    const member = targets[i];
    const code = normalizeMemberCode(member.member_code);
    if (isYearReviewReminderExcluded(member)) {
      summary.skippedExcluded += 1;
      continue;
    }
    const mode = yearReviewReminderMode(slot, answered.has(member.id));
    if (mode === "skip") {
      summary.skippedAnswered += 1;
      continue;
    }
    const already = mode === "greeting" ? thanksIds : surveyIds;
    if (already.has(member.id)) {
      summary.skippedAlready += 1;
      continue;
    }
    const result = await sendOne(supabase, member, slot, mode);
    if (!result.ok) {
      summary.failed.push({ memberCode: code, error: result.error });
      continue;
    }
    already.add(member.id);
    if (mode === "greeting") summary.greetingSent += 1;
    else summary.surveySent += 1;
    await sleep(120);
  }
  summary.ok = summary.failed.length === 0;
  return summary;
}

export async function sendYearReviewReminderPreview(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>,
  slotId: string,
  mode: "survey" | "greeting" = "survey"
): Promise<{ ok: boolean; slot: string; mode: "survey" | "greeting"; memberCode: string; error?: string }> {
  const slot = yearReviewReminderSlotById(slotId);
  if (!slot) return { ok: false, slot: slotId, mode, memberCode: PREVIEW_CODE, error: "unknown_slot" };
  if (mode === "greeting" && !slot.greetingText) {
    return { ok: false, slot: slotId, mode, memberCode: PREVIEW_CODE, error: "no_greeting" };
  }
  const { data, error } = await supabase
    .from("members")
    .select("id, member_code, name, display_name, membership_status, line_user_id, line_channel_key")
    .eq("member_code", PREVIEW_CODE)
    .maybeSingle();
  if (error || !data?.id || !data.line_user_id) {
    return { ok: false, slot: slotId, mode, memberCode: PREVIEW_CODE, error: error?.message || "no_member" };
  }
  const line = linePushTokenForMemberRow(data);
  if (!line.token) return { ok: false, slot: slotId, mode, memberCode: PREVIEW_CODE, error: "no_token" };
  let surveyUrl = "";
  if (mode === "survey") {
    if (!signYearReviewPayload({ member_id: data.id, invite_id: null })) {
      return { ok: false, slot: slotId, mode, memberCode: PREVIEW_CODE, error: "no_sign" };
    }
    surveyUrl = yearReviewPageUrl(appUrl(), { member_id: data.id, invite_id: null });
  }
  const pushed = await pushMessages(
    line.token,
    data.line_user_id,
    buildYearReviewReminderMessages(slot, mode, surveyUrl)
  );
  if (!pushed.ok) return { ok: false, slot: slotId, mode, memberCode: PREVIEW_CODE, error: pushed.body || "line_push_failed" };
  return { ok: true, slot: slotId, mode, memberCode: PREVIEW_CODE };
}

export async function sendAllYearReviewReminderPreviews(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any>
): Promise<{
  ok: boolean;
  memberCode: string;
  sent: { slot: string; mode: "survey" | "greeting" }[];
  failed: { slot: string; mode: "survey" | "greeting"; error: string } | null;
}> {
  const sent: { slot: string; mode: "survey" | "greeting" }[] = [];
  for (const item of yearReviewReminderPreviewSequence()) {
    const result = await sendYearReviewReminderPreview(supabase, item.id, item.mode);
    if (!result.ok) {
      return { ok: false, memberCode: PREVIEW_CODE, sent, failed: { slot: item.id, mode: item.mode, error: result.error || "failed" } };
    }
    sent.push({ slot: item.id, mode: item.mode });
    await sleep(400);
  }
  return { ok: true, memberCode: PREVIEW_CODE, sent, failed: null };
}
