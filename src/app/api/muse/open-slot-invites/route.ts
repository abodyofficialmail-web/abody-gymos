import { createHash } from "node:crypto";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { isMuseLineSendEnabled, requireMuseAuth } from "@/lib/museApiAuth";
import { museJson, todayJst } from "@/lib/museApi";
import {
  inviteExclusionReason,
  normalizeMemberCode,
  normalizeMemberCodes,
  openSlotInviteBodySchema,
  renderOpenSlotIntro,
  selectLowBookingRecipients,
  validateInviteDate,
  type SkippedRecipient,
} from "@/lib/museOpenSlotInvite";
import {
  buildMemberOpenSlotInvite,
  hhmmJst,
  resolveInviteOnlyShift,
  resolveOpenSlotShift,
  type InviteOnlyShiftInfo,
} from "@/lib/todayOpenSlotInvite";
import { listStoreLowBookingMembers } from "@/lib/storeLowBookingMembers";
import { pushInviteShiftLine } from "@/lib/inviteShiftBooking";
import { lineChannelKeyForStoreName, normalizeLineChannelKey } from "@/lib/lineChannel";

export const dynamic = "force-dynamic";

type Recipient = {
  id: string;
  member_code: string;
  name: string;
  count: number | null;
  line_user_id: string;
  line_channel_key: string | null;
};

/**
 * POST /api/muse/open-slot-invites
 *
 * 「新宿のあまり来れてない人に今日の空き枠をLINEで案内して」を Muse から実行するための API。
 * - dry_run=true（既定）: READ/WRITE キーで可。送信せず、空き枠・対象者・文面プレビューを返す。
 *   Muse はこれをユーザーに見せて承認を得てから dry_run=false で送る。
 * - dry_run=false: WRITE キー + MUSE_LINE_SEND_ENABLED=true + idempotency_key 必須。
 *   会員ごとに `${idempotency_key}:${member_code}` で冪等ログを取り、二度送らない。
 * 対象者は member_codes 明示、または今月の終了セッション数が low_booking_max 以下の会員。
 * slot_starts でカードに載せる開始時刻を絞れる。invite_shift 指定時は、通常の予約画面に
 * 出ない招待限定シフトを送信時に作成・更新し、案内した会員だけが予約できる追加枠にする
 * （dry_run ではシフトを作らない）。
 * レスポンスに line_user_id / email / 電話番号は含めない。
 */
export async function POST(req: Request) {
  const raw = await req.json().catch(() => null);
  const parsed = openSlotInviteBodySchema.safeParse(raw);
  if (!parsed.success) {
    return museJson({ ok: false, error: "invalid_body", detail: parsed.error.flatten() }, 400);
  }
  const body = parsed.data;

  const auth = requireMuseAuth(req, body.dry_run ? "read" : "write");
  if (!auth.ok) return museJson({ ok: false, error: auth.error }, auth.status);
  if (!body.dry_run && !isMuseLineSendEnabled()) {
    return museJson({ ok: false, error: "line_send_disabled" }, 403);
  }

  const today = todayJst();
  const date = body.date ?? today;
  const dateCheck = validateInviteDate(date, today);
  if (!dateCheck.ok) return museJson({ ok: false, error: "invalid_date", detail: dateCheck.error }, 400);

  try {
    const supabase = createSupabaseServiceClient();

    // 店舗解決
    let storeQuery = supabase.from("stores").select("id, name");
    storeQuery = body.store_id
      ? storeQuery.eq("id", body.store_id)
      : storeQuery.eq("name", body.store_name!.trim());
    const { data: store, error: storeErr } = await storeQuery.maybeSingle();
    if (storeErr) throw storeErr;
    if (!store) return museJson({ ok: false, error: "store_not_found" }, 404);
    const storeName = String(store.name);

    // 空き枠と案内シフト（invite_shift 時は招待限定の追加シフト。作成は実送信時だけ）
    const resolveShift = (createShift: boolean) =>
      body.invite_shift
        ? resolveInviteOnlyShift({
            supabase,
            store,
            date,
            trainerName: body.invite_shift.trainer_name,
            start: body.invite_shift.start,
            end: body.invite_shift.end,
            slotStarts: body.slot_starts,
            createShift,
          })
        : resolveOpenSlotShift({ supabase, store, date, slotStarts: body.slot_starts });
    const resolved = await resolveShift(false);
    if (!resolved.ok) {
      return museJson({
        ok: false,
        error: resolved.error,
        store_name: storeName,
        date,
        open_starts: resolved.openStarts,
        dry_run: body.dry_run,
      }, resolved.error === "no_open_slots" ? 200 : 422);
    }
    let ctx = resolved.ctx;
    let inviteShiftInfo: InviteOnlyShiftInfo | null =
      (resolved as { inviteShift?: InviteOnlyShiftInfo }).inviteShift ?? null;

    // 対象者選定
    const excludeCodes = normalizeMemberCodes(body.exclude_member_codes);
    const recipients: Recipient[] = [];
    const skipped: SkippedRecipient[] = [];
    let overThresholdCount = 0;
    let monthLabel: string | null = null;

    if (body.member_codes && body.member_codes.length > 0) {
      const codes = normalizeMemberCodes(body.member_codes);
      const excluded = new Set(excludeCodes);
      const { data: rows, error } = await supabase
        .from("members")
        .select("id, member_code, name, display_name, store_id, is_active, membership_status, line_user_id, line_channel_key")
        .in("member_code", codes);
      if (error) throw error;
      const byCode = new Map(
        (rows ?? []).map((r) => [normalizeMemberCode(String(r.member_code ?? "")), r])
      );
      for (const code of codes) {
        const row = byCode.get(code);
        const name = row ? String(row.display_name ?? row.name ?? "") || null : null;
        if (!row) {
          skipped.push({ member_code: code, name: null, count: null, reason: "not_found" });
          continue;
        }
        const reason = inviteExclusionReason(code, excluded, "explicit");
        if (reason) {
          skipped.push({ member_code: code, name, count: null, reason });
          continue;
        }
        if (row.store_id !== store.id) {
          skipped.push({ member_code: code, name, count: null, reason: "wrong_store" });
          continue;
        }
        if (row.is_active === false || String(row.membership_status ?? "") === "withdrawn") {
          skipped.push({ member_code: code, name, count: null, reason: "inactive" });
          continue;
        }
        if (!row.line_user_id) {
          skipped.push({ member_code: code, name, count: null, reason: "no_line" });
          continue;
        }
        if (recipients.length >= body.limit) {
          skipped.push({ member_code: code, name, count: null, reason: "over_limit" });
          continue;
        }
        recipients.push({
          id: String(row.id),
          member_code: code,
          name: name ?? "会員",
          count: null,
          line_user_id: String(row.line_user_id),
          line_channel_key: row.line_channel_key ?? null,
        });
      }
    } else {
      const listed = await listStoreLowBookingMembers(supabase, store.id);
      monthLabel = listed.monthLabel;
      const selected = selectLowBookingRecipients(
        listed.members.map((m) => ({
          memberCode: m.memberCode,
          name: m.name,
          count: m.count,
          hasLine: m.hasLine,
        })),
        { lowBookingMax: body.low_booking_max, excludeCodes, limit: body.limit }
      );
      overThresholdCount = selected.overThresholdCount;
      skipped.push(...selected.skipped);
      const byCode = new Map(listed.members.map((m) => [m.memberCode, m]));
      for (const c of selected.recipients) {
        const m = byCode.get(c.memberCode);
        if (!m || !m.lineUserId) continue;
        recipients.push({
          id: m.id,
          member_code: m.memberCode,
          name: m.name,
          count: m.count,
          line_user_id: m.lineUserId,
          line_channel_key: m.lineChannelKey,
        });
      }
    }

    const introPreview = renderOpenSlotIntro(body.intro, {
      storeName,
      dateLabel: ctx.dateLabel,
      slotStarts: ctx.coveredStarts,
      isToday: date === today,
    });

    // dry_run + idempotency_key 指定時は、送信せずに既存の送信ログだけ確認できる
    // （送信が途中で止まった場合に、届いたかどうかを確かめるため）
    let existingSends: Array<Record<string, unknown>> | null = null;
    if (body.dry_run && body.idempotency_key) {
      const keys = recipients.map((r) => `${body.idempotency_key}:${r.member_code}`);
      const { data: logRows } = await (supabase as any)
        .from("muse_line_message_logs")
        .select("idempotency_key, member_code, status, sent_at, error")
        .in("idempotency_key", keys);
      const byKey = new Map(
        ((logRows ?? []) as Array<Record<string, unknown>>).map((row) => [
          String(row.idempotency_key),
          row,
        ])
      );
      existingSends = recipients.map((r) => {
        const row = byKey.get(`${body.idempotency_key}:${r.member_code}`);
        return {
          member_code: r.member_code,
          name: r.name,
          status: row ? String(row.status) : "not_sent",
          sent_at: row?.sent_at ?? null,
          error: row?.error ?? null,
        };
      });
    }

    const base = {
      ok: true,
      dry_run: body.dry_run,
      existing_sends: existingSends,
      store_name: storeName,
      date,
      date_label: ctx.dateLabel,
      trainer_name: ctx.trainerName,
      open_starts: ctx.openStarts,
      slots: ctx.coveredStarts.map((start) => ({
        start,
        end: addMinutesHhmm(start, 30),
        label: `${start}〜${addMinutesHhmm(start, 30)}`,
        slot_label: body.slot_labels?.[start] ?? null,
      })),
      uncovered_open_starts: ctx.uncoveredStarts,
      requested_slot_starts: body.slot_starts ?? null,
      invite_shift: inviteShiftInfo
        ? {
            trainer_name: inviteShiftInfo.trainerName,
            start: inviteShiftInfo.start,
            end: inviteShiftInfo.end,
            visibility: inviteShiftInfo.visibility,
            exists: inviteShiftInfo.exists,
            ensured: inviteShiftInfo.ensured,
            unavailable_starts: inviteShiftInfo.unavailableStarts,
          }
        : null,
      low_booking_max: body.member_codes?.length ? null : body.low_booking_max,
      month_label: monthLabel,
      recipients: recipients.map((r) => ({
        member_code: r.member_code,
        name: r.name,
        count: r.count,
      })),
      recipient_count: recipients.length,
      skipped,
      over_threshold_count: overThresholdCount,
      intro_preview: introPreview,
      message_summary:
        `本文＋空き枠カード${Math.min(ctx.coveredStarts.length, 11)}枚＋一覧カード` +
        (ctx.coveredStarts.length > 11 ? "（12枠目以降は一覧ページから選択）" : ""),
    };

    if (body.dry_run) return museJson(base);

    // 招待限定シフトは実送信の直前に作成・招待限定化し、空きを再確認する。
    if (body.invite_shift) {
      const ensured = await resolveShift(true);
      if (!ensured.ok) {
        return museJson(
          {
            ok: false,
            error: ensured.error,
            store_name: storeName,
            date,
            open_starts: ensured.openStarts,
            dry_run: false,
          },
          ensured.error === "no_open_slots" ? 200 : 422
        );
      }
      ctx = ensured.ctx;
      inviteShiftInfo =
        (ensured as { inviteShift?: InviteOnlyShiftInfo }).inviteShift ?? inviteShiftInfo;
    }

    // 実送信: 会員ごとに冪等ログを確保してから送る。記録できなければ送らない。
    const logs = (supabase as any).from("muse_line_message_logs");
    const results: Array<Record<string, unknown>> = [];

    for (const recipient of recipients) {
      const built = await buildMemberOpenSlotInvite({
        supabase,
        ctx,
        memberId: recipient.id,
        introForSlots: (slots) =>
          renderOpenSlotIntro(body.intro, {
            storeName,
            dateLabel: ctx.dateLabel,
            slotStarts: slots.map((s) => hhmmJst(s.start_at)),
            isToday: date === today,
          }),
        slotLabels: body.slot_labels,
        altTextForSlots: (slots) =>
          `${date === today ? "本日" : ctx.dateLabel} ${storeName}店の空き ${slots
            .map((s) => hhmmJst(s.start_at))
            .join(" / ")}`,
      });
      if (!built.ok) {
        results.push({
          member_code: recipient.member_code,
          name: recipient.name,
          ok: false,
          status: "skipped",
          error: built.error,
          slots: [],
        });
        continue;
      }

      const slotStarts = built.slots.map((s) => hhmmJst(s.start_at));
      const intro = renderOpenSlotIntro(body.intro, {
        storeName,
        dateLabel: ctx.dateLabel,
        slotStarts,
        isToday: date === today,
      });
      const textHash = createHash("sha256")
        .update(`${storeName}|${date}|${slotStarts.join(",")}|${intro}`, "utf8")
        .digest("hex");
      const derivedKey = `${body.idempotency_key}:${recipient.member_code}`;
      const channelKey =
        normalizeLineChannelKey(recipient.line_channel_key) ??
        lineChannelKeyForStoreName(storeName);

      const { data: inserted, error: insertErr } = await logs
        .insert({
          idempotency_key: derivedKey,
          member_id: recipient.id,
          member_code: recipient.member_code,
          purpose: "open_slot_invite",
          text_hash: textHash,
          text_length: intro.length,
          status: "pending",
          channel_key: channelKey,
        })
        .select("id")
        .maybeSingle();

      if (insertErr) {
        const isDuplicate =
          insertErr.code === "23505" || /duplicate|unique/i.test(String(insertErr.message));
        if (!isDuplicate) {
          console.error("[muse-api] open-slot log insert failed", insertErr);
          results.push({
            member_code: recipient.member_code,
            name: recipient.name,
            ok: false,
            status: "failed",
            error: "log_insert_failed",
            slots: slotStarts,
          });
          continue;
        }
        const { data: existing } = await logs
          .select("member_id, text_hash, status, sent_at, error")
          .eq("idempotency_key", derivedKey)
          .maybeSingle();
        if (!existing || existing.member_id !== recipient.id || existing.text_hash !== textHash) {
          results.push({
            member_code: recipient.member_code,
            name: recipient.name,
            ok: false,
            status: "conflict",
            error: "idempotency_conflict",
            slots: slotStarts,
          });
          continue;
        }
        results.push({
          member_code: recipient.member_code,
          name: recipient.name,
          ok: existing.status === "sent",
          duplicate: true,
          status: existing.status,
          sent_at: existing.sent_at,
          error: existing.status === "failed" ? existing.error : undefined,
          slots: slotStarts,
        });
        continue;
      }

      const logId = (inserted as { id: string }).id;
      const sent = await pushInviteShiftLine({
        lineUserId: recipient.line_user_id,
        memberCode: recipient.member_code,
        lineChannelKey: recipient.line_channel_key,
        storeName,
        messages: built.messages,
      });
      const sentAt = sent.ok ? new Date().toISOString() : null;
      const { error: updateErr } = await logs
        .update({
          status: sent.ok ? "sent" : "failed",
          error: sent.ok
            ? null
            : String(sent.error ?? sent.body ?? `line_status_${sent.status ?? "unknown"}`).slice(0, 500),
          sent_at: sentAt,
        })
        .eq("id", logId);
      if (updateErr) console.error("[muse-api] open-slot log update failed", updateErr);

      results.push({
        member_code: recipient.member_code,
        name: recipient.name,
        ok: sent.ok,
        duplicate: false,
        status: sent.ok ? "sent" : "failed",
        sent_at: sentAt,
        error: sent.ok ? undefined : "line_push_failed",
        line_status: sent.status ?? null,
        slots: slotStarts,
      });
    }

    return museJson({
      ...base,
      trainer_name: ctx.trainerName,
      open_starts: ctx.openStarts,
      slots: ctx.coveredStarts.map((start) => ({
        start,
        end: addMinutesHhmm(start, 30),
        label: `${start}〜${addMinutesHhmm(start, 30)}`,
        slot_label: body.slot_labels?.[start] ?? null,
      })),
      uncovered_open_starts: ctx.uncoveredStarts,
      invite_shift: inviteShiftInfo
        ? {
            trainer_name: inviteShiftInfo.trainerName,
            start: inviteShiftInfo.start,
            end: inviteShiftInfo.end,
            visibility: inviteShiftInfo.visibility,
            exists: inviteShiftInfo.exists,
            ensured: inviteShiftInfo.ensured,
            unavailable_starts: inviteShiftInfo.unavailableStarts,
          }
        : null,
      ok: results.every((r) => r.ok),
      sent_count: results.filter((r) => r.status === "sent" && !r.duplicate).length,
      duplicate_count: results.filter((r) => r.duplicate).length,
      failed_count: results.filter((r) => !r.ok).length,
      results,
    });
  } catch (e) {
    console.error("[muse-api] open-slot-invites error", e);
    return museJson({ ok: false, error: "internal_error" }, 500);
  }
}

function addMinutesHhmm(hhmm: string, minutes: number): string {
  const [h, m] = hhmm.split(":").map(Number);
  const total = h * 60 + m + minutes;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
