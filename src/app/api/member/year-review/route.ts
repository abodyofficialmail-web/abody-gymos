import { DateTime } from "luxon";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { verifyYearReviewSigned } from "@/lib/yearReview2027Signed";
import {
  buildYearReviewKarteContent,
  validateYearReviewAnswers,
  type YearReviewAnswers,
} from "@/lib/yearReview2027";

export const dynamic = "force-dynamic";

const TZ = "Asia/Tokyo";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "access-control-allow-origin": "*" },
  });
}

function isMissingTable(err: { code?: string; message?: string } | null | undefined): boolean {
  const code = String(err?.code ?? "");
  const message = String(err?.message ?? "");
  return code === "PGRST205" || message.includes("year_review_2027") || message.includes("Could not find the table");
}

async function resolveTrainerId(
  supabase: ReturnType<typeof createSupabaseServiceClient>,
  storeId: string | null | undefined
): Promise<string | null> {
  if (storeId) {
    const { data } = await supabase
      .from("trainers")
      .select("id")
      .eq("store_id", storeId)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();
    if (data?.id) return data.id;
  }
  const { data } = await supabase.from("trainers").select("id").eq("is_active", true).limit(1).maybeSingle();
  return data?.id ?? null;
}

async function loadMember(s: string, sig: string) {
  const signed = verifyYearReviewSigned(s, sig);
  if (!signed) return { ok: false as const, status: 400, error: "リンクが無効または期限切れです" };

  const supabase = createSupabaseServiceClient();
  const { data: member, error } = await supabase
    .from("members")
    .select("id, member_code, name, display_name, store_id, is_active")
    .eq("id", signed.member_id)
    .maybeSingle();
  if (error) return { ok: false as const, status: 500, error: "会員の確認に失敗しました" };
  if (!member?.id || member.is_active === false) {
    return { ok: false as const, status: 404, error: "会員が見つかりません" };
  }

  let storeName = "";
  if (member.store_id) {
    const { data: store } = await supabase.from("stores").select("name").eq("id", member.store_id).maybeSingle();
    storeName = store?.name ?? "";
  }

  let alreadyResponded = false;
  const { data: existing, error: existErr } = await supabase
    .from("year_review_2027_responses")
    .select("id")
    .eq("member_id", member.id)
    .limit(1)
    .maybeSingle();
  if (existErr && !isMissingTable(existErr)) {
    return { ok: false as const, status: 500, error: "回答状況の確認に失敗しました" };
  }
  alreadyResponded = Boolean(existing?.id);
  if (!alreadyResponded) {
    const { data: notes, error: noteErr } = await supabase
      .from("client_notes")
      .select("id, content")
      .eq("member_id", member.id)
      .ilike("content", "%【2027年の目標アンケート%")
      .limit(1);
    if (noteErr) return { ok: false as const, status: 500, error: "回答状況の確認に失敗しました" };
    alreadyResponded = Boolean(notes?.some((note) => String(note.content ?? "").includes("【2027年の目標アンケート")));
  }

  return {
    ok: true as const,
    supabase,
    member,
    store_name: storeName,
    signed,
    already_responded: alreadyResponded,
  };
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const s = url.searchParams.get("s") ?? "";
    const sig = url.searchParams.get("sig") ?? "";
    if (!s || !sig) return json({ error: "リンクが不正です" }, 400);
    const ctx = await loadMember(s, sig);
    if (!ctx.ok) return json({ error: ctx.error }, ctx.status);
    return json({
      survey: {
        member_code: ctx.member.member_code,
        member_name: ctx.member.display_name || ctx.member.name || "",
        store_name: ctx.store_name,
        already_responded: ctx.already_responded,
      },
    });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "読み込みに失敗しました" }, 500);
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { s?: string; sig?: string; answers?: unknown } | null;
    const s = String(body?.s ?? "");
    const sig = String(body?.sig ?? "");
    if (!s || !sig) return json({ error: "リンクが不正です" }, 400);

    const ctx = await loadMember(s, sig);
    if (!ctx.ok) return json({ error: ctx.error }, ctx.status);
    if (ctx.already_responded) return json({ error: "すでに回答済みです" }, 409);

    const parsed = validateYearReviewAnswers(body?.answers, { memberId: ctx.member.id });
    if (!parsed.ok) return json({ error: parsed.error }, 400);
    const answers: YearReviewAnswers = parsed.value;

    const answeredAt = DateTime.now().setZone(TZ);
    const answeredAtYmd = answeredAt.toFormat("yyyy-MM-dd");
    const content = buildYearReviewKarteContent({
      memberCode: ctx.member.member_code,
      memberName: ctx.member.display_name || ctx.member.name || "",
      answeredAtYmd,
      answers,
    });

    let noteId: string | null = null;
    if (ctx.member.store_id) {
      const trainerId = await resolveTrainerId(ctx.supabase, ctx.member.store_id);
      if (trainerId) {
        const { data: note, error: noteErr } = await ctx.supabase
          .from("client_notes")
          .insert({
            member_id: ctx.member.id,
            store_id: ctx.member.store_id,
            trainer_id: trainerId,
            date: answeredAtYmd,
            content,
          })
          .select("id")
          .single();
        if (noteErr) console.error("year review karte insert failed", noteErr.message);
        noteId = note?.id ?? null;
      }
    }

    const { data: inserted, error: insertErr } = await ctx.supabase
      .from("year_review_2027_responses")
      .insert({
        invite_id: ctx.signed.invite_id ?? null,
        member_id: ctx.member.id,
        store_id: ctx.member.store_id,
        client_note_id: noteId,
        q1_change: answers.q1,
        q2_changes: answers.q2,
        q2_other: answers.q2_other,
        q3_goals: answers.q3,
        q3_other: answers.q3_other,
        q4_detail: answers.q4,
        q5_support: answers.q5,
        q5_other: answers.q5_other,
        q6_photo_path: answers.q6_photo_path,
        q7_photo_note: answers.q7,
        q8_likes: answers.q8,
        q8_other: answers.q8_other,
        q9_improvements: answers.q9,
        q9_other: answers.q9_other,
        q10_slots: answers.q10,
        q11_comment: answers.q11,
      })
      .select("id")
      .single();

    if (insertErr && !isMissingTable(insertErr)) {
      console.error("year review response insert failed", insertErr.message);
    }
    if (!noteId && (insertErr || !inserted?.id)) {
      return json({ error: "回答の保存に失敗しました", detail: insertErr?.message }, 500);
    }

    if (ctx.signed.invite_id) {
      await ctx.supabase
        .from("year_review_2027_invites")
        .update({
          responded_at: answeredAt.toUTC().toISO(),
          client_note_id: noteId,
        })
        .eq("id", ctx.signed.invite_id)
        .eq("member_id", ctx.member.id);
    }

    return json({ ok: true });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "送信に失敗しました" }, 500);
  }
}
