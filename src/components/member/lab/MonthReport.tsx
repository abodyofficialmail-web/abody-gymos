"use client";

import { formatKg } from "@/lib/memberLabActivity";
import type { ShareDraft } from "@/components/member/lab/ShareStudio";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

type Highlight = {
  name: string;
  firstKg: number;
  monthMaxKg: number;
  priorBestKg: number | null;
  prevMonthMaxKg?: number | null;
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
  exerciseCount?: number;
  inProgress?: boolean;
  highlights: Highlight[];
  parts: Array<{ part: string; count: number }>;
  weight: Measurement;
  bodyFat: Measurement;
  trainerComments: Array<{ date: string; trainerName: string; text: string }>;
  summary: string | null;
  nextFocus: string | null;
};

type ProgressReport = { yearMonth: string; yearMonthLabel: string; visitCount: number; pdfUrl: string | null };

const PART_LABEL: Record<string, string> = { 腹筋: "腹部・体幹" };

function measureText(measure: Measurement, unit: string) {
  if (!measure) return "未計測";
  if (measure.samples < 2) return `計測 ${measure.end}${unit}`;
  const delta = Math.round((measure.end - measure.start) * 10) / 10;
  const sign = delta > 0 ? "+" : "";
  return `${measure.start}${unit} → ${measure.end}${unit}（${sign}${delta}${unit}）`;
}

function growthPct(from: number, to: number) {
  if (from <= 0) return null;
  return Math.round(((to - from) / from) * 1000) / 10;
}

const reportCache = new Map<string, Report>();

export function MonthReport({
  visitGoal,
  onShare,
  progressReports,
  detailed = false,
}: {
  visitGoal: number | null;
  onShare: (draft: ShareDraft) => void;
  progressReports?: ProgressReport[] | null;
  detailed?: boolean;
}) {
  const [yearMonth, setYearMonth] = useState<string | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openComment, setOpenComment] = useState<string | null>(null);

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
  const topLine = top ? `${top.name} ${formatKg(top.firstKg)} → ${formatKg(top.monthMaxKg)}` : null;
  const monthIndex = report ? report.months.findIndex((month) => month.yearMonth === report.yearMonth) : -1;
  const newerMonth = monthIndex > 0 ? report?.months[monthIndex - 1] : null;
  const olderMonth = monthIndex >= 0 ? report?.months[monthIndex + 1] : null;
  const monthPdf = progressReports?.find((item) => item.yearMonth === report?.yearMonth)?.pdfUrl ?? null;

  const share = () => {
    if (!report) return;
    onShare({
      kind: "month",
      monthLabel: report.monthLabel,
      visitCount: report.visitCount,
      visitGoal: report.visitGoal,
      totalMinutes: report.totalMinutes,
      personalBestCount: report.personalBestCount,
      topLine,
      weightText,
    });
  };

  if (!detailed) {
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
            {report.summary ? <p className="leading-relaxed">{report.summary}</p> : null}
            <button type="button" onClick={share} className="min-h-11 w-full rounded-xl border border-[#30454E] text-sm font-semibold">
              この月をシェア画像にする
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section className="space-y-3">
      <div className="rounded-2xl bg-[#192A35] p-4">
        <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">BODY PERFORMANCE REPORT</div>
        <div className="mt-2 flex items-center justify-between">
          <button
            type="button"
            disabled={!olderMonth}
            onClick={() => olderMonth && setYearMonth(olderMonth.yearMonth)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#223742] disabled:opacity-30"
            aria-label="前の月"
          >
            <ChevronLeft size={18} />
          </button>
          <div className="text-center">
            <div className="text-2xl font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
              {report ? report.yearMonth.replace("-", ".") : "—"}
            </div>
            <div className="text-xs text-[#91A6B0]">
              {report ? `${report.monthLabel}のトレーニング成果` : "月間レポート"}
              {report?.inProgress ? "・途中経過" : ""}
            </div>
          </div>
          <button
            type="button"
            disabled={!newerMonth}
            onClick={() => newerMonth && setYearMonth(newerMonth.yearMonth)}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[#223742] disabled:opacity-30"
            aria-label="次の月"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        {loading ? <p className="mt-3 text-sm text-[#91A6B0]">記録から総評をまとめています</p> : null}
        {error ? <p className="mt-3 text-sm text-[#E7C76B]">{error}</p> : null}
        {report && !loading ? (
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Fact label="来店回数" value={`${report.visitCount}回`} accent="#48E5B5" />
            <Fact label="運動時間" value={report.totalMinutes != null ? `${report.totalMinutes}分` : "未記録"} accent="#64B8DB" />
            <Fact label="自己ベスト" value={`${report.personalBestCount}種目`} accent="#E7C76B" />
            <Fact label="実施種目" value={`${report.exerciseCount ?? 0}種目`} accent="#48E5B5" />
          </div>
        ) : null}
        {report && !loading ? (
          <div className="mt-3 rounded-xl bg-[#223742] px-3 py-2 text-sm">
            <span className="text-[#91A6B0]">月間目標達成率 </span>
            <span className="font-semibold text-[#48E5B5]">{report.goalRate != null ? `${report.goalRate}%` : "目標未設定"}</span>
            {report.visitGoal != null ? <span className="text-[#91A6B0]"> · 目標 {report.visitGoal}回</span> : null}
          </div>
        ) : null}
      </div>

      {report && !loading && report.highlights.length > 0 ? (
        <div className="rounded-2xl bg-[#192A35] p-4">
          <div className="text-[11px] font-semibold tracking-[0.14em] text-[#E7C76B]">PERSONAL BEST</div>
          <h2 className="mt-1 text-sm font-semibold">{report.monthLabel}の自己ベスト</h2>
          <div className="mt-3 space-y-2">
            {report.highlights.map((row) => {
              const fromFirst = growthPct(row.firstKg, row.monthMaxKg);
              const fromPrev = row.prevMonthMaxKg != null ? growthPct(row.prevMonthMaxKg, row.monthMaxKg) : null;
              return (
                <div key={row.name} className="rounded-xl bg-[#223742] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold">{row.name}</div>
                    {row.updated ? <span className="text-xs font-semibold text-[#E7C76B]">更新</span> : null}
                  </div>
                  <div className="mt-2 text-lg font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
                    {formatKg(row.firstKg)} → {formatKg(row.monthMaxKg)}
                  </div>
                  <div className="mt-1 text-xs text-[#91A6B0]">
                    初回からの成長 {fromFirst == null ? "—" : `${fromFirst > 0 ? "+" : ""}${fromFirst}%`}
                  </div>
                  <div className="text-xs text-[#64B8DB]">
                    前月からの成長{" "}
                    {row.prevMonthMaxKg == null
                      ? "前月の記録なし"
                      : `${formatKg(row.prevMonthMaxKg)} → ${formatKg(row.monthMaxKg)}${fromPrev == null ? "" : `（${fromPrev > 0 ? "+" : ""}${fromPrev}%）`}`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {report && !loading ? (
        <div className="rounded-2xl bg-[#192A35] p-4">
          <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">AI INSIGHT</div>
          <h2 className="mt-1 text-sm font-semibold">AI総評</h2>
          {report.summary ? (
            <p className="mt-2 text-sm leading-relaxed">{report.summary}</p>
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-[#91A6B0]">
              {report.available ? "総評の文章は作れませんでした。上の数字は記録のままです。" : "この月は、総評を書けるだけの記録がまだありません。"}
            </p>
          )}
          {report.nextFocus ? (
            <p className="mt-3 text-sm text-[#48E5B5]">
              {report.nextMonthLabel}に向けて：{report.nextFocus}
            </p>
          ) : null}
          <div className="mt-3 space-y-1 text-xs text-[#91A6B0]">
            <div>体重 {measureText(report.weight, "kg")}</div>
            <div>体脂肪率 {measureText(report.bodyFat, "%")}</div>
            {report.parts.some((part) => part.count > 0) ? (
              <div>
                部位：
                {report.parts
                  .filter((part) => part.count > 0)
                  .map((part) => `${PART_LABEL[part.part] ?? part.part}${part.count}回`)
                  .join("、")}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {report && !loading ? (
        <div className="rounded-2xl bg-[#192A35] p-4">
          <div className="text-[11px] font-semibold tracking-[0.14em] text-[#64B8DB]">TRAINER&apos;S VOICE</div>
          <h2 className="mt-1 text-sm font-semibold">トレーナーからのメッセージ</h2>
          {report.trainerComments.length === 0 ? (
            <p className="mt-2 text-xs text-[#91A6B0]">この月のトレーナーコメントはまだありません。</p>
          ) : (
            <div className="mt-3 space-y-2">
              {report.trainerComments.map((comment) => {
                const key = `${comment.date}-${comment.text}`;
                const long = comment.text.length > 80;
                const open = openComment === key;
                return (
                  <div key={key} className="rounded-xl bg-[#223742] p-3">
                    <div className="text-[11px] text-[#91A6B0]">
                      {comment.date}
                      {comment.trainerName ? ` · ${comment.trainerName}` : ""}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-[#64B8DB]">
                      {long && !open ? `${comment.text.slice(0, 80)}…` : comment.text}
                    </p>
                    {long ? (
                      <button type="button" onClick={() => setOpenComment(open ? null : key)} className="mt-1 text-xs font-semibold text-[#48E5B5]">
                        {open ? "閉じる" : "続きを見る"}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {report && !loading ? (
        <div className="space-y-2">
          <button type="button" onClick={share} className="min-h-11 w-full rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922]">
            {report.monthLabel}の成果をシェアする
          </button>
          {monthPdf ? (
            <a href={monthPdf} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center justify-center rounded-xl border border-[#30454E] text-sm font-semibold">
              PDFで保存する
            </a>
          ) : (
            <p className="text-center text-xs text-[#91A6B0]">この月のPDFレポートはまだありません。</p>
          )}
        </div>
      ) : null}

      <div className="rounded-2xl bg-[#192A35] p-4">
        <h2 className="text-sm font-semibold">過去のレポート</h2>
        {progressReports == null ? <p className="mt-2 text-sm text-[#91A6B0]">読み込んでいます</p> : null}
        {progressReports && progressReports.length === 0 ? <p className="mt-2 text-sm text-[#91A6B0]">過去のPDFレポートはまだありません。</p> : null}
        <div className="mt-3 space-y-2">
          {(progressReports ?? []).map((item) => (
            <div key={item.yearMonth} className="flex items-center justify-between gap-3 rounded-xl bg-[#223742] px-3 py-3">
              <div>
                <div className="text-sm font-semibold">{item.yearMonthLabel}</div>
                <div className="text-[11px] text-[#91A6B0]">来店 {item.visitCount}回</div>
              </div>
              {item.pdfUrl ? (
                <a href={item.pdfUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-[#48E5B5]">
                  PDF
                </a>
              ) : (
                <span className="text-xs text-[#91A6B0]">PDFなし</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Fact({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-xl bg-[#223742] px-3 py-2">
      <div className="text-[10px] text-[#91A6B0]">{label}</div>
      <div className="mt-0.5 font-bold" style={{ fontFamily: "Inter, sans-serif", color: accent }}>
        {value}
      </div>
    </div>
  );
}
