"use client";

import { formatKg } from "@/lib/memberLabActivity";
import type { ShareDraft } from "@/components/member/lab/ShareStudio";
import { useEffect, useState } from "react";

type Highlight = {
  name: string;
  firstKg: number;
  monthMaxKg: number;
  priorBestKg: number | null;
  growthKg: number;
  updated: boolean;
};

type Measurement = { start: number; end: number; samples: number } | null;

type Report = {
  yearMonth: string;
  monthLabel: string;
  nextMonthLabel: string;
  months: Array<{ yearMonth: string; label: string }>;
  available: boolean;
  visitCount: number;
  totalMinutes: number | null;
  visitGoal: number | null;
  goalRate: number | null;
  personalBestCount: number;
  highlights: Highlight[];
  parts: Array<{ part: string; count: number }>;
  weight: Measurement;
  bodyFat: Measurement;
  trainerComments: Array<{ date: string; trainerName: string; text: string }>;
  summary: string | null;
  nextFocus: string | null;
};

const PART_LABEL: Record<string, string> = { 腹筋: "腹部・体幹" };

function measureText(measure: Measurement, unit: string) {
  if (!measure) return "未計測";
  if (measure.samples < 2) return `計測 ${measure.end}${unit}`;
  const delta = Math.round((measure.end - measure.start) * 10) / 10;
  const sign = delta > 0 ? "+" : "";
  return `${measure.start}${unit} → ${measure.end}${unit}（${sign}${delta}${unit}）`;
}

const reportCache = new Map<string, Report>();

export function MonthReport({ visitGoal, onShare }: { visitGoal: number | null; onShare: (draft: ShareDraft) => void }) {
  const [yearMonth, setYearMonth] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cacheKey = `${yearMonth ?? "current"}:${visitGoal ?? 0}`;
    const cached = reportCache.get(cacheKey);
    if (cached) {
      setReport(cached);
      setLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (yearMonth) params.set("year_month", yearMonth);
    if (visitGoal) params.set("visit_goal", String(visitGoal));
    const query = params.toString();
    fetch(`/api/member/lab-report${query ? `?${query}` : ""}`, { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as Report & { error?: string };
        if (!res.ok) throw new Error(json.error ?? "月間レポートを読み込めませんでした");
        reportCache.set(cacheKey, json);
        reportCache.set(`${json.yearMonth}:${visitGoal ?? 0}`, json);
        if (!cancelled) setReport(json);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "月間レポートを読み込めませんでした");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visitGoal, yearMonth]);

  const weightText = report ? `体重 ${measureText(report.weight, "kg")}` : null;
  const top = report?.highlights[0];
  const topLine = top
    ? `${top.name} ${formatKg(top.firstKg)} → ${formatKg(top.monthMaxKg)}`
    : null;

  return (
    <section className="rounded-2xl bg-[#192A35] p-4">
      <h2 className="text-sm font-semibold">AI月間レポート</h2>
      {report && report.months.length > 1 ? (
        <label className="mt-3 block text-[11px] text-[#91A6B0]">
          対象月
          <select
            value={report.yearMonth}
            onChange={(event) => setYearMonth(event.target.value)}
            className="mt-1 w-full rounded-xl border border-[#30454E] bg-[#0E1922] px-3 py-2 text-sm text-white"
          >
            {report.months.map((month) => (
              <option key={month.yearMonth} value={month.yearMonth}>
                {month.label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {loading ? <p className="mt-3 text-sm text-[#91A6B0]">記録から総評をまとめています</p> : null}
      {error ? <p className="mt-3 text-sm text-[#E7C76B]">{error}</p> : null}
      {report && !loading ? (
        <div className="mt-3 space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <Fact label="来店" value={`${report.visitCount}回`} />
            <Fact label="トレーニング時間" value={report.totalMinutes != null ? `${report.totalMinutes}分` : "—"} />
            <Fact label="目標達成率" value={report.goalRate != null ? `${report.goalRate}%` : "目標未設定"} />
            <Fact label="自己ベスト更新" value={`${report.personalBestCount}種目`} />
          </div>
          {report.highlights.length > 0 ? (
            <div className="space-y-1">
              <div className="text-[11px] text-[#91A6B0]">種目の成長</div>
              {report.highlights.map((row) => (
                <div key={row.name} className="text-sm">
                  {row.name} {formatKg(row.firstKg)} → {formatKg(row.monthMaxKg)}
                  {row.updated ? "（自己ベスト）" : ""}
                </div>
              ))}
            </div>
          ) : null}
          {report.parts.some((part) => part.count > 0) ? (
            <p className="text-xs leading-relaxed text-[#91A6B0]">
              部位：
              {report.parts
                .filter((part) => part.count > 0)
                .map((part) => `${PART_LABEL[part.part] ?? part.part}${part.count}回`)
                .join("、")}
            </p>
          ) : null}
          <div className="space-y-1 text-xs text-[#91A6B0]">
            <div>体重 {measureText(report.weight, "kg")}</div>
            <div>体脂肪率 {measureText(report.bodyFat, "%")}</div>
          </div>
          {report.summary ? (
            <p className="leading-relaxed">{report.summary}</p>
          ) : (
            <p className="text-xs leading-relaxed text-[#91A6B0]">
              {report.available
                ? "総評の文章は作れませんでした。上の数字は記録のままです。"
                : "この月は、総評を書けるだけの記録がまだありません。"}
            </p>
          )}
          {report.nextFocus ? <p className="text-sm text-[#48E5B5]">{report.nextMonthLabel}に向けて：{report.nextFocus}</p> : null}
          {report.trainerComments.length > 0 ? (
            <div className="space-y-2">
              <div className="text-[11px] text-[#91A6B0]">担当トレーナーのコメント</div>
              {report.trainerComments.map((comment) => (
                <p key={`${comment.date}-${comment.text}`} className="text-xs leading-relaxed text-[#64B8DB]">
                  {comment.trainerName ? `${comment.trainerName}：` : ""}
                  {comment.text}
                </p>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#91A6B0]">この月のトレーナーコメントはまだありません。</p>
          )}
          <button
            type="button"
            onClick={() =>
              onShare({
                kind: "month",
                monthLabel: report.monthLabel,
                visitCount: report.visitCount,
                visitGoal: report.visitGoal,
                totalMinutes: report.totalMinutes,
                personalBestCount: report.personalBestCount,
                topLine,
                weightText,
              })
            }
            className="min-h-11 w-full rounded-xl border border-[#30454E] text-sm font-semibold"
          >
            この月をシェア画像にする
          </button>
        </div>
      ) : null}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#223742] px-3 py-2">
      <div className="text-[10px] text-[#91A6B0]">{label}</div>
      <div className="mt-0.5 font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
        {value}
      </div>
    </div>
  );
}
