import { createHash } from "node:crypto";
import { z } from "zod";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { isMuseLineSendEnabled, requireMuseAuth } from "@/lib/museApiAuth";
import { museJson } from "@/lib/museApi";
import { fetchMemberForLine } from "@/lib/fetchMemberForLine";
import { pushLineTextAsChunks, pushLineTextForMember } from "@/lib/lineMessagingPush";
import { trialLineUserId } from "@/lib/trialBookingInbox";
import { getTrialLineChannelConfigs, trialChannelKeyFromNotes } from "@/lib/lineTrialChannel";
import { normalizeLineChannelKey } from "@/lib/lineChannel";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    member_id: z.string().uuid().optional(),
    member_code: z.string().trim().min(1).max(64).optional(),
    reservation_id: z.string().uuid().optional(),
    text: z.string().min(1).max(4800),
    idempotency_key: z
      .string()
      .trim()
      .min(8)
      .max(128)
      .regex(/^[A-Za-z0-9._:-]+$/, "idempotency_key に使える文字は英数字と . _ : - です"),
    purpose: z.string().trim().max(100).optional(),
  })
  .refine((x) => Boolean(x.member_id || x.member_code || x.reservation_id), {
    message: "member_id、member_code、reservation_id のいずれかが必要です",
  })
  .refine((x) => x.text.trim().length > 0, { message: "text が空です" });

type LogRow = {
  id: string;
  member_id: string | null;
  member_code: string | null;
  text_hash: string;
  status: string;
  channel_key: string | null;
  error: string | null;
  sent_at: string | null;
  created_at: string;
};

/**
 * POST /api/muse/line-messages
 * 認証: MUSE_API_KEY_WRITE ＋ MUSE_LINE_SEND_ENABLED=true の両方が必須。
 * 同じ idempotency_key では二度送らない（前回の結果を返す）。
 * 監査ログ（muse_line_message_logs）への記録に失敗した場合は送信しない。
 */
export async function POST(req: Request) {
  const auth = requireMuseAuth(req, "write");
  if (!auth.ok) return museJson({ ok: false, error: auth.error }, auth.status);
  if (!isMuseLineSendEnabled()) {
    return museJson({ ok: false, error: "line_send_disabled" }, 403);
  }

  const raw = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) {
    return museJson(
      { ok: false, error: "invalid_body", detail: parsed.error.flatten() },
      400
    );
  }
  const { member_id, member_code, reservation_id, text, idempotency_key, purpose } = parsed.data;
  const textHash = createHash("sha256").update(text, "utf8").digest("hex");

  try {
    const supabase = createSupabaseServiceClient();

    // 体験ゲスト宛て：会員レコードが無いため、予約 notes の LINE 宛先へ送る
    if (reservation_id && !member_id && !member_code) {
      const { data: reservation, error: rErr } = await supabase
        .from("reservations")
        .select("id, member_id, guest_name, notes, status, store_id")
        .eq("id", reservation_id)
        .maybeSingle();
      if (rErr) throw rErr;
      if (!reservation) return museJson({ ok: false, error: "reservation_not_found" }, 404);
      if (reservation.status === "cancelled") {
        return museJson({ ok: false, error: "reservation_cancelled" }, 422);
      }
      const notes = String(reservation.notes ?? "");
      const lineUserId = trialLineUserId(notes);
      if (!lineUserId) return museJson({ ok: false, error: "no_line_user_id" }, 422);
      const channelKey = trialChannelKeyFromNotes(notes);
      let channel = getTrialLineChannelConfigs().find((c) => c.key === channelKey);
      if (!channel && reservation.store_id) {
        const { data: store } = await supabase
          .from("stores")
          .select("name")
          .eq("id", reservation.store_id)
          .maybeSingle();
        channel = getTrialLineChannelConfigs().find((c) => c.storeName === store?.name);
      }
      if (!channel?.token) return museJson({ ok: false, error: "trial_channel_not_configured" }, 422);

      const logs = (supabase as any).from("muse_line_message_logs");
      const { data: inserted, error: insertErr } = await logs
        .insert({
          idempotency_key,
          member_id: null,
          member_code: null,
          purpose: purpose ?? "trial_reservation",
          text_hash: textHash,
          text_length: text.length,
          status: "pending",
        })
        .select("id, member_id, member_code, text_hash, status, channel_key, error, sent_at, created_at")
        .maybeSingle();
      if (insertErr) {
        const isDuplicate =
          insertErr.code === "23505" || /duplicate|unique/i.test(String(insertErr.message));
        if (!isDuplicate) {
          console.error("[muse-api] line log insert failed", insertErr);
          return museJson({ ok: false, error: "log_insert_failed" }, 500);
        }
        const { data: existing, error: fetchErr } = await logs
          .select("id, member_id, member_code, text_hash, status, channel_key, error, sent_at, created_at")
          .eq("idempotency_key", idempotency_key)
          .maybeSingle();
        if (fetchErr || !existing) {
          return museJson({ ok: false, error: "idempotency_lookup_failed" }, 500);
        }
        const prev = existing as LogRow;
        if (prev.text_hash !== textHash) {
          return museJson({ ok: false, error: "idempotency_conflict" }, 409);
        }
        return museJson({
          ok: prev.status === "sent",
          duplicate: true,
          status: prev.status,
          reservation_id,
          channel_key: prev.channel_key,
          sent_at: prev.sent_at,
          error: prev.status === "failed" ? prev.error : undefined,
        });
      }

      const result = await pushLineTextAsChunks(channel.token, lineUserId, text);
      const sentAt = result.ok ? new Date().toISOString() : null;
      await logs
        .update({
          status: result.ok ? "sent" : "failed",
          channel_key: channel.key,
          error: result.ok ? null : String(result.body ?? `line_status_${result.status ?? "unknown"}`).slice(0, 500),
          sent_at: sentAt,
        })
        .eq("id", (inserted as LogRow).id);
      if (!result.ok) {
        return museJson(
          { ok: false, duplicate: false, status: "failed", reservation_id, channel_key: channel.key, error: "line_push_failed", line_status: result.status ?? null },
          502
        );
      }
      return museJson({
        ok: true,
        duplicate: false,
        status: "sent",
        reservation_id,
        channel_key: channel.key,
        sent_at: sentAt,
      });
    }

    // 会員の特定（member_code 指定時は id に解決してから既存ヘルパーで取得）
    let memberId = member_id ?? null;
    if (!memberId && member_code) {
      const { data, error } = await supabase
        .from("members")
        .select("id")
        .eq("member_code", member_code)
        .maybeSingle();
      if (error) throw error;
      memberId = data?.id ?? null;
    }
    if (!memberId) return museJson({ ok: false, error: "member_not_found" }, 404);

    const { member, error: memberErr } = await fetchMemberForLine(
      supabase,
      memberId,
      "name, membership_status, store_id"
    );
    if (memberErr) throw new Error(memberErr.message);
    if (!member) return museJson({ ok: false, error: "member_not_found" }, 404);
    if (member_code && member.member_code && member.member_code !== member_code) {
      return museJson({ ok: false, error: "member_mismatch" }, 400);
    }

    const membershipStatus = member.membership_status;
    if (member.is_active === false || membershipStatus === "withdrawn") {
      return museJson({ ok: false, error: "member_inactive" }, 422);
    }
    if (!member.line_user_id) {
      return museJson({ ok: false, error: "no_line_user_id" }, 422);
    }

    // 冪等性・監査ログを先に確保する。記録できない場合は送らない（fail closed）。
    // muse_line_message_logs は database.ts 未収録のため any 経由（line_chat_messages と同じ扱い）
    const logs = (supabase as any).from("muse_line_message_logs");
    const { data: inserted, error: insertErr } = await logs
      .insert({
        idempotency_key,
        member_id: member.id,
        member_code: member.member_code,
        purpose: purpose ?? null,
        text_hash: textHash,
        text_length: text.length,
        status: "pending",
      })
      .select("id, member_id, member_code, text_hash, status, channel_key, error, sent_at, created_at")
      .maybeSingle();

    if (insertErr) {
      const isDuplicate =
        insertErr.code === "23505" || /duplicate|unique/i.test(String(insertErr.message));
      if (!isDuplicate) {
        console.error("[muse-api] line log insert failed", insertErr);
        return museJson({ ok: false, error: "log_insert_failed" }, 500);
      }
      const { data: existing, error: fetchErr } = await logs
        .select("id, member_id, member_code, text_hash, status, channel_key, error, sent_at, created_at")
        .eq("idempotency_key", idempotency_key)
        .maybeSingle();
      if (fetchErr || !existing) {
        return museJson({ ok: false, error: "idempotency_lookup_failed" }, 500);
      }
      const prev = existing as LogRow;
      if (prev.member_id !== member.id || prev.text_hash !== textHash) {
        return museJson({ ok: false, error: "idempotency_conflict" }, 409);
      }
      return museJson({
        ok: prev.status === "sent",
        duplicate: true,
        status: prev.status,
        member_code: prev.member_code,
        channel_key: prev.channel_key,
        sent_at: prev.sent_at,
        error: prev.status === "failed" ? prev.error : undefined,
      });
    }

    const logId = (inserted as LogRow).id;

    // 店舗名フォールバック用（連携チャネル未設定の会員向け）
    let storeName: string | null = null;
    const storeId = member.store_id;
    if (storeId) {
      const { data: store } = await supabase
        .from("stores")
        .select("name")
        .eq("id", storeId)
        .maybeSingle();
      storeName = store?.name ?? null;
    }

    const result = await pushLineTextForMember({
      toUserId: member.line_user_id,
      text,
      memberCode: member.member_code,
      lineChannelKey: normalizeLineChannelKey(member.line_channel_key),
      storeName,
    });

    const sentAt = result.ok ? new Date().toISOString() : null;
    const { error: updateErr } = await logs
      .update({
        status: result.ok ? "sent" : "failed",
        channel_key: result.channelKey,
        error: result.ok ? null : String(result.body ?? `line_status_${result.status ?? "unknown"}`).slice(0, 500),
        sent_at: sentAt,
      })
      .eq("id", logId);
    if (updateErr) {
      // 送信結果自体は確定しているので、ログ更新失敗は記録だけして結果を返す
      console.error("[muse-api] line log update failed", updateErr);
    }

    if (!result.ok) {
      return museJson(
        {
          ok: false,
          duplicate: false,
          status: "failed",
          member_code: member.member_code,
          channel_key: result.channelKey,
          error: "line_push_failed",
          line_status: result.status ?? null,
        },
        502
      );
    }

    return museJson({
      ok: true,
      duplicate: false,
      status: "sent",
      member_code: member.member_code,
      channel_key: result.channelKey,
      sent_at: sentAt,
    });
  } catch (e) {
    console.error("[muse-api] line-messages error", e);
    return museJson({ ok: false, error: "internal_error" }, 500);
  }
}
