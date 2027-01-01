"use client";

import {
  BODY_PHOTO_ANGLE_LABELS,
  type BodyPhotoAngle,
  type MemberBodyPhotoSetView,
} from "@/lib/memberBodyPhotos";
import {
  POSTURE_TYPE_HINTS,
  POSTURE_TYPE_IDS,
  POSTURE_TYPE_LABELS,
  postureConfidenceLabel,
  type MemberLabPostureResult,
  type MemberLabPostureView,
  type PostureMuscleItem,
} from "@/lib/memberLabPosture";
import { useEffect, useRef, useState } from "react";

const ANGLE_URL: Record<BodyPhotoAngle, keyof MemberBodyPhotoSetView> = {
  front: "front_url",
  back: "back_url",
  side_left: "side_left_url",
  side_right: "side_right_url",
};

const GRID_LINES = [14, 30, 48, 66, 84];

type PostureResponse = {
  photoSet?: MemberBodyPhotoSetView | null;
  analysis?: MemberLabPostureView | null;
  stale?: boolean;
  error?: string;
};

function photosOf(set: MemberBodyPhotoSetView | null) {
  if (!set) return [];
  return (Object.keys(ANGLE_URL) as BodyPhotoAngle[])
    .map((angle) => {
      const url = set[ANGLE_URL[angle]];
      return typeof url === "string" && url ? { angle, label: BODY_PHOTO_ANGLE_LABELS[angle], url } : null;
    })
    .filter((item): item is { angle: BodyPhotoAngle; label: string; url: string } => Boolean(item));
}

function PosturePhoto({ url, label }: { url: string; label: string }) {
  return (
    <figure>
      <div className="relative overflow-hidden rounded-xl bg-[#0E1922]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={`${label}の立ち姿勢`} className="block h-auto w-full" />
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <line x1="50" y1="0" x2="50" y2="100" stroke="rgba(72,229,181,0.9)" strokeWidth="0.45" />
          {GRID_LINES.map((y) => (
            <line key={y} x1="0" y1={y} x2="100" y2={y} stroke="rgba(100,184,219,0.7)" strokeWidth="0.35" />
          ))}
        </svg>
      </div>
      <figcaption className="mt-1 text-center text-[11px] text-[#91A6B0]">{label}</figcaption>
    </figure>
  );
}

function MuscleList({ title, items }: { title: string; items: PostureMuscleItem[] }) {
  return (
    <div className="rounded-2xl bg-[#192A35] p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {items.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={`${title}-${item.target}`} className="rounded-xl bg-[#223742] px-3 py-2">
              <div className="text-sm font-semibold">{item.target}</div>
              {item.why ? <p className="mt-1 text-xs leading-relaxed text-[#91A6B0]">{item.why}</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-[#91A6B0]">写真からは、はっきりした筋肉までは読めませんでした。</p>
      )}
    </div>
  );
}

export function PostureEvalSection({
  bodyPhotos,
  onNeedPhotos,
}: {
  bodyPhotos: MemberBodyPhotoSetView[] | null;
  onNeedPhotos: () => void;
}) {
  const fallbackSet = bodyPhotos && bodyPhotos.length > 0 ? bodyPhotos[0] : null;
  const [photoSet, setPhotoSet] = useState<MemberBodyPhotoSetView | null>(fallbackSet);
  const [analysis, setAnalysis] = useState<MemberLabPostureView | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  async function runAnalysis() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/member/lab-posture", { method: "POST" });
      const json = (await res.json().catch(() => ({}))) as PostureResponse;
      if (!res.ok) throw new Error(json.error ?? "姿勢を評価できませんでした");
      setPhotoSet(json.photoSet ?? null);
      setAnalysis(json.analysis ?? null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "姿勢を評価できませんでした");
    } finally {
      setRunning(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/member/lab-posture", { cache: "no-store" });
        const json = (await res.json().catch(() => ({}))) as PostureResponse;
        if (!res.ok) throw new Error(json.error ?? "姿勢評価を読み込めませんでした");
        if (cancelled) return;
        setPhotoSet(json.photoSet ?? fallbackSet);
        setAnalysis(json.analysis ?? null);
        if (json.photoSet && (!json.analysis || json.stale) && !started.current) {
          started.current = true;
          await runAnalysis();
        }
      } catch (e: unknown) {
        if (!cancelled) setError(e instanceof Error ? e.message : "姿勢評価を読み込めませんでした");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
    // 初回だけ読み、写真の有無はAPIの結果を正とする
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const photos = photosOf(photoSet);
  const result: MemberLabPostureResult | null = analysis?.result ?? null;

  if (!loading && photos.length === 0) {
    return (
      <section className="space-y-3">
        <div className="rounded-2xl bg-[#192A35] p-4">
          <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">POSTURE CHECK</div>
          <h2 className="mt-1 text-lg font-bold">立ち姿勢を見る</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#91A6B0]">
            体の写真を登録すると、グリッド線を重ねて姿勢を評価します。正面、背面、横からの写真があると読み取りやすくなります。
          </p>
          <button
            type="button"
            onClick={onNeedPhotos}
            className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922]"
          >
            身体の変化で写真を登録
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <div className="rounded-2xl bg-[#192A35] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">POSTURE CHECK</div>
            <h2 className="mt-1 text-lg font-bold">立ち姿勢を見る</h2>
          </div>
          {photoSet?.photo_date ? <div className="text-xs font-semibold text-[#48E5B5]">{photoSet.photo_date}</div> : null}
        </div>
        <p className="mt-1 text-sm text-[#91A6B0]">最新の体の写真にグリッド線を重ね、立ち方の傾向を見ます。</p>
        {loading && photos.length === 0 ? <p className="mt-3 text-sm text-[#91A6B0]">写真を読み込んでいます</p> : null}
        {photos.length > 0 ? (
          <div className={`mt-3 grid gap-2 ${photos.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}>
            {photos.map((photo) => (
              <PosturePhoto key={photo.angle} url={photo.url} label={photo.label} />
            ))}
          </div>
        ) : null}
        <p className="mt-3 text-[11px] leading-relaxed text-[#91A6B0]">
          縦線は体の中心、横線は頭・肩・骨盤・膝・足首の高さを見る目安です。写真からの見立てで、診断ではありません。
        </p>
      </div>

      {running ? (
        <div className="rounded-2xl bg-[#192A35] p-4 text-sm text-[#91A6B0]">写真から姿勢を評価しています</div>
      ) : null}
      {error ? (
        <div className="rounded-2xl bg-[#192A35] p-4">
          <p className="text-sm text-[#E7C76B]">{error}</p>
          {photos.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                started.current = true;
                void runAnalysis();
              }}
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#223742] text-sm font-semibold"
            >
              もう一度評価する
            </button>
          ) : null}
        </div>
      ) : null}

      {result ? (
        <>
          <div className="rounded-2xl bg-[#192A35] p-4">
            <div className="text-[11px] font-semibold tracking-[0.14em] text-[#64B8DB]">POSTURE TYPE</div>
            <h3 className="mt-1 text-lg font-bold">{result.posture_label}</h3>
            <p className="mt-1 text-sm text-[#91A6B0]">{POSTURE_TYPE_HINTS[result.posture_type]}</p>
            {result.summary ? <p className="mt-3 text-sm leading-relaxed">{result.summary}</p> : null}
            <p className="mt-2 text-xs text-[#91A6B0]">{postureConfidenceLabel(result.confidence)}</p>
            <div className="mt-3 grid gap-2">
              {POSTURE_TYPE_IDS.filter((id) => id !== "unclear").map((id) => (
                <div
                  key={id}
                  className={`rounded-xl px-3 py-2 ${
                    result.posture_type === id ? "bg-[#48E5B5] text-[#0E1922]" : "bg-[#223742] text-[#91A6B0]"
                  }`}
                >
                  <div className="text-sm font-semibold">{POSTURE_TYPE_LABELS[id]}</div>
                  <div className={`mt-0.5 text-[11px] ${result.posture_type === id ? "text-[#0E1922]" : "text-[#91A6B0]"}`}>
                    {POSTURE_TYPE_HINTS[id]}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {result.observations.length > 0 ? (
            <div className="rounded-2xl bg-[#192A35] p-4">
              <h3 className="text-sm font-semibold">写真から見えたこと</h3>
              <ul className="mt-3 space-y-2">
                {result.observations.map((item) => (
                  <li key={`${item.region}-${item.finding}`} className="rounded-xl bg-[#223742] px-3 py-2">
                    <div className="text-xs font-semibold text-[#64B8DB]">{item.region}</div>
                    <p className="mt-1 text-sm leading-relaxed">{item.finding}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <MuscleList title="硬い筋肉" items={result.tight} />
          <MuscleList title="ほぐしたほうがいい筋肉" items={result.release} />
          <MuscleList title="鍛えたほうがいい筋肉" items={result.strengthen} />

          {result.limits ? (
            <div className="rounded-2xl bg-[#192A35] p-4">
              <h3 className="text-sm font-semibold">読み取りの限界</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#91A6B0]">{result.limits}</p>
            </div>
          ) : null}

          <button
            type="button"
            disabled={running}
            onClick={() => {
              started.current = true;
              void runAnalysis();
            }}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#223742] text-sm font-semibold disabled:opacity-60"
          >
            もう一度評価する
          </button>
        </>
      ) : null}
    </section>
  );
}
