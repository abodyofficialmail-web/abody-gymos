import { isBodyPhotoAngle, type BodyPhotoAngle } from "@/lib/memberBodyPhotos";

export const POSTURE_TYPE_IDS = ["kypho_lordosis", "sway", "sway_back", "unclear"] as const;
export type PostureTypeId = (typeof POSTURE_TYPE_IDS)[number];

export const POSTURE_TYPE_LABELS: Record<PostureTypeId, string> = {
  kypho_lordosis: "カイフォシス・ロードシス",
  sway: "スウェイ",
  sway_back: "スウェイバック",
  unclear: "判定しにくい",
};

export const POSTURE_TYPE_HINTS: Record<PostureTypeId, string> = {
  kypho_lordosis: "頭が前、背中が丸く、腰が反りやすい立ち方",
  sway: "骨盤が前に出て、上半身が後ろに残りやすい立ち方",
  sway_back: "骨盤が前に出て、胸から上が後ろに倒れやすい立ち方",
  unclear: "写真の枚数や写り方から、型を一つに決めにくい",
};

export type PostureMuscleItem = { target: string; why: string };
export type PostureObservation = { region: string; finding: string };

export type MemberLabPostureResult = {
  posture_type: PostureTypeId;
  posture_label: string;
  summary: string;
  observations: PostureObservation[];
  tight: PostureMuscleItem[];
  release: PostureMuscleItem[];
  strengthen: PostureMuscleItem[];
  limits: string;
  confidence: number;
};

export type MemberLabPostureView = {
  id: string;
  photo_set_id: string;
  source_key: string;
  angles: BodyPhotoAngle[];
  result: MemberLabPostureResult;
  model: string | null;
  generated_at: string;
};

export type MemberLabPostureRow = {
  id: string;
  member_id: string;
  photo_set_id: string;
  source_key: string;
  angles: string[] | null;
  result: unknown;
  model: string | null;
  generated_at: string;
};

function clip(value: string, max: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function asRecord(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

function textOf(raw: unknown): string {
  if (typeof raw === "string") return raw;
  if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
  return "";
}

function unwrapPayload(raw: unknown): Record<string, unknown> | null {
  const record = asRecord(raw);
  if (!record) return null;
  const nested = asRecord(record.result) ?? asRecord(record.analysis);
  return nested ?? record;
}

function normalizeTypeText(value: string) {
  return value
    .toLowerCase()
    .replace(/[・･\s_-]/g, "")
    .replace(/カイフォシスロードシス|kyphos[ie]slordosis|kypholordosis/g, "kypholordosis")
    .replace(/スウェイバック|swayback/g, "swayback")
    .replace(/スウェイ|sway/g, "sway");
}

export function parsePostureType(raw: unknown): PostureTypeId {
  const text = normalizeTypeText(textOf(raw));
  if (!text) return "unclear";
  if (text.includes("swayback") || text.includes("スウェイバック")) return "sway_back";
  if (text.includes("kypholordosis") || text.includes("カイフォシス")) return "kypho_lordosis";
  if (text === "sway" || text.includes("スウェイ")) return "sway";
  if (text.includes("unclear") || text.includes("判定") || text.includes("不明")) return "unclear";
  if ((POSTURE_TYPE_IDS as readonly string[]).includes(textOf(raw))) return textOf(raw) as PostureTypeId;
  return "unclear";
}

function pairItem(raw: unknown, targetKeys: string[], whyKeys: string[]): PostureMuscleItem | null {
  if (typeof raw === "string") {
    const text = clip(raw, 180);
    if (!text) return null;
    const matched = text.match(/^(.{1,40}?)[（(:：]\s*(.+?)[）)]?\s*$/);
    if (matched) return { target: clip(matched[1], 40), why: clip(matched[2], 160) };
    return { target: text.slice(0, 40), why: "" };
  }
  const record = asRecord(raw);
  if (!record) return null;
  const target = clip(targetKeys.map((key) => textOf(record[key])).find(Boolean) ?? "", 40);
  const why = clip(whyKeys.map((key) => textOf(record[key])).find(Boolean) ?? "", 160);
  if (!target) return null;
  return { target, why };
}

function observationOf(raw: unknown): PostureObservation | null {
  const item = pairItem(raw, ["region", "part", "area", "target", "name"], ["finding", "why", "detail", "note", "text"]);
  if (!item) return null;
  return { region: item.target, finding: item.why || item.target };
}

function muscleList(raw: unknown, limit: number): PostureMuscleItem[] {
  return (Array.isArray(raw) ? raw : [])
    .map((item) => pairItem(item, ["target", "area", "muscle", "part", "name"], ["why", "reason", "detail", "note"]))
    .filter((item): item is PostureMuscleItem => Boolean(item))
    .slice(0, limit);
}

function clampConfidence(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0.5;
  return Math.min(1, Math.max(0, Math.round(n * 100) / 100));
}

export function sanitizeMemberLabPosture(raw: unknown): MemberLabPostureResult | null {
  const record = unwrapPayload(raw);
  if (!record) return null;
  const postureType = parsePostureType(record.posture_type ?? record.type ?? record.posture ?? record.classification);
  const summary = clip(textOf(record.summary ?? record.overview), 400);
  const observations = (Array.isArray(record.observations) ? record.observations : [])
    .map(observationOf)
    .filter((item): item is PostureObservation => Boolean(item))
    .slice(0, 6);
  const tight = muscleList(record.tight ?? record.stiff ?? record.tight_muscles, 4);
  const release = muscleList(record.release ?? record.stretch ?? record.loosen ?? record.release_muscles, 4);
  const strengthen = muscleList(record.strengthen ?? record.train ?? record.strengthen_muscles, 4);
  const limits = clip(textOf(record.limits ?? record.limit ?? record.caveat), 240);
  const hasBody = Boolean(
    summary || observations.length || tight.length || release.length || strengthen.length || postureType !== "unclear"
  );
  if (!hasBody) return null;
  return {
    posture_type: postureType,
    posture_label: POSTURE_TYPE_LABELS[postureType],
    summary,
    observations,
    tight,
    release,
    strengthen,
    limits,
    confidence: clampConfidence(record.confidence),
  };
}

export function postureConfidenceLabel(confidence: number): string {
  if (confidence >= 0.7) return "写真から読み取りやすい";
  if (confidence >= 0.45) return "一部は仮説";
  return "写真だけでは断定しにくい";
}

export function postureSourceKey(row: {
  front_path?: string | null;
  back_path?: string | null;
  side_left_path?: string | null;
  side_right_path?: string | null;
  updated_at?: string | null;
}): string {
  return [row.front_path ?? "", row.back_path ?? "", row.side_left_path ?? "", row.side_right_path ?? "", row.updated_at ?? ""].join(
    "|"
  );
}

export function isMissingPostureTable(message: string) {
  return /member_posture_analyses/i.test(message) && /does not exist|schema cache/i.test(message);
}

export function toMemberLabPostureView(row: MemberLabPostureRow): MemberLabPostureView | null {
  const result = sanitizeMemberLabPosture(row.result);
  if (!result) return null;
  const angles = (row.angles ?? []).filter(isBodyPhotoAngle);
  return {
    id: row.id,
    photo_set_id: row.photo_set_id,
    source_key: row.source_key,
    angles,
    result,
    model: row.model,
    generated_at: row.generated_at,
  };
}
