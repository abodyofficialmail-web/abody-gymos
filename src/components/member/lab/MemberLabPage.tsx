"use client";

import { MemberSettingsPanel } from "@/components/member/MemberSettingsPanel";
import { WeightLogPanel } from "@/components/member/WeightLogPanel";
import { MemberNutritionTargetReadOnly } from "@/components/karte/MemberNutritionTargetSection";
import type { WeightProgressPanelData } from "@/components/weight-progress/WeightProgressPanel";
import type { MemberBodyPhotoSetView } from "@/lib/memberBodyPhotos";
import {
  formatKg,
  type LabExerciseRecord,
  type LabPartSummary,
} from "@/lib/memberLabActivity";
import { normalizeMemberCode } from "@/lib/memberLabPreview";
import { parseMenu } from "@/lib/monthlyProgressReport/parseMenu";
import type { MemberNutritionTargetView } from "@/lib/memberNutritionTargets";
import { isYearReviewKarteContent } from "@/lib/yearReview2027";
import { BodyMap } from "@/components/member/lab/BodyMap";
import { MonthReport } from "@/components/member/lab/MonthReport";
import { ShareStudio, type ShareDraft } from "@/components/member/lab/ShareStudio";
import { Activity, Bell, Calendar, Check, ChevronLeft, ChevronRight, ClipboardList, Clock, Dumbbell, Home, Image as ImageIcon, Pencil, Share2, Trophy, User } from "lucide-react";
import { DateTime } from "luxon";
import { useEffect, useMemo, useState } from "react";

const TZ = "Asia/Tokyo";
const DOW = ["日", "月", "火", "水", "木", "金", "土"];

type TabId = "home" | "karte" | "body" | "me";
type PartPeriod = "thisWeek" | "thisMonth" | "lastMonth";

type Reservation = {
  id: string;
  start_at: string;
  end_at: string;
  store_name: string;
  trainer_name: string;
  on_shift_trainer_names?: string;
};

type Note = {
  id: string;
  date: string;
  trainer_name: string;
  store_name: string;
  content: string;
};

type LabActivity = {
  monthLabel: string;
  storeName: string | null;
  planLabel: string;
  visitCount: number;
  visitGoal?: number | null;
  visitGoalAvailable?: boolean;
  weekDays?: Array<{ label: string; visited: boolean }>;
  totalMinutes: number | null;
  exerciseCount: number;
  personalBestCount: number;
  records: LabExerciseRecord[];
  parts: LabPartSummary;
  insight: string | null;
  goals: {
    qualitative: string[];
    focusAreas: string[];
    weight: { current: number | null; target: number } | null;
    bodyFat: { current: number | null; target: number } | null;
    waist: { current: number | null; target: number } | null;
  };
};

type ReportItem = {
  yearMonth: string;
  yearMonthLabel: string;
  visitCount: number;
  pdfUrl: string | null;
};

const PART_LABEL: Record<string, string> = {
  腹筋: "腹部・体幹",
};

function partLabel(part: string) {
  return PART_LABEL[part] ?? part;
}

function goalStorageKey(memberCode: string) {
  return `abody-lab-visit-goal:${normalizeMemberCode(memberCode)}`;
}

function readStoredGoal(memberCode: string) {
  const raw = window.localStorage.getItem(goalStorageKey(memberCode));
  const n = Number(raw);
  return raw && Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
}

async function saveVisitGoal(visitGoal: number | null) {
  const res = await fetch("/api/member/lab-activity", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ visit_goal: visitGoal }),
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? "保存に失敗しました");
}

function dowLabel(dt: DateTime) {
  return DOW[dt.weekday % 7] ?? "";
}

function shortDate(ymd: string) {
  const dt = DateTime.fromISO(ymd, { zone: TZ });
  return dt.isValid ? dt.toFormat("M/d") : ymd;
}

function sessionMinutes(startAt: string, endAt: string) {
  const start = DateTime.fromISO(startAt).setZone(TZ);
  const end = DateTime.fromISO(endAt).setZone(TZ);
  if (!start.isValid || !end.isValid) return null;
  const minutes = Math.round(end.diff(start, "minutes").minutes);
  return minutes > 0 && minutes <= 240 ? minutes : null;
}

function trainerComment(content: string) {
  const lines = content.split("\n");
  const index = lines.findIndex((line) => line.includes("【トレーナーからのフィードバック】"));
  if (index < 0) return "";
  const out: string[] = [];
  for (const line of lines.slice(index + 1)) {
    if (line.startsWith("【")) break;
    if (line.trim()) out.push(line.trim());
  }
  return out.join(" ");
}

function noteSummary(content: string) {
  const menu = parseMenu(content);
  if (menu.length > 0) {
    return menu
      .slice(0, 4)
      .map((exercise) => {
        const kg = Math.max(0, ...exercise.sets);
        return kg > 0 ? `${exercise.name} ${formatKg(kg)}` : exercise.name;
      })
      .join(" / ");
  }
  const line = content
    .split("\n")
    .map((row) => row.trim())
    .find((row) => row && !row.startsWith("【") && !row.startsWith("部位"));
  return line ? line.slice(0, 80) : "記録があります";
}

function isSessionNote(content: string) {
  if (isYearReviewKarteContent(content)) return false;
  if (content.includes("【目標ヒアリング") || content.includes("【予約消化】")) return false;
  return content.includes("【本日のトレーニング内容】") || parseMenu(content).length > 0;
}

function photoUrl(set: MemberBodyPhotoSetView | null | undefined) {
  if (!set) return null;
  return set.front_url || set.back_url || set.side_left_url || set.side_right_url;
}

function ActivityRing({ visits, goal }: { visits: number; goal: number | null }) {
  const pct = goal && goal > 0 ? Math.min(100, Math.round((visits / goal) * 100)) : 0;
  const radius = 42;
  const circ = 2 * Math.PI * radius;
  const dash = goal ? (pct / 100) * circ : 0;
  return (
    <svg viewBox="0 0 120 120" className="h-28 w-28 shrink-0" aria-hidden>
      <circle cx="60" cy="60" r={radius} stroke="#30454E" strokeWidth="8" fill="none" />
      {goal ? (
        <circle
          cx="60"
          cy="60"
          r={radius}
          stroke="#48E5B5"
          strokeWidth="8"
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circ - dash}`}
          transform="rotate(-90 60 60)"
        />
      ) : null}
      <text x="60" y="58" textAnchor="middle" fill="#FFFFFF" fontSize={goal ? "20" : "26"} fontFamily="Inter, sans-serif" fontWeight="700">
        {goal ? `${visits}/${goal}` : String(visits)}
      </text>
      <text x="60" y="76" textAnchor="middle" fill="#91A6B0" fontSize="9" letterSpacing="1">
        {goal ? "WORKOUTS" : "来店"}
      </text>
    </svg>
  );
}

function MiniGrowth({ first, latest }: { first: number; latest: number }) {
  const min = Math.min(first, latest);
  const max = Math.max(first, latest);
  const span = Math.max(0.1, max - min);
  const y = (kg: number) => 28 - ((kg - min) / span) * 18;
  const y1 = first === latest ? 18 : y(first);
  const y2 = first === latest ? 18 : y(latest);
  return (
    <svg viewBox="0 0 120 36" className="mt-1 h-8 w-full" aria-hidden>
      <path d={`M8,${y1} L112,${y2}`} fill="none" stroke="#48E5B5" strokeWidth="2" strokeLinecap="round" />
      <circle cx="8" cy={y1} r="3" fill="#48E5B5" />
      <circle cx="112" cy={y2} r="3" fill="#48E5B5" />
    </svg>
  );
}

function growthFromFirst(firstKg: number, bestKg: number) {
  if (!(firstKg > 0)) return null;
  return Math.round(((bestKg - firstKg) / firstKg) * 1000) / 10;
}

function GoalMetric({
  label,
  target,
  baseline,
  unit,
}: {
  label: string;
  target: number;
  baseline: number | null;
  unit: string;
}) {
  const delta = baseline != null ? Math.round((target - baseline) * 10) / 10 : null;
  const deltaText =
    delta == null ? null : `${delta > 0 ? "+" : ""}${Number.isInteger(delta) ? delta : delta.toFixed(1)}${unit}を目指す`;
  return (
    <div className="rounded-xl bg-[#223742] px-3 py-2">
      <div className="text-[10px] text-[#91A6B0]">{label}</div>
      <div className="mt-0.5 text-xl font-bold text-[#48E5B5]" style={{ fontFamily: "Inter, sans-serif" }}>
        {Number.isInteger(target) ? target : target.toFixed(1)}
        <span className="ml-0.5 text-xs font-medium">{unit}</span>
      </div>
      {baseline != null ? (
        <div className="text-[10px] text-[#91A6B0]">目標設定時 {Number.isInteger(baseline) ? baseline : baseline.toFixed(1)}{unit}</div>
      ) : (
        <div className="text-[10px] text-[#91A6B0]">目標の数字です</div>
      )}
      {deltaText ? <div className="text-[11px] font-semibold text-white">{deltaText}</div> : null}
    </div>
  );
}

function Sparkline({ points }: { points: Array<{ label: string; value: number }> }) {
  if (points.length < 2) return null;
  const min = Math.min(...points.map((point) => point.value));
  const max = Math.max(...points.map((point) => point.value));
  const span = Math.max(0.1, max - min);
  const width = 280;
  const height = 88;
  const coords = points.map((point, index) => {
    const x = 16 + (index / (points.length - 1)) * (width - 32);
    const y = 18 + (1 - (point.value - min) / span) * (height - 36);
    return { ...point, x, y };
  });
  const d = coords.map((point, index) => `${index === 0 ? "M" : "L"}${point.x},${point.y}`).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 h-24 w-full">
      <path d={d} fill="none" stroke="#48E5B5" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {coords.map((point) => (
        <g key={point.label}>
          <circle cx={point.x} cy={point.y} r="3.5" fill="#48E5B5" />
          <text x={point.x} y={height - 4} textAnchor="middle" fill="#91A6B0" fontSize="10">
            {point.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

export function MemberLabPage({
  memberCode,
  memberName,
  email,
  lineLinked,
  reservationReminderOn,
  weightReminderOn,
  weightLogEnabled,
  ticketKoma,
  ticketExpiryText,
  remainingBookable,
  reservations,
  notes,
  weightProgress,
  weightProgressLoading,
  weightProgressError,
  bodyPhotos,
  goalPhotos,
  nutritionTarget,
  nutritionLoading,
  progressReports,
}: {
  memberCode: string;
  memberName: string;
  email: string | null;
  lineLinked: boolean;
  reservationReminderOn: boolean;
  weightReminderOn: boolean;
  weightLogEnabled: boolean;
  ticketKoma: number;
  ticketExpiryText: string | null;
  remainingBookable: number | null;
  reservations: Reservation[];
  notes: Note[];
  weightProgress: WeightProgressPanelData | null;
  weightProgressLoading: boolean;
  weightProgressError: string | null;
  bodyPhotos: MemberBodyPhotoSetView[] | null;
  goalPhotos: Array<{ index: number; url: string }> | null;
  nutritionTarget: MemberNutritionTargetView | null;
  nutritionLoading: boolean;
  progressReports: ReportItem[] | null;
}) {
  const [tab, setTab] = useState<TabId>("home");
  const [activity, setActivity] = useState<LabActivity | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [activityLoading, setActivityLoading] = useState(true);
  const [visitGoal, setVisitGoal] = useState<number | null>(null);
  const [goalInput, setGoalInput] = useState("");
  const [goalMessage, setGoalMessage] = useState<string | null>(null);
  const [partPeriod, setPartPeriod] = useState<PartPeriod>("thisMonth");
  const [selectedExercise, setSelectedExercise] = useState<string | null>(null);
  const [share, setShare] = useState<ShareDraft | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [goalEditorOpen, setGoalEditorOpen] = useState(false);
  const [goalPhotoOpen, setGoalPhotoOpen] = useState(false);
  const [reservationOn, setReservationOn] = useState(reservationReminderOn);
  const [weightOn, setWeightOn] = useState(weightReminderOn);

  useEffect(() => {
    const next = new URLSearchParams(window.location.search).get("tab");
    if (next === "karte" || next === "body" || next === "me") setTab(next);
  }, []);

  useEffect(() => {
    const id = "abody-lab-fonts";
    if (!document.getElementById(id)) {
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href =
        "https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700&family=Noto+Sans+JP:wght@400;500;700&display=swap";
      document.head.appendChild(link);
    }
    const previous = document.body.style.background;
    document.body.style.background = "#0E1922";
    return () => {
      document.body.style.background = previous;
    };
  }, []);

  useEffect(() => {
    const stored = readStoredGoal(memberCode);
    if (stored) {
      setVisitGoal(stored);
      setGoalInput(String(stored));
    }
  }, [memberCode]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/member/lab-activity", { cache: "no-store" })
      .then(async (res) => {
        const json = (await res.json().catch(() => ({}))) as LabActivity & { error?: string };
        if (!res.ok) throw new Error(json.error ?? "集計に失敗しました");
        if (cancelled) return;
        setActivity(json);
        if (!json.visitGoalAvailable) return;
        if (typeof json.visitGoal === "number") {
          setVisitGoal(json.visitGoal);
          setGoalInput(String(json.visitGoal));
          window.localStorage.setItem(goalStorageKey(memberCode), String(json.visitGoal));
          return;
        }
        const stored = readStoredGoal(memberCode);
        if (!stored) {
          setVisitGoal(null);
          setGoalInput("");
          return;
        }
        const saved = await fetch("/api/member/lab-activity", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ visit_goal: stored }),
        });
        if (!cancelled && saved.ok) {
          setVisitGoal(stored);
          setGoalInput(String(stored));
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setActivityError(e instanceof Error ? e.message : "集計に失敗しました");
      })
      .finally(() => {
        if (!cancelled) setActivityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [memberCode]);

  const upcoming = useMemo(() => {
    const now = DateTime.now().setZone(TZ);
    return reservations.filter((reservation) => DateTime.fromISO(reservation.start_at).setZone(TZ) > now);
  }, [reservations]);
  const next = upcoming[0] ?? null;
  const sessionNotes = useMemo(() => notes.filter((note) => isSessionNote(note.content)).slice(0, 12), [notes]);
  const highlightRecords = useMemo(() => {
    const records = activity?.records ?? [];
    const updated = records.filter((record) => record.updatedThisMonth);
    if (updated.length > 0) return updated.slice(0, 3);
    return records.filter((record) => record.growthKg > 0).slice(0, 3);
  }, [activity]);
  const latestPhoto = bodyPhotos && bodyPhotos.length > 0 ? bodyPhotos[0] : null;
  const oldestPhoto = bodyPhotos && bodyPhotos.length > 1 ? bodyPhotos[bodyPhotos.length - 1] : null;
  const partRows = (activity?.parts[partPeriod] ?? []).filter((row) =>
    ["胸", "背中", "肩", "腕", "腹筋", "脚", "お尻"].includes(row.part)
  );
  const partCounts = Object.fromEntries((activity?.parts[partPeriod] ?? []).map((row) => [row.part, row.count]));

  const saveGoal = () => {
    const n = Number(goalInput);
    if (!Number.isInteger(n) || n < 1 || n > 31) {
      setGoalMessage("1〜31の整数で入れてください");
      return;
    }
    window.localStorage.setItem(goalStorageKey(memberCode), String(n));
    setVisitGoal(n);
    setGoalMessage("保存しています");
    void saveVisitGoal(n)
      .then(() => setGoalMessage("アカウントに保存しました"))
      .catch((e: unknown) => setGoalMessage(e instanceof Error ? e.message : "保存に失敗しました"));
  };

  const clearGoal = () => {
    window.localStorage.removeItem(goalStorageKey(memberCode));
    setVisitGoal(null);
    setGoalInput("");
    setGoalMessage("外しています");
    void saveVisitGoal(null)
      .then(() => setGoalMessage("目標を外しました"))
      .catch((e: unknown) => setGoalMessage(e instanceof Error ? e.message : "保存に失敗しました"));
  };

  const logout = async () => {
    await fetch("/api/member/logout", { method: "POST" });
    window.location.href = "/login";
  };

  const navItem = (id: TabId, label: string, icon: typeof Home) => {
    const Icon = icon;
    const active = tab === id;
    return (
      <button
        type="button"
        onClick={() => {
          setSettingsOpen(false);
          setTab(id);
        }}
        className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${active ? "text-[#48E5B5]" : "text-[#91A6B0]"}`}
      >
        <Icon size={20} strokeWidth={active ? 2.4 : 1.8} />
        {label}
      </button>
    );
  };

  return (
    <div
      className="min-h-screen bg-[#0E1922] text-white"
      style={{ fontFamily: '"Noto Sans JP", "Hiragino Sans", sans-serif' }}
    >
      <div className="mx-auto min-h-screen w-full max-w-md pb-28">
        {settingsOpen ? (
          <div className="space-y-4 px-4 pt-5">
            <header className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-[#192A35] text-[#91A6B0]"
                aria-label="戻る"
              >
                <ChevronLeft size={18} />
              </button>
              <div>
                <div className="text-[11px] font-semibold tracking-[0.18em] text-[#48E5B5]">SETTINGS</div>
                <h1 className="text-xl font-bold">通知とアカウント</h1>
              </div>
            </header>
            <MemberSettingsPanel
              tone="lab"
              onReminderChange={(next) => {
                if (typeof next.reservation === "boolean") setReservationOn(next.reservation);
                if (typeof next.weight === "boolean") setWeightOn(next.weight);
              }}
            />
          </div>
        ) : tab === "home" ? (
          <div className="space-y-3 px-4 pt-5">
            <header className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold tracking-[0.18em] text-[#48E5B5]">ABODY LAB</div>
                <h1 className="mt-1 truncate text-xl font-bold">
                  {memberName ? `こんにちは、${memberName}さん` : "こんにちは"}
                </h1>
                <p className="mt-0.5 text-sm text-[#91A6B0]">昨日よりも、理想の自分へ。</p>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  type="button"
                  aria-label="通知設定"
                  onClick={() => setSettingsOpen(true)}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#192A35] text-[#91A6B0]"
                >
                  <Bell size={18} />
                </button>
                <button
                  type="button"
                  aria-label="マイ情報"
                  onClick={() => setTab("me")}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-[#192A35] text-[#91A6B0]"
                >
                  <User size={18} />
                </button>
              </div>
            </header>

            <section className="rounded-2xl bg-[#192A35] p-3">
              <div className="flex items-center justify-between">
                <div className="text-sm font-semibold">{activity?.monthLabel ?? "今月"}のアクティビティ</div>
                <button
                  type="button"
                  aria-label="来店目標を編集"
                  onClick={() => setGoalEditorOpen((open) => !open)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#91A6B0]"
                >
                  <Pencil size={16} />
                </button>
              </div>
              {goalEditorOpen ? (
                <div className="mt-2 rounded-xl bg-[#223742] p-3">
                  <div className="text-[11px] text-[#91A6B0]">今月の来店目標（契約の上限とは別）</div>
                  <div className="mt-2 flex gap-2">
                    <input
                      inputMode="numeric"
                      value={goalInput}
                      onChange={(e) => setGoalInput(e.target.value.replace(/[^\d]/g, "").slice(0, 2))}
                      placeholder="回数"
                      className="w-20 rounded-xl border border-[#30454E] bg-[#0E1922] px-3 py-2 text-sm text-white"
                    />
                    <button
                      type="button"
                      onClick={saveGoal}
                      className="rounded-xl bg-[#48E5B5] px-3 py-2 text-sm font-semibold text-[#0E1922]"
                    >
                      保存
                    </button>
                    {visitGoal ? (
                      <button type="button" onClick={clearGoal} className="px-2 text-xs text-[#91A6B0]">
                        外す
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-2 text-[11px] leading-relaxed text-[#91A6B0]">
                    アカウントに残ります。契約の上限とは別です。{goalMessage ?? ""}
                  </p>
                </div>
              ) : null}
              {activityLoading ? <p className="mt-3 text-sm text-[#91A6B0]">来店とカルテを集計しています</p> : null}
              {activityError ? <p className="mt-3 text-sm text-[#E7C76B]">{activityError}</p> : null}
              {activity ? (
                <>
                  <div className="mt-2 flex items-center gap-3">
                    <ActivityRing visits={activity.visitCount} goal={visitGoal} />
                    <div className="min-w-0 flex-1">
                      {visitGoal ? (
                        <>
                          <div className="text-[11px] text-[#91A6B0]">目標達成率</div>
                          <div className="text-lg font-bold text-[#48E5B5]" style={{ fontFamily: "Inter, sans-serif" }}>
                            {Math.min(100, Math.round((activity.visitCount / visitGoal) * 100))}%
                          </div>
                          <div className="mt-1 text-sm font-semibold">
                            {activity.visitCount >= visitGoal
                              ? "今月の目標に届いています"
                              : `目標まであと${visitGoal - activity.visitCount}回`}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-sm font-semibold">今月の来店目標は未設定です</div>
                          <button
                            type="button"
                            onClick={() => setGoalEditorOpen(true)}
                            className="mt-1 text-sm font-semibold text-[#48E5B5]"
                          >
                            目標を入れる
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1 text-center">
                    <div>
                      <Clock size={15} className="mx-auto text-[#64B8DB]" />
                      <div className="mt-1 text-base font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
                        {activity.totalMinutes != null ? `${activity.totalMinutes}分` : "—"}
                      </div>
                      <div className="text-[10px] text-[#91A6B0]">運動時間</div>
                    </div>
                    <div>
                      <Trophy size={15} className="mx-auto text-[#E7C76B]" />
                      <div className="mt-1 text-base font-bold text-[#E7C76B]" style={{ fontFamily: "Inter, sans-serif" }}>
                        {activity.personalBestCount}種目
                      </div>
                      <div className="text-[10px] text-[#91A6B0]">自己ベスト</div>
                    </div>
                    <div>
                      <Dumbbell size={15} className="mx-auto text-[#48E5B5]" />
                      <div className="mt-1 text-base font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
                        {activity.exerciseCount}種目
                      </div>
                      <div className="text-[10px] text-[#91A6B0]">実施種目</div>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-between px-1">
                    {(activity.weekDays ?? []).map((day) => (
                      <div key={day.label} className="flex w-8 flex-col items-center gap-1">
                        <span className="text-[10px] text-[#91A6B0]">{day.label}</span>
                        {day.visited ? (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#48E5B5] text-[#0E1922]">
                            <Check size={12} strokeWidth={3} />
                          </span>
                        ) : (
                          <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#30454E]" />
                        )}
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </section>

            <section className="rounded-2xl bg-[#192A35] p-3">
              <div className="flex items-center justify-between">
                <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">NEXT TRAINING</div>
                {upcoming.length > 1 ? (
                  <div className="text-[11px] text-[#91A6B0]">他{upcoming.length - 1}件</div>
                ) : null}
              </div>
              {next ? (
                <div className="mt-1">
                  <div className="text-base font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
                    {DateTime.fromISO(next.start_at).setZone(TZ).toFormat("M/d")}（
                    {dowLabel(DateTime.fromISO(next.start_at).setZone(TZ))}）
                    {DateTime.fromISO(next.start_at).setZone(TZ).toFormat("HH:mm")}〜
                    {DateTime.fromISO(next.end_at).setZone(TZ).toFormat("HH:mm")}
                  </div>
                  <div className="mt-0.5 text-xs text-[#91A6B0]">
                    {[
                      next.store_name,
                      next.trainer_name || next.on_shift_trainer_names || "",
                      sessionMinutes(next.start_at, next.end_at) ? `${sessionMinutes(next.start_at, next.end_at)}分` : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-sm text-[#91A6B0]">次の予約はまだありません。</p>
              )}
              {remainingBookable != null ? (
                <p className="mt-1 text-xs font-semibold text-[#48E5B5]">あと{remainingBookable}コマ予約可能</p>
              ) : null}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <a
                  href="/booking"
                  className="flex min-h-10 items-center justify-center rounded-xl bg-[#48E5B5] px-3 text-sm font-semibold text-[#0E1922]"
                >
                  新しく予約する
                </a>
                <a
                  href="/member/reservations"
                  className="flex min-h-10 items-center justify-center rounded-xl border border-[#30454E] px-3 text-center text-sm font-semibold"
                >
                  予約確認・変更
                </a>
              </div>
            </section>

            <section>
              <h2 className="px-1 text-sm font-semibold">自己ベスト</h2>
              {activityLoading ? <p className="mt-2 px-1 text-sm text-[#91A6B0]">記録を集計しています</p> : null}
              {!activityLoading && activityError ? (
                <div className="mt-2 rounded-2xl bg-[#192A35] px-3 py-3 text-sm text-[#91A6B0]">記録を読み込めませんでした。</div>
              ) : null}
              {!activityLoading && !activityError && highlightRecords.length === 0 ? (
                <div className="mt-2 rounded-2xl bg-[#192A35] px-3 py-3 text-sm text-[#91A6B0]">
                  まだ比較できる重量記録がありません。
                </div>
              ) : null}
              {highlightRecords.length > 0 ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {highlightRecords.map((record) => {
                    const pct = growthFromFirst(record.firstKg, record.bestKg);
                    return (
                      <article key={record.name} className="rounded-2xl bg-[#192A35] p-3">
                        <div className={`flex items-center gap-1 text-[10px] font-semibold tracking-wide ${record.updatedThisMonth ? "text-[#E7C76B]" : "text-[#91A6B0]"}`}>
                          <Trophy size={12} />
                          {record.updatedThisMonth ? "NEW RECORD" : "RECORD"}
                        </div>
                        <h3 className="mt-1 truncate text-sm font-bold">{record.name}</h3>
                        <div className="mt-1 text-2xl font-bold leading-none" style={{ fontFamily: "Inter, sans-serif" }}>
                          {formatKg(record.bestKg).replace(/kg$/, "")}
                          <span className="ml-0.5 text-xs font-medium text-[#91A6B0]">kg</span>
                        </div>
                        {pct != null && pct !== 0 ? (
                          <div className="mt-1 text-sm font-bold text-[#48E5B5]" style={{ fontFamily: "Inter, sans-serif" }}>
                            {pct > 0 ? "+" : ""}
                            {pct}%
                          </div>
                        ) : (
                          <div className="mt-1 text-[11px] text-[#91A6B0]">初回と同じ重量です</div>
                        )}
                        <MiniGrowth first={record.firstKg} latest={record.bestKg} />
                        <div className="text-[10px] leading-relaxed text-[#91A6B0]">
                          初回 {formatKg(record.firstKg)}
                          <br />
                          最高 {formatKg(record.bestKg)}
                        </div>
                        <div className="mt-2 flex items-center justify-between">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedExercise(record.name);
                              setTab("karte");
                            }}
                            className="text-[10px] font-semibold text-[#91A6B0]"
                          >
                            カルテで見る
                          </button>
                          <button
                            type="button"
                            aria-label={`${record.name}をシェア`}
                            onClick={() =>
                              setShare({
                                kind: "best",
                                exercise: record.name,
                                firstKg: record.firstKg,
                                latestKg: record.bestKg,
                                growthPct: pct,
                                updated: record.updatedThisMonth,
                              })
                            }
                            className="flex h-8 w-8 items-center justify-center text-[#48E5B5]"
                          >
                            <Share2 size={16} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : null}
            </section>

            <section className="rounded-2xl bg-[#192A35] p-3">
              <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">MY GOAL</div>
              {activity && activity.goals.qualitative.length > 0 ? (
                <h2 className="mt-1 text-base font-bold">{activity.goals.qualitative.join("・")}</h2>
              ) : (
                <h2 className="mt-1 text-sm font-semibold">個人目標</h2>
              )}
              {activity && activity.goals.focusAreas.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activity.goals.focusAreas.map((area) => (
                    <span key={area} className="rounded-full bg-[#223742] px-2.5 py-1 text-[11px] font-semibold text-[#48E5B5]">
                      {area}
                    </span>
                  ))}
                </div>
              ) : null}
              {activity?.goals.weight || activity?.goals.bodyFat ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {activity.goals.weight ? (
                    <GoalMetric label="目標体重" target={activity.goals.weight.target} baseline={activity.goals.weight.current} unit="kg" />
                  ) : null}
                  {activity.goals.bodyFat ? (
                    <GoalMetric label="目標体脂肪率" target={activity.goals.bodyFat.target} baseline={activity.goals.bodyFat.current} unit="%" />
                  ) : null}
                </div>
              ) : null}
              {activity?.goals.waist ? (
                <div className="mt-2">
                  <GoalMetric label="目標ウエスト" target={activity.goals.waist.target} baseline={activity.goals.waist.current} unit="cm" />
                </div>
              ) : null}
              {goalPhotos && goalPhotos.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setGoalPhotoOpen(true)}
                  className="mt-3 flex w-full items-center justify-between rounded-xl bg-[#223742] px-3 py-2 text-left"
                >
                  <span className="flex items-center gap-2">
                    <ImageIcon size={16} className="text-[#91A6B0]" />
                    <span>
                      <span className="block text-xs font-semibold">理想の身体</span>
                      <span className="text-[11px] text-[#91A6B0]">目標写真を確認する</span>
                    </span>
                  </span>
                  <ChevronRight size={16} className="text-[#91A6B0]" />
                </button>
              ) : null}
              {!activityLoading && activityError ? (
                <p className="mt-2 text-sm text-[#91A6B0]">目標ヒアリングを読み込めませんでした。</p>
              ) : null}
              {!activityLoading &&
              !activityError &&
              activity &&
              activity.goals.qualitative.length === 0 &&
              activity.goals.focusAreas.length === 0 &&
              !activity.goals.weight &&
              !activity.goals.bodyFat &&
              !activity.goals.waist ? (
                <p className="mt-2 text-sm text-[#91A6B0]">目標ヒアリングの記録はまだありません。</p>
              ) : null}
            </section>

            <section className="rounded-2xl bg-[#192A35] p-3">
              <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">AI NOTE</div>
              <h2 className="text-sm font-semibold">成長メモ</h2>
              <p className="mt-2 text-sm leading-relaxed">
                {activityLoading
                  ? "記録を確認しています"
                  : activity?.insight ?? "カルテに種目と重量が記録されると、ここに成長のコメントが出ます。"}
              </p>
            </section>

            <MonthReport visitGoal={visitGoal} onShare={setShare} />
          </div>
        ) : null}

        {tab === "karte" ? (
          <div className="space-y-4 px-4 pt-5">
            <header>
              <div className="text-[11px] font-semibold tracking-[0.18em] text-[#48E5B5]">TRAINING</div>
              <h1 className="mt-1 text-xl font-bold">カルテ</h1>
            </header>
            <section className="rounded-2xl bg-[#192A35] p-4">
              <h2 className="text-sm font-semibold">種目別の成長</h2>
              <p className="mt-1 text-[11px] leading-relaxed text-[#91A6B0]">
                {weightProgress?.yearMonthLabel ? `${weightProgress.yearMonthLabel}を基準に、カルテの重量だけを比べています。` : "カルテの重量だけを比べています。"}
              </p>
              {weightProgressLoading ? <p className="mt-3 text-sm text-[#91A6B0]">集計しています</p> : null}
              {weightProgressError ? <p className="mt-3 text-sm text-[#E7C76B]">{weightProgressError}</p> : null}
              {!weightProgressLoading && (weightProgress?.rows.length ?? 0) === 0 ? (
                <p className="mt-3 text-sm text-[#91A6B0]">まだ重量記録のある種目がありません。</p>
              ) : null}
              <div className="mt-3 space-y-2">
                {(weightProgress?.rows ?? []).map((row) => {
                  const open = selectedExercise === row.exercise;
                  const points = [
                    { label: "初回", value: row.firstMax },
                    ...(row.prevMonthMax != null ? [{ label: "先月", value: row.prevMonthMax }] : []),
                    ...(row.hasCurrentMonth !== false ? [{ label: "今月", value: row.monthMax }] : []),
                  ];
                  return (
                    <div key={row.exercise} className="rounded-xl bg-[#223742]">
                      <button
                        type="button"
                        onClick={() => setSelectedExercise(open ? null : row.exercise)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left"
                      >
                        <span className="min-w-0 break-words text-sm font-semibold">{row.exercise}</span>
                        <span className="shrink-0 text-sm font-bold text-[#48E5B5]" style={{ fontFamily: "Inter, sans-serif" }}>
                          {row.hasCurrentMonth === false ? "今月未実施" : formatKg(row.monthMax)}
                        </span>
                      </button>
                      {open ? (
                        <div className="border-t border-[#30454E] px-3 pb-3">
                          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                            <Mini label="初回" value={`${formatKg(row.firstMax)} ${row.firstDate}`} />
                            <Mini label="先月" value={row.prevMonthMax != null ? formatKg(row.prevMonthMax) : "—"} />
                            <Mini label="今月" value={row.hasCurrentMonth === false ? "—" : formatKg(row.monthMax)} />
                            <Mini label="初回から" value={`${row.vsFirst > 0 ? "+" : ""}${formatKg(row.vsFirst)} / ${row.growthPct > 0 ? "+" : ""}${row.growthPct}%`} />
                          </div>
                          <Sparkline points={points} />
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
            <section className="space-y-2">
              <h2 className="px-1 text-sm font-semibold">トレーニング履歴</h2>
              {sessionNotes.length === 0 ? (
                <div className="rounded-2xl bg-[#192A35] px-4 py-4 text-sm text-[#91A6B0]">直近のトレーニング記録はまだありません。</div>
              ) : null}
              {sessionNotes.map((note) => {
                const comment = trainerComment(note.content);
                const dt = DateTime.fromISO(note.date, { zone: TZ });
                return (
                  <article key={note.id} className="rounded-2xl bg-[#192A35] p-4">
                    <div className="text-sm font-bold">
                      {dt.isValid ? `${dt.toFormat("M/d")}（${dowLabel(dt)}）` : note.date}
                    </div>
                    <div className="mt-1 text-xs text-[#91A6B0]">
                      {[note.store_name, note.trainer_name].filter(Boolean).join(" · ") || "担当の記録"}
                    </div>
                    <p className="mt-2 text-sm leading-relaxed">{noteSummary(note.content)}</p>
                    {comment ? <p className="mt-2 text-xs leading-relaxed text-[#64B8DB]">{comment}</p> : null}
                  </article>
                );
              })}
            </section>
          </div>
        ) : null}

        {tab === "body" ? (
          <div className="space-y-4 px-4 pt-5">
            <header>
              <div className="text-[11px] font-semibold tracking-[0.18em] text-[#48E5B5]">BODY</div>
              <h1 className="mt-1 text-xl font-bold">身体分析</h1>
            </header>
            <section className="rounded-2xl bg-[#192A35] p-4">
              <h2 className="text-sm font-semibold">部位ごとの実施回数</h2>
              <p className="mt-1 text-[11px] leading-relaxed text-[#91A6B0]">
                濃さは筋肉の大きさではなく、カルテに残ったトレーニング回数です。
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
                    onClick={() => setPartPeriod(id)}
                    className={`min-h-10 rounded-xl text-sm font-semibold ${partPeriod === id ? "bg-[#48E5B5] text-[#0E1922]" : "bg-[#223742] text-[#91A6B0]"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {activityLoading ? <p className="mt-3 text-sm text-[#91A6B0]">集計しています</p> : null}
              {!activityLoading && activityError ? (
                <p className="mt-3 text-sm text-[#91A6B0]">部位の記録を読み込めませんでした。</p>
              ) : null}
              {!activityLoading && activity && partRows.every((row) => row.count === 0) ? (
                <p className="mt-3 text-sm text-[#91A6B0]">この期間の部位記録はまだありません。</p>
              ) : null}
              <div className="mt-3">
                <BodyMap counts={partCounts} />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {partRows.map((row) => (
                  <span key={row.part} className="rounded-full bg-[#223742] px-2 py-1 text-[11px] text-[#91A6B0]">
                    {partLabel(row.part)} {row.count}回
                  </span>
                ))}
              </div>
            </section>

            <section className="rounded-2xl bg-[#192A35] p-4">
              <h2 className="text-sm font-semibold">身体の変化</h2>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <PhotoTile label="BEFORE" date={oldestPhoto?.photo_date ?? null} url={photoUrl(oldestPhoto)} />
                <PhotoTile label="NOW" date={latestPhoto?.photo_date ?? null} url={photoUrl(latestPhoto)} />
              </div>
              {goalPhotos && goalPhotos.length > 0 ? (
                <div className="mt-2">
                  <PhotoTile label="GOAL" date={null} url={goalPhotos[0]?.url ?? null} />
                </div>
              ) : (
                <p className="mt-2 text-[11px] text-[#91A6B0]">目標の写真はまだありません。</p>
              )}
              <button
                type="button"
                disabled={!oldestPhoto || !latestPhoto}
                onClick={() =>
                  setShare({
                    kind: "compare",
                    beforeUrl: photoUrl(oldestPhoto),
                    afterUrl: photoUrl(latestPhoto),
                    beforeDate: oldestPhoto ? shortDate(oldestPhoto.photo_date) : null,
                    afterDate: latestPhoto ? shortDate(latestPhoto.photo_date) : null,
                  })
                }
                className="mt-3 min-h-11 w-full rounded-xl border border-[#30454E] text-sm font-semibold disabled:opacity-40"
              >
                {oldestPhoto && latestPhoto ? "ビフォーアフターをシェアする" : "写真が2枚あるとビフォーアフターを作れます"}
              </button>
            </section>

            <MonthReport visitGoal={visitGoal} onShare={setShare} />

            {progressReports && progressReports.length > 0 ? (
              <section className="rounded-2xl bg-[#192A35] p-4">
                <h2 className="text-sm font-semibold">これまでの成長レポート</h2>
                <div className="mt-3 space-y-2">
                  {progressReports.map((report) => (
                    <div key={report.yearMonth} className="flex items-center justify-between gap-3 rounded-xl bg-[#223742] px-3 py-3">
                      <div>
                        <div className="text-sm font-semibold">{report.yearMonthLabel}</div>
                        <div className="text-[11px] text-[#91A6B0]">来店 {report.visitCount}回</div>
                      </div>
                      {report.pdfUrl ? (
                        <a href={report.pdfUrl} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-[#48E5B5]">
                          PDF
                        </a>
                      ) : (
                        <span className="text-xs text-[#91A6B0]">PDFなし</span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <MemberNutritionTargetReadOnly target={nutritionTarget} loading={nutritionLoading} />
            {weightLogEnabled ? (
              <div className="overflow-hidden rounded-2xl">
                <WeightLogPanel />
              </div>
            ) : (
              <section className="rounded-2xl bg-[#192A35] p-4 text-sm text-[#91A6B0]">体重記録はいま開けません。</section>
            )}
          </div>
        ) : null}

        {tab === "me" ? (
          <div className="space-y-4 px-4 pt-5">
            <header>
              <div className="text-[11px] font-semibold tracking-[0.18em] text-[#48E5B5]">PROFILE</div>
              <h1 className="mt-1 text-xl font-bold">マイ情報</h1>
            </header>
            <section className="rounded-2xl bg-[#192A35] p-4">
              <Info label="会員番号" value={memberCode} />
              <Info label="氏名" value={memberName || "未登録"} />
              <Info label="メール" value={email || "未登録"} />
              <Info label="所属店舗" value={activityLoading ? "読み込み中" : activity?.storeName || "未登録"} />
              <Info label="契約プラン" value={activityLoading ? "読み込み中" : activity?.planLabel || "未設定"} />
              <Info label="LINE" value={lineLinked ? "連携済み" : "未連携"} />
              <Info label="予約リマインド" value={reservationOn ? "オン" : "オフ"} />
              <Info label="体重リマインド" value={weightOn ? "オン" : "オフ"} />
              <Info
                label="チケット"
                value={`${ticketKoma}コマ${ticketExpiryText ? `（${ticketExpiryText}）` : ""}`}
              />
            </section>
            <div className="grid gap-2">
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="flex min-h-12 w-full items-center rounded-2xl bg-[#192A35] px-4 text-left text-sm font-semibold"
              >
                通知とアカウント設定
              </button>
              <LinkRow href="/meal-log" label="食事パーソナル" />
              <LinkRow href="/member/reservations" label="予約管理" />
              <a
                href="/api/member/tickets/checkout?koma=1"
                className="flex min-h-12 items-center rounded-2xl bg-[#192A35] px-4 text-sm font-semibold"
              >
                チケットを購入
              </a>
              <button
                type="button"
                onClick={() => void logout()}
                className="min-h-12 rounded-2xl border border-[#30454E] text-sm font-semibold text-[#91A6B0]"
              >
                ログアウト
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-[#91A6B0]">
              この画面は SAK004 だけのテストです。予約の確認と変更は、予約管理から行います。
            </p>
          </div>
        ) : null}
      </div>

      {share ? (
        <ShareStudio draft={share} memberName={memberName} memberCode={memberCode} onClose={() => setShare(null)} />
      ) : null}
      {goalPhotoOpen && goalPhotos && goalPhotos.length > 0 ? (
        <div className="fixed inset-0 z-40 overflow-y-auto bg-[#0E1922] px-4 pb-28 pt-5">
          <div className="mx-auto w-full max-w-md">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">目標写真</h2>
              <button type="button" onClick={() => setGoalPhotoOpen(false)} className="text-sm font-semibold text-[#48E5B5]">
                閉じる
              </button>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {goalPhotos.map((photo) => (
                <div key={photo.index} className="overflow-hidden rounded-xl bg-[#192A35]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photo.url} alt="目標写真" className="aspect-[3/4] w-full object-cover" />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#30454E] bg-[#0E1922]/95 backdrop-blur"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto flex max-w-md">
          {navItem("home", "ホーム", Home)}
          <a
            href="/member/reservations"
            className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-[#91A6B0]"
          >
            <Calendar size={20} strokeWidth={1.8} />
            予約
          </a>
          {navItem("karte", "カルテ", ClipboardList)}
          {navItem("body", "身体分析", Activity)}
          {navItem("me", "マイ情報", User)}
        </div>
      </nav>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-[#192A35] px-2 py-2">
      <div className="text-[10px] text-[#91A6B0]">{label}</div>
      <div className="mt-0.5 break-words text-xs font-semibold">{value}</div>
    </div>
  );
}

function PhotoTile({ label, date, url }: { label: string; date: string | null; url: string | null }) {
  const dt = date ? DateTime.fromISO(date, { zone: TZ }) : null;
  return (
    <div className="overflow-hidden rounded-xl bg-[#223742]">
      <div className="px-2 py-1.5 text-[10px] font-semibold tracking-wide text-[#91A6B0]">
        {label}
        {dt?.isValid ? ` ${dt.toFormat("yyyy/M/d")}` : ""}
      </div>
      <div className="aspect-[3/4] bg-[#0E1922]">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={label} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-xs text-[#91A6B0]">未登録</div>
        )}
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[#30454E] py-2.5 last:border-b-0">
      <div className="shrink-0 text-xs text-[#91A6B0]">{label}</div>
      <div className="min-w-0 break-words text-right text-sm">{value}</div>
    </div>
  );
}

function LinkRow({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className="flex min-h-12 items-center rounded-2xl bg-[#192A35] px-4 text-sm font-semibold">
      {label}
    </a>
  );
}
