import { getMemberIdFromCookie } from "@/app/api/member/_cookies";
import {
  isBodyPhotoAngle,
  listBodyPhotoSetsForMember,
  uploadBodyPhotoAngle,
  validateBodyPhotoFile,
  validatePhotoDateYmd,
} from "@/lib/memberBodyPhotos";
import { isMemberLabPreview } from "@/lib/memberLabPreview";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

export async function GET() {
  try {
    const memberId = getMemberIdFromCookie();
    if (!memberId) return json({ error: "未ログイン" }, 401);

    const supabase = createSupabaseServiceClient();
    const { data: member, error: mErr } = await (supabase as any)
      .from("members")
      .select("id, is_active")
      .eq("id", memberId)
      .maybeSingle();
    if (mErr) return json({ error: "会員の取得に失敗しました", detail: mErr.message }, 500);
    if (!member || !member.is_active) return json({ error: "未ログイン" }, 401);

    const sets = await listBodyPhotoSetsForMember(supabase, memberId);
    return json({ sets }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    const isMissingTable = message.includes("member_body_photo_sets") && message.includes("does not exist");
    if (isMissingTable) return json({ sets: [] }, 200);
    return json({ error: "取得中にエラーが発生しました", detail: message }, 500);
  }
}

export async function POST(request: Request) {
  try {
    const memberId = getMemberIdFromCookie();
    if (!memberId) return json({ error: "未ログイン" }, 401);

    const supabase = createSupabaseServiceClient();
    const { data: member, error: memberErr } = await (supabase as any)
      .from("members")
      .select("id, member_code, is_active")
      .eq("id", memberId)
      .maybeSingle();
    if (memberErr) return json({ error: "会員の取得に失敗しました" }, 500);
    if (!member || !member.is_active) return json({ error: "未ログイン" }, 401);
    if (!isMemberLabPreview(member.member_code)) return json({ error: "対象外" }, 404);

    const formData = await request.formData();
    const photoDate = String(formData.get("photo_date") ?? "").trim();
    const angleRaw = String(formData.get("angle") ?? "").trim();
    const file = formData.get("file");
    const dateErr = validatePhotoDateYmd(photoDate);
    if (dateErr) return json({ error: dateErr }, 400);
    if (!isBodyPhotoAngle(angleRaw)) return json({ error: "向きが不正です" }, 400);
    if (!(file instanceof File)) return json({ error: "画像ファイルが必要です" }, 400);
    const fileErr = validateBodyPhotoFile(file);
    if (fileErr) return json({ error: fileErr }, 400);

    const fileBytes = await file.arrayBuffer();
    const set = await uploadBodyPhotoAngle({
      supabase,
      memberId,
      photoDate,
      angle: angleRaw,
      fileBytes,
      contentType: file.type === "image/png" || file.type === "image/webp" ? file.type : "image/jpeg",
    });
    return json({ set }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: "写真を保存できませんでした", detail: message }, 500);
  }
}
