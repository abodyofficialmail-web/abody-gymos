import { randomBytes } from "crypto";
import { DateTime } from "luxon";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPlainEmail } from "@/lib/email";
import { getTrialLineChannelConfigs, trialChannelKeyFromNotes, trialLineSourceTag, type TrialLineChannelKey } from "@/lib/lineTrialChannel";
import { pushLineTextAsChunks } from "@/lib/lineMessagingPush";
import { trialConfirmCustomerLine, trialSlotLabel, trialStoreLabel } from "@/lib/trialBookingConfirm";
import { trialGuestName, trialLineUserId } from "@/lib/trialBookingInbox";

const TZ = "Asia/Tokyo";
const JOIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function normalizeTrialEmail(raw: string): string {
  return raw.trim().toLowerCase().replace(/\|/g, "").slice(0, 80);
}

export function isTrialEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function makeTrialJoinCode(): string {
  const bytes = randomBytes(8);
  let body = "";
  for (let i = 0; i < 8; i += 1) body += JOIN_ALPHABET[bytes[i]! % JOIN_ALPHABET.length];
  return `TB-${body}`;
}

export function trialJoinCodeFromText(text: string): string {
  const normalized = text.normalize("NFKC").replace(/[\s\u3000]+/g, "").toUpperCase();
  return /^TB-[A-Z0-9]{8}$/.test(normalized) ? normalized : "";
}

export function notesWithLineUser(notes: string, userId: string): string {
  const current = trialLineUserId(notes);
  if (current) return notes;
  return `${notes}|line=${userId}`;
}

export function trialLineLinks(basicId: string, code: string): { addUrl: string; messageUrl: string } | null {
  const id = basicId.trim();
  if (!/^@[\w.-]+$/.test(id)) return null;
  return {
    addUrl: `https://line.me/R/ti/p/${id}`,
    messageUrl: `https://line.me/R/oaMessage/${id}/?${encodeURIComponent(code)}`,
  };
}

export function trialJoinEmailText(input: {
  name: string;
  storeName: string;
  when: string;
  trainerName: string;
  code: string;
  addUrl: string;
  messageUrl: string;
}): string {
  return `${input.name}様

${trialStoreLabel(input.storeName)}の体験予約が確定しました。
日時：${input.when}
担当：${input.trainerName}

当日のご案内と、開始の約1時間前のリマインドは、${trialStoreLabel(input.storeName)}の公式LINEにお送りします。
下のリンクを開いて公式LINEを追加してください。
追加すると、メッセージ欄に英数字が入った状態になります。意味が分からなくても、書き換えずにそのまま送信してください。

${input.messageUrl}

開けない場合は、友だち追加してからこのコードを送ってください。
${input.code}
友だち追加：${input.addUrl}`;
}

export function trialJoinPendingReply(name: string): string {
  const guest = name.trim() || "お客";
  return `${guest}様\n公式LINEを追加いただきました。予約が確定したら、リマインドをこのLINEにお送りします。`;
}

export async function trialJoinLinks(token: string | null, code: string): Promise<{ addUrl: string; messageUrl: string } | null> {
  const rawId = token ? await trialBotBasicId(token) : "";
  const basicId = rawId.startsWith("@") || !rawId ? rawId : `@${rawId}`;
  return trialLineLinks(basicId, code);
}

export function trialJoinReply(input: { linked: "ok" | "taken" | "missing"; customerText?: string }): string {
  if (input.linked === "taken") return "この予約は、すでに別のLINEと連携されています。";
  if (input.linked === "missing" || !input.customerText) return "このコードの予約が見つかりません。メールのリンクから開き直してください。";
  return `${input.customerText}\n\nリマインドはこの公式LINEにお送りします。`;
}

export function trialReminderText(input: { name: string; storeName: string; when: string; trainerName: string }): string {
  return `${input.name}様

【体験のリマインド】
本日 ${input.when} から、${trialStoreLabel(input.storeName)}の体験です。
担当：${input.trainerName}

お気をつけてお越しください。`;
}

export async function trialBotBasicId(token: string): Promise<string> {
  const response = await fetch("https://api.line.me/v2/bot/info", { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) return "";
  const body = (await response.json().catch(() => null)) as { basicId?: string } | null;
  return String(body?.basicId ?? "");
}

type JoinRow = {
  id: string;
  notes: string | null;
  guest_name: string | null;
  start_at: string;
  end_at: string;
  blocks_capacity: boolean | null;
  status: string;
};

export async function linkTrialBookingToLine(
  supabase: SupabaseClient,
  input: { code: string; channelKey: TrialLineChannelKey; userId: string; storeName: string }
): Promise<{ linked: "ok" | "taken" | "missing"; reply: string }> {
  const found = await supabase
    .from("reservations")
    .select("id, notes, guest_name, start_at, end_at, blocks_capacity, status")
    .ilike("notes", `%join=${input.code}%`)
    .neq("status", "cancelled");
  if (found.error) return { linked: "missing", reply: trialJoinReply({ linked: "missing" }) };
  const rows = ((found.data ?? []) as JoinRow[]).filter((row) => {
    const notes = String(row.notes ?? "");
    return trialChannelKeyFromNotes(notes) === input.channelKey && notes.includes(`join=${input.code}|`);
  });
  if (rows.length === 0) return { linked: "missing", reply: trialJoinReply({ linked: "missing" }) };
  const owner = rows.map((row) => trialLineUserId(row.notes)).find(Boolean) ?? "";
  if (owner && owner !== input.userId) return { linked: "taken", reply: trialJoinReply({ linked: "taken" }) };
  for (const row of rows) {
    const notes = String(row.notes ?? "");
    const next = notesWithLineUser(notes, input.userId);
    if (next === notes) continue;
    await supabase.from("reservations").update({ notes: next }).eq("id", row.id);
  }
  const chosen = rows.find((row) => row.blocks_capacity === true);
  if (!chosen) return { linked: "ok", reply: trialJoinPendingReply(trialGuestName(rows[0]?.guest_name ?? null)) };
  const customerText = trialConfirmCustomerLine({
    name: trialGuestName(chosen.guest_name),
    storeName: input.storeName,
    startAt: chosen.start_at,
    endAt: chosen.end_at,
  });
  return { linked: "ok", reply: trialJoinReply({ linked: "ok", customerText }) };
}

export async function sendTrialJoinEmail(input: {
  to: string;
  name: string;
  storeName: string;
  startAt: string;
  endAt: string;
  trainerName: string;
  code: string;
  token: string | null;
}): Promise<{ ok: boolean; addUrl: string }> {
  const links = await trialJoinLinks(input.token, input.code);
  if (!links) return { ok: false, addUrl: "" };
  const ok = await sendPlainEmail({
    to: input.to,
    subject: `【Abody${trialStoreLabel(input.storeName)}】体験予約が確定しました`,
    text: trialJoinEmailText({
      name: input.name,
      storeName: input.storeName,
      when: trialSlotLabel(input.startAt, input.endAt),
      trainerName: input.trainerName,
      code: input.code,
      addUrl: links.addUrl,
      messageUrl: links.messageUrl,
    }),
  });
  return { ok, addUrl: links.addUrl };
}

type ReminderRow = {
  id: string;
  start_at: string;
  end_at: string;
  notes: string | null;
  guest_name: string | null;
  trainer_id: string | null;
  trainers: { display_name?: string | null } | { display_name?: string | null }[] | null;
};

export async function sendDueTrialBookingReminders(
  supabase: SupabaseClient,
  windowStart: string,
  windowEnd: string
): Promise<Array<Record<string, unknown>>> {
  const sources = getTrialLineChannelConfigs().map((channel) => `notes.ilike.*created_from=${trialLineSourceTag(channel.key)}*`).join(",");
  const found = await supabase
    .from("reservations")
    .select("id, start_at, end_at, notes, guest_name, trainer_id, trainers(display_name)")
    .eq("status", "confirmed")
    .eq("blocks_capacity", true)
    .or(sources)
    .gte("start_at", windowStart)
    .lte("start_at", windowEnd);
  if (found.error) return [{ sent: false, error: "trial_reminder_fetch_failed" }];
  const results: Array<Record<string, unknown>> = [];
  for (const raw of (found.data ?? []) as ReminderRow[]) {
    const notes = String(raw.notes ?? "");
    const channelKey = trialChannelKeyFromNotes(notes);
    const lineUserId = trialLineUserId(notes);
    const channel = getTrialLineChannelConfigs().find((item) => item.key === channelKey);
    if (!channel?.token || !lineUserId) {
      results.push({ reservation_id: raw.id, sent: false, skipped: "trial_line_missing" });
      continue;
    }
    const claim = await supabase.from("reservation_line_reminder_dispatches").insert({ reservation_id: raw.id, kind: "60m_reminder" });
    if (claim.error) {
      const message = String(claim.error.message ?? "");
      if (message.includes("duplicate") || message.includes("unique") || claim.error.code === "23505") {
        results.push({ reservation_id: raw.id, sent: false, skipped: "already_sent" });
        continue;
      }
      results.push({ reservation_id: raw.id, sent: false, error: "trial_reminder_claim_failed" });
      continue;
    }
    const trainer = Array.isArray(raw.trainers) ? raw.trainers[0] : raw.trainers;
    const sent = await pushLineTextAsChunks(
      channel.token,
      lineUserId,
      trialReminderText({
        name: trialGuestName(raw.guest_name),
        storeName: channel.storeName,
        when: DateTime.fromISO(raw.start_at, { setZone: true }).setZone(TZ).setLocale("ja").toFormat("M月d日（ccc）HH:mm"),
        trainerName: String(trainer?.display_name ?? "").trim() || "担当",
      })
    );
    results.push({ reservation_id: raw.id, sent: sent.ok, kind: "trial" });
  }
  return results;
}
