import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BODY_PHOTO_ANGLES,
  BODY_PHOTO_ANGLE_LABELS,
  MEMBER_BODY_PHOTO_BUCKET,
  listBodyPhotoSetsForMember,
  pathColumnForAngle,
  type BodyPhotoAngle,
  type MemberBodyPhotoSetRow,
  type MemberBodyPhotoSetView,
} from "@/lib/memberBodyPhotos";
import {
  isMissingPostureTable,
  postureSourceKey,
  sanitizeMemberLabPosture,
  toMemberLabPostureView,
  type MemberLabPostureResult,
  type MemberLabPostureRow,
  type MemberLabPostureView,
} from "@/lib/memberLabPosture";
import type { Database } from "@/types/database";

type PhotoForAnalysis = {
  angle: BodyPhotoAngle;
  label: string;
  base64: string;
  mimeType: string;
};

const SYSTEM_PROMPT = [
  "あなたはパーソナルジムの会員向けに、立ち姿勢の写真から見立てを書く人です。JSONのみ返してください。",
  "これは医学的な診断ではありません。病名（側弯症、ヘルニア、分離症など）は書かない。見える事実は「〜に見える」「〜の可能性がある」と書く。",
  "体重・体脂肪・見た目の魅力・性別の断定、体型の良し悪しは書かない。服や角度で輪郭が読めないことは limits に書く。",
  "写真に写っていない方向は断定しない。側面が無ければ骨盤の前後傾を断定しない。背面が無ければ肩甲骨の位置を断定しない。正面が無ければ左右差を断定しない。",
  "左右の呼び方: 正面では画面の左が本人の右、画面の右が本人の左。背面では画面の左が本人の左。ラベル「左横」は本人の左側面、「右横」は本人の右側面。",
  "立ち位置が斜め、片足に体重が乗っている、カメラが低い・高い、顔や足が切れている、服が厚いときは、その影響を limits に書き、その部分の所見は弱めるか省略する。",
  "posture_type は次のどれか1つ。kypho_lordosis（カイフォシス・ロードシス: 頭が前、胸椎が丸い、腰椎が反り、骨盤が前傾しやすい）、sway（スウェイ: 骨盤全体が前に出て、上半身が後ろに残り、膝が伸びやすい）、sway_back（スウェイバック: 骨盤が前に出て、胸から上が後ろに倒れ、股関節が伸び、腰の反りは弱く背中が丸く見えやすい）、unclear（写真不足や写り方で型を決められない）。近い型が複数あるときは、いちばん近い1つを選び、混ざっている点は summary に書く。",
  "tight は硬く縮こまりやすい筋肉、release はほぐしたほうがいい筋肉、strengthen は鍛えたほうがいい筋肉。それぞれ最大4件。筋肉名と、写真のどの見え方からそう読むかを短く。写真とつながらない一般論は足さない。",
  "summary は会員が20秒で読める日本語。2〜3文。型の名前を入れてよい。",
  "confidence は 0〜1。全身が揃い輪郭が読めるほど高く、写真が少ない・切れている・服で見えないほど低く。",
  '形: {"posture_type":"kypho_lordosis","summary":"","observations":[{"region":"頭・頸部","finding":""}],"tight":[{"target":"","why":""}],"release":[{"target":"","why":""}],"strengthen":[{"target":"","why":""}],"limits":"","confidence":0.6}',
].join("");

async function downloadPhoto(
  supabase: SupabaseClient<Database>,
  path: string
): Promise<{ base64: string; mimeType: string } | null> {
  const { data, error } = await supabase.storage.from(MEMBER_BODY_PHOTO_BUCKET).download(path);
  if (error || !data) return null;
  const bytes = Buffer.from(await data.arrayBuffer());
  if (bytes.length === 0) return null;
  const mimeType = data.type?.startsWith("image/") ? data.type : "image/jpeg";
  return { base64: bytes.toString("base64"), mimeType };
}

export async function analyzeMemberLabPosturePhotos(
  photos: PhotoForAnalysis[]
): Promise<{ ok: true; result: MemberLabPostureResult; model: string } | { ok: false; error: string }> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return { ok: false, error: "姿勢評価のキーが未設定です" };
  if (photos.length === 0) return { ok: false, error: "評価できる写真がありません" };

  const model = process.env.OPENAI_POSTURE_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || "gpt-4o";
  const userContent: Array<Record<string, unknown>> = [
    {
      type: "text",
      text: `体の写真は${photos.length}枚です。各画像の直前にある【】が撮影方向です。立ち姿勢を読み、カイフォシス・ロードシス、スウェイ、スウェイバックのどれに近いか、硬い筋肉、ほぐしたほうがいい筋肉、鍛えたほうがいい筋肉をJSONで返してください。`,
    },
  ];
  for (const photo of photos) {
    userContent.push({ type: "text", text: `【${photo.label}】` });
    userContent.push({
      type: "image_url",
      image_url: { url: `data:${photo.mimeType};base64,${photo.base64}`, detail: "high" },
    });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55_000);
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userContent },
        ],
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return { ok: false, error: `評価に失敗しました（${res.status}）${detail.slice(0, 80)}` };
    }
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = String(json?.choices?.[0]?.message?.content ?? "");
    const parsed = JSON.parse(text) as unknown;
    const result = sanitizeMemberLabPosture(parsed);
    if (!result) return { ok: false, error: "評価結果を読み取れませんでした" };
    return { ok: true, result, model };
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      return { ok: false, error: "評価がタイムアウトしました。もう一度試してください" };
    }
    const message = e instanceof Error ? e.message : "評価に失敗しました";
    return { ok: false, error: message };
  } finally {
    clearTimeout(timer);
  }
}

export async function loadLatestPostureContext(
  supabase: SupabaseClient<Database>,
  memberId: string
): Promise<{
  photoSet: MemberBodyPhotoSetView | null;
  sourceKey: string | null;
  analysis: MemberLabPostureView | null;
  stale: boolean;
}> {
  const sets = await listBodyPhotoSetsForMember(supabase, memberId, 1);
  const photoSet = sets[0] ?? null;
  if (!photoSet) return { photoSet: null, sourceKey: null, analysis: null, stale: false };

  const { data: row, error } = await supabase
    .from("member_body_photo_sets")
    .select("*")
    .eq("id", photoSet.id)
    .eq("member_id", memberId)
    .maybeSingle();
  if (error) throw error;
  const sourceKey = row ? postureSourceKey(row as MemberBodyPhotoSetRow) : null;

  const analysisQuery = await (supabase as any)
    .from("member_posture_analyses")
    .select("*")
    .eq("member_id", memberId)
    .eq("photo_set_id", photoSet.id)
    .maybeSingle();
  if (analysisQuery.error) {
    if (isMissingPostureTable(String(analysisQuery.error.message ?? ""))) {
      return { photoSet, sourceKey, analysis: null, stale: true };
    }
    throw analysisQuery.error;
  }
  const analysis = analysisQuery.data ? toMemberLabPostureView(analysisQuery.data as MemberLabPostureRow) : null;
  const stale = !analysis || !sourceKey || analysis.source_key !== sourceKey;
  return { photoSet, sourceKey, analysis: stale ? null : analysis, stale };
}

export async function generateMemberLabPosture(params: {
  supabase: SupabaseClient<Database>;
  memberId: string;
}): Promise<
  | { ok: true; photoSet: MemberBodyPhotoSetView; analysis: MemberLabPostureView }
  | { ok: false; error: string; status: number }
> {
  const { supabase, memberId } = params;
  const sets = await listBodyPhotoSetsForMember(supabase, memberId, 1);
  const photoSet = sets[0] ?? null;
  if (!photoSet) return { ok: false, error: "体の写真がまだありません", status: 400 };

  const { data: row, error } = await supabase
    .from("member_body_photo_sets")
    .select("*")
    .eq("id", photoSet.id)
    .eq("member_id", memberId)
    .maybeSingle();
  if (error) return { ok: false, error: error.message, status: 500 };
  if (!row) return { ok: false, error: "体の写真が見つかりません", status: 404 };

  const set = row as MemberBodyPhotoSetRow;
  const photos: PhotoForAnalysis[] = [];
  for (const angle of BODY_PHOTO_ANGLES) {
    const column = pathColumnForAngle(angle) as "front_path" | "back_path" | "side_left_path" | "side_right_path";
    const path = set[column];
    if (!path) continue;
    const file = await downloadPhoto(supabase, path);
    if (!file) continue;
    photos.push({ angle, label: BODY_PHOTO_ANGLE_LABELS[angle], ...file });
  }
  if (photos.length === 0) return { ok: false, error: "この日の写真を読み込めませんでした", status: 400 };

  const analyzed = await analyzeMemberLabPosturePhotos(photos);
  if (!analyzed.ok) return { ok: false, error: analyzed.error, status: analyzed.error.includes("未設定") ? 503 : 502 };

  const now = new Date().toISOString();
  const payload = {
    member_id: memberId,
    photo_set_id: photoSet.id,
    source_key: postureSourceKey(set),
    angles: photos.map((photo) => photo.angle),
    result: analyzed.result,
    model: analyzed.model,
    generated_at: now,
    updated_at: now,
  };
  const saved = await (supabase as any)
    .from("member_posture_analyses")
    .upsert(payload, { onConflict: "photo_set_id" })
    .select("*")
    .single();
  if (saved.error) return { ok: false, error: saved.error.message, status: 500 };
  const analysis = toMemberLabPostureView(saved.data as MemberLabPostureRow);
  if (!analysis) return { ok: false, error: "評価結果を保存できませんでした", status: 500 };
  return { ok: true, photoSet, analysis };
}
