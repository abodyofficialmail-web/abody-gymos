"use client";

import { BodyMap, partFrequencyColor } from "@/components/member/lab/BodyMap";
import { MonthReport } from "@/components/member/lab/MonthReport";
import type { ShareDraft } from "@/components/member/lab/ShareStudio";
import type { MemberBodyPhotoSetView } from "@/lib/memberBodyPhotos";
import {
  buildPartInsight,
  type LabPartDetailPeriod,
  type LabPartDetailSummary,
} from "@/lib/memberLabActivity";
import { formatIntakeLabel, type MemberNutritionTargetView } from "@/lib/memberNutritionTargets";
import type { MemberWeightLogStats, MemberWeightLogView } from "@/lib/memberWeightLogs";
import { DateTime } from "luxon";
import { useEffect, useMemo, useState } from "react";

const TZ = "Asia/Tokyo";
const PART_LABEL: Record<string, string> = { 腹筋: "腹部・体幹" };
const BODY_TABS = [
  ["photos", "身体の変化"],
  ["parts", "部位分析"],
  ["metrics", "体重・栄養"],
  ["report", "レポート"],
] as const;

type BodyTab = (typeof BODY_TABS)[number][0];
type PartPeriod = "thisWeek" | "thisMonth" | "lastMonth";
type ReportItem = { yearMonth: string; yearMonthLabel: string; visitCount: number; pdfUrl: string | null };

type WeightResponse = {
  today: string;
  logs: MemberWeightLogView[];
  stats: MemberWeightLogStats;
  error?: string;
};

function partLabel(part: string) {
  return PART_LABEL[part] ?? part;
}

function photoUrl(set: MemberBodyPhotoSetView | null | undefined) {
  if (!set) return null;
  return set.front_url || set.back_url || set.side_left_url || set.side_right_url;
}

function pfcPercents(target: MemberNutritionTargetView) {
  const shares = [target.protein_g * 4, target.fat_g * 9, target.carb_g * 4];
  const total = shares.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return { p: 0, f: 0, c: 0, shares, total };
  const rounded = shares.map((value) => Math.floor((value / total) * 100));
  let rest = 100 - rounded.reduce((sum, value) => sum + value, 0);
  const order = shares
    .map((value, index) => ({ index, frac: (value / total) * 100 - Math.floor((value / total) * 100) }))
    .sort((a, b) => b.frac - a.frac);
  for (const item of order) {
    if (rest <= 0) break;
    rounded[item.index] += 1;
    rest -= 1;
  }
  return { p: rounded[0] ?? 0, f: rounded[1] ?? 0, c: rounded[2] ?? 0, shares, total };
}

function commaLabel(label: string) {
  return label.replace(/\d+/g, (digits) => Number(digits).toLocaleString("ja-JP"));
}

export function BodyAnalysisPanel({
  activityLoading,
  activityError,
  partDetails,
  visitGoal,
  weightGoal,
  fatGoal,
  hearingWeight,
  hearingFat,
  bodyPhotos,
  goalPhotos,
  nutritionTarget,
  nutritionLoading,
  progressReports,
  weightLogEnabled,
  onShare,
  onOpenSettings,
  onGoalPhotos,
}: {
  activityLoading: boolean;
  activityError: string | null;
  partDetails: LabPartDetailSummary | null;
  visitGoal: number | null;
  weightGoal: number | null;
  fatGoal: number | null;
  hearingWeight: number | null;
  hearingFat: number | null;
  bodyPhotos: MemberBodyPhotoSetView[] | null;
  goalPhotos: Array<{ index: number; url: string }> | null;
  nutritionTarget: MemberNutritionTargetView | null;
  nutritionLoading: boolean;
  progressReports: ReportItem[] | null;
  weightLogEnabled: boolean;
  onShare: (draft: ShareDraft) => void;
  onOpenSettings: () => void;
  onGoalPhotos: () => void;
}) {
  const [section, setSection] = useState<BodyTab>("photos");

  return (
    <div className="space-y-4 px-4 pt-5">
      <header>
        <div className="text-[11px] font-semibold tracking-[0.18em] text-[#48E5B5]">BODY INTELLIGENCE</div>
        <h1 className="mt-1 text-xl font-bold">身体分析</h1>
        <p className="mt-1 text-sm text-[#91A6B0]">自分の身体を、もっと知る。</p>
      </header>
      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-[#192A35] p-1">
        {BODY_TABS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`min-h-10 rounded-xl px-1 text-[11px] font-semibold ${
              section === id ? "bg-[#48E5B5] text-[#0E1922]" : "text-[#91A6B0]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {section === "parts" ? (
        <PartsSection loading={activityLoading} error={activityError} details={partDetails} />
      ) : null}
      {section === "photos" ? (
        <PhotosSection bodyPhotos={bodyPhotos} goalPhotos={goalPhotos} onShare={onShare} onGoalPhotos={onGoalPhotos} />
      ) : null}
      {section === "metrics" ? (
        <MetricsSection
          enabled={weightLogEnabled}
          weightGoal={weightGoal}
          fatGoal={fatGoal}
          hearingWeight={hearingWeight}
          hearingFat={hearingFat}
          nutritionTarget={nutritionTarget}
          nutritionLoading={nutritionLoading}
          onOpenSettings={onOpenSettings}
        />
      ) : null}
      {section === "report" ? (
        <MonthReport visitGoal={visitGoal} progressReports={progressReports} onShare={onShare} detailed />
      ) : null}
    </div>
  );
}

function PartsSection({
  loading,
  error,
  details,
}: {
  loading: boolean;
  error: string | null;
  details: LabPartDetailSummary | null;
}) {
  const [period, setPeriod] = useState<PartPeriod>("thisMonth");
  const [selected, setSelected] = useState<string | null>(null);
  const current: LabPartDetailPeriod | null = details?.[period] ?? null;
  const counts = Object.fromEntries((current?.parts ?? []).map((row) => [row.part, row.count]));
  const max = Math.max(1, ...(current?.parts ?? []).map((row) => row.count));
  const selectedPart = current?.parts.find((row) => row.part === selected) ?? null;
  const insight = current ? buildPartInsight(current) : null;
  const periodLabel = period === "thisWeek" ? "今週" : period === "lastMonth" ? "前月" : DateTime.now().setZone(TZ).toFormat("M月");

  return (
    <section className="space-y-3">
      <div className="rounded-2xl bg-[#192A35] p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">トレーニング分析</h2>
          <div className="text-xs font-semibold text-[#48E5B5]">{periodLabel}</div>
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[#91A6B0]">
          色は筋肉の発達ではなく、カルテに残った実施日数です。同じ日の同じ部位は1回として数えます。
        </p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {(
            [
              ["thisWeek", "今週"],
              ["thisMonth", "今月"],
              ["lastMonth", "前月"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setPeriod(id);
                setSelected(null);
              }}
              className={`min-h-10 rounded-xl text-sm font-semibold ${
                period === id ? "bg-[#48E5B5] text-[#0E1922]" : "bg-[#223742] text-[#91A6B0]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {loading ? <p className="mt-3 text-sm text-[#91A6B0]">集計しています</p> : null}
        {error ? <p className="mt-3 text-sm text-[#91A6B0]">部位の記録を読み込めませんでした。</p> : null}
        <div className="mt-3">
          <div className="mb-2 text-[11px] font-semibold tracking-[0.14em] text-[#64B8DB]">MUSCLE ACTIVITY</div>
          <BodyMap counts={counts} selected={selected} onSelect={(part) => setSelected((current) => (current === part ? null : part))} />
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1 text-center text-[10px] text-[#91A6B0]">
          {[
            [0, "0回"],
            [1, "1〜2回"],
            [3, "3〜4回"],
            [5, "5回以上"],
          ].map(([count, label]) => (
            <div key={String(label)}>
              <div className="mx-auto h-3 rounded-full" style={{ background: partFrequencyColor(Number(count)) }} />
              <div className="mt-1">{label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-[#192A35] p-4">
        <h3 className="text-sm font-semibold">部位別の実施日数</h3>
        <div className="mt-3 space-y-2">
          {(current?.parts ?? [])
            .filter((row) => ["胸", "背中", "肩", "腕", "腹筋", "脚", "お尻"].includes(row.part))
            .map((row) => (
              <button key={row.part} type="button" onClick={() => setSelected((current) => (current === row.part ? null : row.part))} className="block w-full text-left">
                <div className="flex items-center justify-between text-xs">
                  <span>{partLabel(row.part)}</span>
                  <span className="text-[#91A6B0]">{row.count}回</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#223742]">
                  <div
                    className="h-2 rounded-full"
                    style={{ width: `${Math.round((row.count / max) * 100)}%`, background: partFrequencyColor(row.count) }}
                  />
                </div>
              </button>
            ))}
        </div>
        {(current?.parts ?? []).some((row) => (row.part === "ピラティス" || row.part === "有酸素") && row.count > 0) ? (
          <div className="mt-3 space-y-1 text-xs text-[#91A6B0]">
            {(current?.parts ?? [])
              .filter((row) => (row.part === "ピラティス" || row.part === "有酸素") && row.count > 0)
              .map((row) => (
                <div key={row.part}>
                  {row.part} {row.count}回
                </div>
              ))}
          </div>
        ) : null}
        {current && !current.recorded ? <p className="mt-3 text-sm text-[#91A6B0]">この期間の部位記録はまだありません。</p> : null}
        {current && current.unclassified.length > 0 ? (
          <div className="mt-3 rounded-xl bg-[#223742] px-3 py-2 text-xs text-[#91A6B0]">
            未分類：
            {current.unclassified.map((item) => `${item.name} ${item.count}回`).join("、")}
            。実施0回の部位とは分けています。
          </div>
        ) : null}
      </div>

      {selectedPart ? (
        <div className="rounded-2xl bg-[#223742] p-4">
          <div className="text-sm font-semibold">{partLabel(selectedPart.part)}</div>
          <div className="mt-1 text-xs text-[#91A6B0]">
            実施 {selectedPart.count}回
            {selectedPart.lastDate ? ` · 最終 ${selectedPart.lastDate}` : " · この期間の記録なし"}
          </div>
          {selectedPart.exercises.length > 0 ? (
            <div className="mt-2 space-y-1 text-sm">
              {selectedPart.exercises.map((exercise) => (
                <div key={exercise.name} className="flex justify-between gap-3">
                  <span>{exercise.name}</span>
                  <span className="text-[#91A6B0]">
                    {exercise.count}回 · {exercise.lastDate}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#91A6B0]">この部位に結びつく種目名は、まだ記録にありません。</p>
          )}
        </div>
      ) : null}

      {insight ? (
        <div className="rounded-2xl bg-[#192A35] p-4">
          <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">TRAINING INSIGHT</div>
          <p className="mt-2 text-sm leading-relaxed">{insight}</p>
        </div>
      ) : null}
    </section>
  );
}

function PhotosSection({
  bodyPhotos,
  goalPhotos,
  onShare,
  onGoalPhotos,
}: {
  bodyPhotos: MemberBodyPhotoSetView[] | null;
  goalPhotos: Array<{ index: number; url: string }> | null;
  onShare: (draft: ShareDraft) => void;
  onGoalPhotos: () => void;
}) {
  const [sets, setSets] = useState<MemberBodyPhotoSetView[] | null>(bodyPhotos);
  const [beforeId, setBeforeId] = useState("");
  const [afterId, setAfterId] = useState("");
  const [uploadDate, setUploadDate] = useState(DateTime.now().setZone(TZ).toISODate() ?? "");
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setSets(bodyPhotos);
  }, [bodyPhotos]);

  const latest = sets && sets.length > 0 ? sets[0] : null;
  const oldest = sets && sets.length > 1 ? sets[sets.length - 1] : null;
  const before = sets?.find((set) => set.id === beforeId) ?? oldest;
  const after = sets?.find((set) => set.id === afterId) ?? latest;

  async function upload(angle: "front" | "back", file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setUploadMsg(null);
    try {
      const form = new FormData();
      form.set("photo_date", uploadDate);
      form.set("angle", angle);
      form.set("file", file);
      const res = await fetch("/api/member/body-photos", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as { error?: string }).error ?? "写真を保存できませんでした");
      const listed = await fetch("/api/member/body-photos", { cache: "no-store" });
      const next = await listed.json().catch(() => ({}));
      if (listed.ok) setSets((next as { sets?: MemberBodyPhotoSetView[] }).sets ?? []);
      setUploadMsg("写真を保存しました");
    } catch (e: unknown) {
      setUploadMsg(e instanceof Error ? e.message : "写真を保存できませんでした");
    } finally {
      setBusy(false);
    }
  }

  const goalUrl = goalPhotos?.[0]?.url ?? null;

  return (
    <section className="space-y-3">
      <div className="rounded-2xl bg-[#192A35] p-4">
        <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">BODY TRANSFORMATION</div>
        <h2 className="mt-1 text-lg font-bold">努力を、カタチに。</h2>
        <p className="mt-1 text-sm text-[#91A6B0]">いまの身体と、目標の身体を並べて比べられます。</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <PhotoCard label="NOW" set={latest} onPick={(file) => void upload("front", file)} />
          <GoalPhotoCard url={goalUrl} onOpen={onGoalPhotos} />
        </div>
        <label className="mt-3 block text-xs text-[#91A6B0]">
          撮影日
          <input
            type="date"
            value={uploadDate}
            onChange={(event) => setUploadDate(event.target.value)}
            className="mt-1 w-full rounded-xl border border-[#30454E] bg-[#0E1922] px-3 py-2 text-sm text-white"
          />
        </label>
        <p className="mt-4 text-xs font-semibold text-[#91A6B0]">これまでの変化</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <PhotoCard label="BEFORE" set={oldest} onPick={(file) => void upload("front", file)} />
          <PhotoCard label="NOW" set={latest} onPick={(file) => void upload("front", file)} />
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-[#223742] text-sm font-semibold">
            正面を登録
            <input type="file" accept="image/*" className="hidden" onChange={(event) => void upload("front", event.target.files?.[0])} />
          </label>
          <label className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-[#223742] text-sm font-semibold">
            背面を登録
            <input type="file" accept="image/*" className="hidden" onChange={(event) => void upload("back", event.target.files?.[0])} />
          </label>
        </div>
        {uploadMsg ? <p className="mt-2 text-xs text-[#91A6B0]">{uploadMsg}</p> : null}
      </div>

      <div className="rounded-2xl bg-[#192A35] p-4">
        <div className="text-sm font-semibold">ビフォーアフター</div>
        {sets && sets.length >= 2 ? (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <select value={before?.id ?? ""} onChange={(event) => setBeforeId(event.target.value)} className="rounded-xl bg-[#223742] px-2 py-2 text-xs">
              {sets.map((set) => (
                <option key={`b-${set.id}`} value={set.id}>
                  {set.photo_date}
                </option>
              ))}
            </select>
            <select value={after?.id ?? ""} onChange={(event) => setAfterId(event.target.value)} className="rounded-xl bg-[#223742] px-2 py-2 text-xs">
              {sets.map((set) => (
                <option key={`a-${set.id}`} value={set.id}>
                  {set.photo_date}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <p className="mt-2 text-xs text-[#91A6B0]">写真を2枚登録すると作成できます。</p>
        )}
        <button
          type="button"
          disabled={!before || !after || before.id === after.id}
          onClick={() =>
            onShare({
              kind: "compare",
              beforeUrl: photoUrl(before),
              afterUrl: photoUrl(after),
              beforeDate: before?.photo_date ?? null,
              afterDate: after?.photo_date ?? null,
            })
          }
          className="mt-3 min-h-11 w-full rounded-xl border border-[#30454E] text-sm font-semibold disabled:opacity-40"
        >
          ビフォーアフターを作成
        </button>
        <p className="mt-2 text-[11px] text-[#91A6B0]">共有は、作成した画像を自分で選んだときだけ行います。</p>
      </div>

      <div className="rounded-2xl bg-[#192A35] p-4">
        <h2 className="text-sm font-semibold">これまでの写真</h2>
        {!sets || sets.length === 0 ? <p className="mt-2 text-sm text-[#91A6B0]">まだ写真がありません。</p> : null}
        <div className="mt-3 space-y-2">
          {(sets ?? []).map((set) => (
            <div key={set.id} className="flex items-center gap-3 rounded-xl bg-[#223742] p-2">
              <div className="h-14 w-14 overflow-hidden rounded-lg bg-[#0E1922]">
                {photoUrl(set) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoUrl(set) ?? ""} alt="" className="h-full w-full object-cover" />
                ) : null}
              </div>
              <div className="text-sm font-semibold">{set.photo_date}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function GoalPhotoCard({ url, onOpen }: { url: string | null; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="overflow-hidden rounded-xl bg-[#223742] text-left">
      <div className="px-2 py-1.5 text-[11px] font-semibold tracking-wide text-[#E7C76B]">GOAL</div>
      <div className="aspect-[3/4] bg-[#0E1922]">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="目標写真" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center px-2 text-center text-xs text-[#91A6B0]">目標写真はまだありません</div>
        )}
      </div>
      <div className="px-2 py-1.5 text-[11px] text-[#91A6B0]">{url ? "目標の身体" : "未登録"}</div>
    </button>
  );
}

function PhotoCard({
  label,
  set,
  onPick,
}: {
  label: string;
  set: MemberBodyPhotoSetView | null;
  onPick: (file: File | undefined) => void;
}) {
  const url = photoUrl(set);
  return (
    <div className="overflow-hidden rounded-xl bg-[#223742]">
      <div className="px-2 py-1.5 text-[11px] font-semibold tracking-wide text-[#48E5B5]">{label}</div>
      <div className="aspect-[3/4] bg-[#0E1922]">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={label} className="h-full w-full object-cover" />
        ) : (
          <label className="flex h-full cursor-pointer items-center justify-center px-2 text-center text-xs font-semibold text-[#48E5B5]">
            写真を登録
            <input type="file" accept="image/*" className="hidden" onChange={(event) => onPick(event.target.files?.[0])} />
          </label>
        )}
      </div>
      <div className="px-2 py-1.5 text-[11px] text-[#91A6B0]">{set?.photo_date ?? "未登録"}</div>
    </div>
  );
}

function MetricsSection({
  enabled,
  weightGoal,
  fatGoal,
  hearingWeight,
  hearingFat,
  nutritionTarget,
  nutritionLoading,
  onOpenSettings,
}: {
  enabled: boolean;
  weightGoal: number | null;
  fatGoal: number | null;
  hearingWeight: number | null;
  hearingFat: number | null;
  nutritionTarget: MemberNutritionTargetView | null;
  nutritionLoading: boolean;
  onOpenSettings: () => void;
}) {
  const [data, setData] = useState<WeightResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [weightInput, setWeightInput] = useState("");
  const [fatInput, setFatInput] = useState("");
  const [logDate, setLogDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [range, setRange] = useState<14 | 30 | 90 | "all">(30);
  const [metric, setMetric] = useState<"weight" | "fat">("weight");
  const [historyOpen, setHistoryOpen] = useState(false);

  async function load() {
    const res = await fetch("/api/member/weight-logs?range=all", { cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as WeightResponse;
    if (!res.ok) throw new Error(json.error ?? "体重記録を読み込めませんでした");
    setData(json);
    setLogDate((prev) => prev || json.today);
  }

  useEffect(() => {
    if (!enabled) return;
    load().catch((e: unknown) => setError(e instanceof Error ? e.message : "体重記録を読み込めませんでした"));
  }, [enabled]);

  const chartLogs = useMemo(() => {
    const logs = [...(data?.logs ?? [])].sort((a, b) => a.log_date.localeCompare(b.log_date));
    if (range === "all" || !data) return logs;
    const from = DateTime.fromISO(data.today, { zone: TZ }).minus({ days: range }).toISODate() ?? "";
    return logs.filter((row) => row.log_date >= from);
  }, [data, range]);

  async function save() {
    if (busy || !weightInput.trim()) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/member/weight-logs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          log_date: logDate,
          weight_kg: weightInput,
          body_fat_pct: fatInput.trim() ? fatInput : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((json as { error?: string }).error ?? "保存できませんでした");
      await load();
      setMessage("保存しました");
    } catch (e: unknown) {
      setMessage(e instanceof Error ? e.message : "保存できませんでした");
    } finally {
      setBusy(false);
    }
  }

  if (!enabled) {
    return <section className="rounded-2xl bg-[#192A35] p-4 text-sm text-[#91A6B0]">体重記録はいま開けません。</section>;
  }

  const latestKg = data?.stats.latest_kg ?? null;
  const latestFat = data?.stats.latest_fat_pct ?? null;

  return (
    <section className="space-y-3">
      <div className="rounded-2xl bg-[#192A35] p-4">
        <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">BODY METRICS</div>
        <h2 className="mt-1 text-lg font-bold">身体データ</h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-[#223742] p-3">
            <div className="text-[11px] text-[#91A6B0]">最新体重</div>
            <div className="mt-1 text-2xl font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
              {latestKg == null ? "未計測" : latestKg.toFixed(1)}
              {latestKg == null ? null : <span className="ml-1 text-xs text-[#91A6B0]">kg</span>}
            </div>
            {weightGoal != null ? <div className="mt-1 text-xs text-[#48E5B5]">目標 {weightGoal}kg</div> : null}
            {hearingWeight != null ? <div className="text-[11px] text-[#91A6B0]">目標設定時 {hearingWeight}kg</div> : null}
          </div>
          <div className="rounded-xl bg-[#223742] p-3">
            <div className="text-[11px] text-[#91A6B0]">最新体脂肪率</div>
            <div className="mt-1 text-2xl font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
              {latestFat == null ? "未計測" : latestFat.toFixed(1)}
              {latestFat == null ? null : <span className="ml-1 text-xs text-[#91A6B0]">%</span>}
            </div>
            {fatGoal != null ? <div className="mt-1 text-xs text-[#64B8DB]">目標 {fatGoal}%</div> : null}
            {hearingFat != null ? <div className="text-[11px] text-[#91A6B0]">目標設定時 {hearingFat}%</div> : null}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl bg-[#223742] px-2 py-2">
            <div className="text-[#91A6B0]">最新値</div>
            <div className="mt-1 font-semibold">{latestKg == null ? "—" : `${latestKg.toFixed(1)}kg`}</div>
          </div>
          <div className="rounded-xl bg-[#223742] px-2 py-2">
            <div className="text-[#91A6B0]">7日平均</div>
            <div className="mt-1 font-semibold">{data?.stats.week_avg_kg == null ? "—" : `${data.stats.week_avg_kg.toFixed(1)}kg`}</div>
          </div>
          <div className="rounded-xl bg-[#223742] px-2 py-2">
            <div className="text-[#91A6B0]">7日前比</div>
            <div className="mt-1 font-semibold text-[#64B8DB]">
              {data?.stats.change_7d_kg == null ? "—" : `${data.stats.change_7d_kg > 0 ? "+" : ""}${data.stats.change_7d_kg.toFixed(1)}kg`}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-[#192A35] p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">今日の身体データ</h3>
          <div className="text-xs text-[#91A6B0]">{data?.today ?? ""}</div>
        </div>
        <label className="mt-3 block text-xs text-[#91A6B0]">
          記録日
          <input
            type="date"
            value={logDate}
            max={data?.today}
            onChange={(event) => setLogDate(event.target.value)}
            className="mt-1 w-full rounded-xl border border-[#30454E] bg-[#0E1922] px-3 py-2 text-sm text-white"
          />
        </label>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="text-xs text-[#91A6B0]">
            体重（kg）
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              value={weightInput}
              onChange={(event) => setWeightInput(event.target.value)}
              placeholder="00.0"
              className="mt-1 w-full rounded-xl border border-[#30454E] bg-[#0E1922] px-3 py-2 text-base font-semibold text-white"
            />
          </label>
          <label className="text-xs text-[#91A6B0]">
            体脂肪率（任意）
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              value={fatInput}
              onChange={(event) => setFatInput(event.target.value)}
              placeholder="00.0"
              className="mt-1 w-full rounded-xl border border-[#30454E] bg-[#0E1922] px-3 py-2 text-base font-semibold text-white"
            />
          </label>
        </div>
        <button
          type="button"
          disabled={busy || !weightInput.trim()}
          onClick={() => void save()}
          className="mt-3 min-h-11 w-full rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922] disabled:opacity-40"
        >
          {busy ? "保存しています" : "記録を保存"}
        </button>
        <p className="mt-2 text-[11px] text-[#91A6B0]">起床後・朝食前の計測がおすすめです。</p>
        {message ? <p className="mt-1 text-xs text-[#91A6B0]">{message}</p> : null}
        {error ? <p className="mt-1 text-xs text-[#E7C76B]">{error}</p> : null}
        <button type="button" onClick={onOpenSettings} className="mt-2 text-xs font-semibold text-[#48E5B5]">
          体重のLINEリマインド設定
        </button>
      </div>

      <div className="rounded-2xl bg-[#192A35] p-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">身体の推移</h3>
          <div className="flex gap-1">
            <button type="button" onClick={() => setMetric("weight")} className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${metric === "weight" ? "bg-[#48E5B5] text-[#0E1922]" : "text-[#91A6B0]"}`}>
              体重
            </button>
            <button type="button" onClick={() => setMetric("fat")} className={`rounded-lg px-2 py-1 text-[11px] font-semibold ${metric === "fat" ? "bg-[#64B8DB] text-[#0E1922]" : "text-[#91A6B0]"}`}>
              体脂肪
            </button>
          </div>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1">
          {(
            [
              [14, "14日"],
              [30, "30日"],
              [90, "90日"],
              ["all", "全期間"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={String(id)}
              type="button"
              onClick={() => setRange(id)}
              className={`min-h-9 rounded-lg text-[11px] font-semibold ${range === id ? "bg-[#48E5B5] text-[#0E1922]" : "bg-[#223742] text-[#91A6B0]"}`}
            >
              {label}
            </button>
          ))}
        </div>
        <MetricChart logs={chartLogs} metric={metric} />
      </div>

      <div className="rounded-2xl bg-[#192A35] p-4">
        <button type="button" onClick={() => setHistoryOpen((open) => !open)} className="flex w-full items-center justify-between text-sm font-semibold">
          過去の記録
          <span className="text-xs text-[#91A6B0]">{historyOpen ? "閉じる" : "開く"}</span>
        </button>
        {historyOpen ? (
          <div className="mt-3 space-y-2">
            {(data?.logs ?? []).length === 0 ? <p className="text-sm text-[#91A6B0]">まだ記録がありません。</p> : null}
            {(data?.logs ?? []).map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => {
                  setLogDate(row.log_date);
                  setWeightInput(row.weight_kg.toFixed(1));
                  setFatInput(row.body_fat_pct != null ? row.body_fat_pct.toFixed(1) : "");
                }}
                className="flex w-full items-center justify-between rounded-xl bg-[#223742] px-3 py-2 text-sm"
              >
                <span>{row.log_date}</span>
                <span className="font-semibold">
                  {row.weight_kg.toFixed(1)}kg
                  {row.body_fat_pct != null ? ` · ${row.body_fat_pct.toFixed(1)}%` : ""}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <NutritionCard target={nutritionTarget} loading={nutritionLoading} />
    </section>
  );
}

function MetricChart({ logs, metric }: { logs: MemberWeightLogView[]; metric: "weight" | "fat" }) {
  const points = logs
    .map((row) => ({ date: row.log_date, value: metric === "weight" ? row.weight_kg : row.body_fat_pct }))
    .filter((row): row is { date: string; value: number } => row.value != null);
  if (points.length === 0) {
    return <p className="mt-4 text-sm text-[#91A6B0]">まだ計測データがありません。</p>;
  }
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.4, max - min);
  const coords = points.map((point, index) => {
    const x = 12 + (points.length === 1 ? 130 : (index / (points.length - 1)) * 260);
    const y = 16 + (1 - (point.value - min) / span) * 70;
    return `${x},${y}`;
  });
  const unit = metric === "weight" ? "kg" : "%";
  return (
    <div className="mt-3">
      <svg viewBox="0 0 284 110" className="h-28 w-full" role="img" aria-label={metric === "weight" ? "体重の推移" : "体脂肪率の推移"}>
        <polyline fill="none" stroke={metric === "weight" ? "#48E5B5" : "#64B8DB"} strokeWidth="2.5" points={coords.join(" ")} />
      </svg>
      <div className="flex justify-between text-[11px] text-[#91A6B0]">
        <span>
          {points[0]?.date} · {points[0]?.value.toFixed(1)}
          {unit}
        </span>
        <span>
          {points[points.length - 1]?.date} · {points[points.length - 1]?.value.toFixed(1)}
          {unit}
        </span>
      </div>
    </div>
  );
}

function NutritionCard({ target, loading }: { target: MemberNutritionTargetView | null; loading: boolean }) {
  if (loading) return <section className="rounded-2xl bg-[#192A35] p-4 text-sm text-[#91A6B0]">栄養目標を読み込んでいます</section>;
  if (!target) return <section className="rounded-2xl bg-[#192A35] p-4 text-sm text-[#91A6B0]">栄養目標はまだありません。</section>;
  const pct = pfcPercents(target);
  const balanceMin = target.intake_kcal_min != null ? target.intake_kcal_min - target.daily_expenditure_kcal : target.intake_kcal - target.daily_expenditure_kcal;
  const balanceMax = target.intake_kcal_max != null ? target.intake_kcal_max - target.daily_expenditure_kcal : target.intake_kcal - target.daily_expenditure_kcal;
  const radius = 42;
  const circ = 2 * Math.PI * radius;
  const pLen = pct.total > 0 ? ((pct.shares[0] ?? 0) / pct.total) * circ : 0;
  const fLen = pct.total > 0 ? ((pct.shares[1] ?? 0) / pct.total) * circ : 0;
  const cLen = pct.total > 0 ? ((pct.shares[2] ?? 0) / pct.total) * circ : 0;
  return (
    <section className="rounded-2xl bg-[#192A35] p-4">
      <div className="text-sm font-semibold">栄養目標</div>
      <div className="mt-3 text-[11px] text-[#91A6B0]">1日の目標摂取カロリー</div>
      <div className="mt-1 text-3xl font-bold text-[#48E5B5]" style={{ fontFamily: "Inter, sans-serif" }}>
        {commaLabel(formatIntakeLabel(target))}
        <span className="ml-1 text-sm">kcal</span>
      </div>
      <div className="mt-3 flex justify-between text-sm">
        <span className="text-[#91A6B0]">推定消費カロリー</span>
        <span className="font-semibold">{target.daily_expenditure_kcal} kcal</span>
      </div>
      <div className="mt-1 flex justify-between text-sm">
        <span className="text-[#91A6B0]">目標カロリー収支</span>
        <span className="font-semibold text-[#64B8DB]">
          {balanceMin === balanceMax ? `${balanceMin}` : `${balanceMin}〜${balanceMax}`} kcal
        </span>
      </div>
      <div className="mt-4 flex items-center gap-4">
        <svg viewBox="0 0 120 120" className="h-28 w-28 shrink-0" aria-label="PFCバランス">
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#223742" strokeWidth="12" />
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#48E5B5" strokeWidth="12" strokeDasharray={`${pLen} ${circ - pLen}`} transform="rotate(-90 60 60)" />
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#E7C76B" strokeWidth="12" strokeDasharray={`${fLen} ${circ - fLen}`} strokeDashoffset={-pLen} transform="rotate(-90 60 60)" />
          <circle cx="60" cy="60" r={radius} fill="none" stroke="#64B8DB" strokeWidth="12" strokeDasharray={`${cLen} ${circ - cLen}`} strokeDashoffset={-(pLen + fLen)} transform="rotate(-90 60 60)" />
          <text x="60" y="64" textAnchor="middle" fill="#FFFFFF" fontSize="12">
            PFC
          </text>
        </svg>
        <div className="space-y-1 text-sm">
          <div>P {target.protein_g}g · {pct.p}%</div>
          <div>F {target.fat_g}g · {pct.f}%</div>
          <div>C {target.carb_g}g · {pct.c}%</div>
        </div>
      </div>
      {target.note ? <p className="mt-3 text-xs leading-relaxed text-[#91A6B0]">栄養管理の方針：{target.note}</p> : null}
      <a href="/meal-log" className="mt-3 flex min-h-11 items-center justify-center rounded-xl bg-[#223742] text-sm font-semibold text-[#48E5B5]">
        食事パーソナルを確認
      </a>
    </section>
  );
}
