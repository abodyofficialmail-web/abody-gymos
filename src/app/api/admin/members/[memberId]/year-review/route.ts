import { jsonResponse } from "@/app/api/booking-v2/_cors";
import { signGoalPhotoUrls } from "@/lib/goalHearingPhotos";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import {
  buildYearReviewKarteContent,
  type YearReviewAnswers,
} from "@/lib/yearReview2027";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return jsonResponse({}, 200);
}

async function resolveMemberId(ctx: { params: { memberId: string } | Promise<{ memberId: string }> }) {
  const params = await ctx.params;
  return String(params?.memberId ?? "").trim();
}

export async function GET(_request: Request, ctx: { params: { memberId: string } }) {
  try {
    const memberId = await resolveMemberId(ctx);
    if (!memberId) return jsonResponse({ error: "memberId が不正です" }, 400);

    const supabase = createSupabaseServiceClient();
    const { data: member, error: memberErr } = await supabase
      .from("members")
      .select("id, member_code, name, display_name")
      .eq("id", memberId)
      .maybeSingle();
    if (memberErr) return jsonResponse({ error: "会員の取得に失敗しました", detail: memberErr.message }, 500);
    if (!member) return jsonResponse({ error: "会員が見つかりません" }, 404);

    const { data: response, error: respErr } = await supabase
      .from("year_review_2027_responses")
      .select(
        "id, created_at, q1_change, q2_changes, q2_other, q3_goals, q3_other, q4_detail, q5_support, q5_other, q6_photo_path, q7_photo_note, q8_likes, q8_other, q9_improvements, q9_other, q10_slots, q11_comment"
      )
      .eq("member_id", memberId)
      .maybeSingle();

    const tableMissing =
      Boolean(respErr) &&
      (respErr?.code === "PGRST205" ||
        respErr?.message?.includes("year_review_2027_responses") ||
        respErr?.message?.includes("Could not find the table"));
    if (respErr && !tableMissing) {
      return jsonResponse({ error: "アンケートの取得に失敗しました", detail: respErr.message }, 500);
    }
    if (!response) {
      const { data: notes, error: noteErr } = await supabase
        .from("client_notes")
        .select("id, content, created_at")
        .eq("member_id", memberId)
        .ilike("content", "%【2027年の目標アンケート%")
        .order("created_at", { ascending: false })
        .limit(5);
      if (noteErr) return jsonResponse({ error: "アンケートの取得に失敗しました", detail: noteErr.message }, 500);
      const note = (notes ?? []).find((row) => String(row.content ?? "").includes("【2027年の目標アンケート"));
      if (!note) return jsonResponse({ response: null }, 200);
      const photoPath = String(note.content ?? "").match(/【写真パス】(\S+)/)?.[1] ?? null;
      const photos = photoPath ? await signGoalPhotoUrls(supabase, [photoPath]) : [];
      return jsonResponse({
        response: {
          id: note.id,
          created_at: note.created_at,
          content: note.content,
          photo_url: photos[0]?.url ?? null,
        },
      });
    }

    const answers: YearReviewAnswers = {
      q1: response.q1_change,
      q2: response.q2_changes ?? [],
      q2_other: response.q2_other,
      q3: response.q3_goals ?? [],
      q3_other: response.q3_other,
      q4: response.q4_detail,
      q5: response.q5_support ?? [],
      q5_other: response.q5_other,
      q6_photo_path: response.q6_photo_path,
      q7: response.q7_photo_note,
      q8: response.q8_likes ?? [],
      q8_other: response.q8_other,
      q9: response.q9_improvements ?? [],
      q9_other: response.q9_other,
      q10: response.q10_slots ?? [],
      q11: response.q11_comment,
    };
    const photos = response.q6_photo_path ? await signGoalPhotoUrls(supabase, [response.q6_photo_path]) : [];
    const ymd = String(response.created_at ?? "").slice(0, 10);
    return jsonResponse({
      response: {
        id: response.id,
        created_at: response.created_at,
        content: buildYearReviewKarteContent({
          memberCode: member.member_code,
          memberName: member.display_name || member.name || "",
          answeredAtYmd: ymd,
          answers,
        }),
        photo_url: photos[0]?.url ?? null,
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return jsonResponse({ error: "取得中にエラーが発生しました", detail: message }, 500);
  }
}
