import { DateTime } from "luxon";
import { KARTE_EXERCISE_CATALOG } from "@/lib/karteSession";
import { parseMenu } from "@/lib/monthlyProgressReport/parseMenu";

const TZ = "Asia/Tokyo";

const PART_ORDER = ["胸", "背中", "肩", "腕", "脚", "お尻", "腹筋", "ピラティス", "有酸素"] as const;

const GLUTE_EXERCISES = new Set(["ヒップスラスト", "ヒップリフト", "ドンキーキック", "クラムシェル", "レッグアブダクション"]);

const EXERCISE_PART = new Map<string, string>();
for (const part of PART_ORDER) {
  for (const name of KARTE_EXERCISE_CATALOG[part] ?? []) {
    if (name === "その他" || EXERCISE_PART.has(name)) continue;
    EXERCISE_PART.set(name, part);
  }
}

export type LabNote = { date?: string | null; content?: string | null };

export type LabExerciseRecord = {
  name: string;
  firstKg: number;
  firstDate: string;
  latestKg: number;
  latestDate: string;
  bestKg: number;
  bestDate: string;
  priorBestKg: number | null;
  prevMonthMaxKg: number | null;
  monthMaxKg: number | null;
  trainedThisMonth: boolean;
  updatedThisMonth: boolean;
  growthKg: number;
  growthPct: number | null;
};

export type LabPartCount = { part: string; count: number };

export type LabPartSummary = {
  thisWeek: LabPartCount[];
  thisMonth: LabPartCount[];
  lastMonth: LabPartCount[];
};

type SessionPoint = { date: string; kg: number };

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function ymdOf(date: string | null | undefined): string {
  const ymd = String(date ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/u.test(ymd) ? ymd : "";
}

function parsePartLine(content: string): string[] {
  const matched = String(content || "").match(/部位:\s*(.+)/);
  if (!matched) return [];
  return matched[1]
    .split(/\s*\/\s*/)
    .map((part) => part.trim())
    .filter((part) => part && part !== "-" && part !== "その他");
}

function exerciseParts(name: string): string[] {
  if (!name || name === "その他") return [];
  const parts: string[] = [];
  const primary = EXERCISE_PART.get(name);
  if (primary) parts.push(primary);
  if (GLUTE_EXERCISES.has(name) && !parts.includes("お尻")) parts.push("お尻");
  return parts;
}

function partsFromNote(content: string): string[] {
  const listed = parsePartLine(content);
  const found = listed.length > 0 ? [...new Set(listed)] : [];
  for (const exercise of parseMenu(content)) {
    for (const part of exerciseParts(exercise.name)) {
      if (!found.includes(part)) found.push(part);
    }
  }
  return found;
}

export function summarizeMonthParts(notes: LabNote[], monthKey: string, todayYmd: string): LabPartCount[] {
  const start = DateTime.fromISO(`${monthKey}-01`, { zone: TZ });
  if (!start.isValid) return [];
  const monthEnd = start.endOf("month").toISODate() ?? todayYmd;
  const to = monthEnd < todayYmd ? monthEnd : todayYmd;
  return countParts(notes, start.toISODate() ?? "", to);
}

function countParts(notes: LabNote[], fromYmd: string, toYmd: string): LabPartCount[] {
  const dates = new Map<string, Set<string>>();
  for (const part of PART_ORDER) dates.set(part, new Set());
  for (const note of notes) {
    const ymd = ymdOf(note.date);
    if (!ymd || ymd < fromYmd || ymd > toYmd) continue;
    for (const part of partsFromNote(String(note.content ?? ""))) {
      if (!dates.has(part)) dates.set(part, new Set());
      dates.get(part)!.add(ymd);
    }
  }
  const known = new Set<string>(PART_ORDER);
  const ordered = PART_ORDER.map((part) => ({ part, count: dates.get(part)?.size ?? 0 }));
  const extra = [...dates.entries()]
    .filter(([part, set]) => !known.has(part) && set.size > 0)
    .map(([part, set]) => ({ part, count: set.size }));
  return [...ordered, ...extra];
}

export type LabExerciseHit = { name: string; count: number; lastDate: string };

export type LabPartDetail = {
  part: string;
  count: number;
  lastDate: string | null;
  exercises: LabExerciseHit[];
};

export type LabPartDetailPeriod = {
  parts: LabPartDetail[];
  unclassified: LabExerciseHit[];
  recorded: boolean;
};

export type LabPartDetailSummary = {
  thisWeek: LabPartDetailPeriod;
  thisMonth: LabPartDetailPeriod;
  lastMonth: LabPartDetailPeriod;
};


function detailPeriod(notes: LabNote[], fromYmd: string, toYmd: string): LabPartDetailPeriod {
  const partDates = new Map<string, Set<string>>();
  const exerciseDates = new Map<string, Map<string, Set<string>>>();
  const unclassifiedDates = new Map<string, Set<string>>();
  for (const part of PART_ORDER) {
    partDates.set(part, new Set());
    exerciseDates.set(part, new Map());
  }
  let recorded = false;
  for (const note of notes) {
    const ymd = ymdOf(note.date);
    if (!ymd || ymd < fromYmd || ymd > toYmd) continue;
    const content = String(note.content ?? "");
    const parts = partsFromNote(content);
    const exercises = parseMenu(content);
    if (parts.length === 0 && exercises.length === 0 && !content.includes("【本日のトレーニング内容】")) continue;
    recorded = true;
    for (const part of parts) {
      if (!partDates.has(part)) partDates.set(part, new Set());
      partDates.get(part)!.add(ymd);
    }
    for (const exercise of exercises) {
      const mapped = exerciseParts(exercise.name);
      if (mapped.length === 0) {
        if (!unclassifiedDates.has(exercise.name)) unclassifiedDates.set(exercise.name, new Set());
        unclassifiedDates.get(exercise.name)!.add(ymd);
        continue;
      }
      for (const part of mapped) {
        if (!partDates.has(part)) partDates.set(part, new Set());
        partDates.get(part)!.add(ymd);
        if (!exerciseDates.has(part)) exerciseDates.set(part, new Map());
        const byName = exerciseDates.get(part)!;
        if (!byName.has(exercise.name)) byName.set(exercise.name, new Set());
        byName.get(exercise.name)!.add(ymd);
      }
    }
  }
  const hits = (sets: Map<string, Set<string>>): LabExerciseHit[] =>
    [...sets.entries()]
      .map(([name, dates]) => ({
        name,
        count: dates.size,
        lastDate: [...dates].sort().at(-1) ?? "",
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ja"));
  const parts = PART_ORDER.map((part) => {
    const dates = partDates.get(part) ?? new Set<string>();
    return {
      part,
      count: dates.size,
      lastDate: [...dates].sort().at(-1) ?? null,
      exercises: hits(exerciseDates.get(part) ?? new Map()),
    };
  });
  return { parts, unclassified: hits(unclassifiedDates), recorded };
}

export function summarizeLabPartDetails(notes: LabNote[], nowIso: string): LabPartDetailSummary {
  const now = DateTime.fromISO(nowIso).setZone(TZ);
  const today = now.toISODate() ?? "";
  const weekStart = now.startOf("week").toISODate() ?? today;
  const monthStart = now.startOf("month");
  const lastMonthStart = monthStart.minus({ months: 1 });
  const lastMonthEnd = monthStart.minus({ days: 1 }).toISODate() ?? "";
  return {
    thisWeek: detailPeriod(notes, weekStart, today),
    thisMonth: detailPeriod(notes, monthStart.toISODate() ?? today, today),
    lastMonth: detailPeriod(notes, lastMonthStart.toISODate() ?? "", lastMonthEnd),
  };
}

export function buildPartInsight(period: LabPartDetailPeriod): string | null {
  if (!period.recorded) return null;
  const trained = period.parts.filter((part) => part.count > 0).sort((a, b) => b.count - a.count);
  if (trained.length === 0) {
    return period.unclassified.length > 0
      ? "トレーニングの記録はありますが、部位に分けられない種目は未分類として、回数0の部位とは別に見ています。"
      : "この期間の部位記録はまだありません。";
  }
  const topText = trained
    .slice(0, 3)
    .map((part) => `${part.part === "腹筋" ? "腹部・体幹" : part.part}が${part.count}日`)
    .join("、");
  const missing = period.parts.filter((part) => part.count === 0 && ["胸", "背中", "肩", "脚"].includes(part.part));
  const missingText =
    missing.length > 0 ? `${missing.map((part) => part.part).join("、")}は、この期間の記録がまだありません。` : "";
  const unclassifiedText =
    period.unclassified.length > 0 ? "部位に分けられない種目は、未分類として別に数えています。" : "";
  return `この期間は${topText}の記録があります。色は筋肉の発達ではなく、記録に残った実施日数です。${missingText}${unclassifiedText}`;
}

export function summarizeLabParts(notes: LabNote[], nowIso: string): LabPartSummary {
  const now = DateTime.fromISO(nowIso).setZone(TZ);
  const today = now.toISODate() ?? "";
  const weekStart = now.startOf("week").toISODate() ?? today;
  const monthStart = now.startOf("month");
  const lastMonthStart = monthStart.minus({ months: 1 });
  const lastMonthEnd = monthStart.minus({ days: 1 }).toISODate() ?? "";
  return {
    thisWeek: countParts(notes, weekStart, today),
    thisMonth: countParts(notes, monthStart.toISODate() ?? today, today),
    lastMonth: countParts(notes, lastMonthStart.toISODate() ?? "", lastMonthEnd),
  };
}

export function buildLabExerciseRecords(notes: LabNote[], monthKey: string): LabExerciseRecord[] {
  const byName = new Map<string, SessionPoint[]>();
  for (const note of notes) {
    const date = ymdOf(note.date);
    if (!date) continue;
    for (const exercise of parseMenu(String(note.content ?? ""))) {
      const weights = exercise.sets.filter((kg) => kg > 0);
      if (weights.length === 0) continue;
      const kg = Math.max(...weights);
      const list = byName.get(exercise.name) ?? [];
      const sameDay = list.find((point) => point.date === date);
      if (sameDay) sameDay.kg = Math.max(sameDay.kg, kg);
      else list.push({ date, kg });
      byName.set(exercise.name, list);
    }
  }

  const records: LabExerciseRecord[] = [];
  for (const [name, points] of byName) {
    points.sort((a, b) => a.date.localeCompare(b.date));
    const first = points[0];
    const latest = points[points.length - 1];
    if (!first || !latest) continue;
    let best = first;
    for (const point of points) {
      if (point.kg > best.kg) best = point;
    }
    const prior = points.filter((point) => point.date < `${monthKey}-01`);
    const priorBestKg = prior.length > 0 ? Math.max(...prior.map((point) => point.kg)) : null;
    const prevMonthKey = DateTime.fromISO(`${monthKey}-01`, { zone: TZ }).minus({ months: 1 }).toFormat("yyyy-MM");
    const prevMonthPoints = points.filter((point) => point.date.startsWith(`${prevMonthKey}-`));
    const prevMonthMaxKg = prevMonthPoints.length > 0 ? Math.max(...prevMonthPoints.map((point) => point.kg)) : null;
    const monthPoints = points.filter((point) => point.date.startsWith(`${monthKey}-`));
    const monthMax = monthPoints.length > 0 ? Math.max(...monthPoints.map((point) => point.kg)) : null;
    const growthKg = round1(latest.kg - first.kg);
    const growthPct = first.kg > 0 ? round1((growthKg / first.kg) * 100) : null;
    records.push({
      name,
      firstKg: first.kg,
      firstDate: first.date,
      latestKg: latest.kg,
      latestDate: latest.date,
      bestKg: best.kg,
      bestDate: best.date,
      priorBestKg,
      prevMonthMaxKg,
      monthMaxKg: monthMax,
      trainedThisMonth: monthPoints.length > 0,
      updatedThisMonth: priorBestKg != null && monthMax != null && monthMax > priorBestKg,
      growthKg,
      growthPct,
    });
  }

  return records.sort((a, b) => {
    if (a.updatedThisMonth !== b.updatedThisMonth) return a.updatedThisMonth ? -1 : 1;
    if (b.growthKg !== a.growthKg) return b.growthKg - a.growthKg;
    return a.name.localeCompare(b.name, "ja");
  });
}

export function sumAttendedSessionMinutes(
  reservations: Array<{ start_at: string; end_at?: string | null; status?: string | null }>,
  monthKey: string,
  nowIso: string
): number | null {
  const now = DateTime.fromISO(nowIso).setZone(TZ);
  const monthStart = DateTime.fromISO(`${monthKey}-01`, { zone: TZ }).startOf("month");
  const monthEnd = monthStart.plus({ months: 1 });
  if (!now.isValid || !monthStart.isValid) return null;
  let total = 0;
  let counted = false;
  for (const row of reservations) {
    if (String(row.status ?? "").trim().toLowerCase() === "cancelled") continue;
    const start = DateTime.fromISO(row.start_at).setZone(TZ);
    const end = DateTime.fromISO(String(row.end_at ?? "")).setZone(TZ);
    if (!start.isValid || !end.isValid) continue;
    if (start < monthStart || start >= monthEnd) continue;
    if (start.toMillis() > now.toMillis()) continue;
    const minutes = Math.round(end.diff(start, "minutes").minutes);
    if (minutes <= 0 || minutes > 240) continue;
    total += minutes;
    counted = true;
  }
  return counted ? total : null;
}

export function buildLabInsight(records: LabExerciseRecord[], visitCount: number): string | null {
  const updated = records
    .filter((record) => record.updatedThisMonth && record.priorBestKg != null && record.monthMaxKg != null)
    .sort(
      (a, b) =>
        (b.monthMaxKg ?? 0) - (b.priorBestKg ?? 0) - ((a.monthMaxKg ?? 0) - (a.priorBestKg ?? 0))
    )[0];
  if (updated && updated.priorBestKg != null && updated.monthMaxKg != null) {
    const gain = round1(updated.monthMaxKg - updated.priorBestKg);
    return `${updated.name}は今月${formatKg(updated.monthMaxKg)}まで伸び、それまでの最高${formatKg(updated.priorBestKg)}を${formatKg(gain)}上回りました。`;
  }
  const grown = records.filter((record) => record.growthKg > 0).sort((a, b) => b.growthKg - a.growthKg)[0];
  if (grown) {
    return `${grown.name}は初回${formatKg(grown.firstKg)}から、最新${formatKg(grown.latestKg)}です。`;
  }
  if (visitCount > 0) {
    return `今月は${visitCount}回来店しています。種目の重量がカルテに残ると、伸びもここに出ます。`;
  }
  return null;
}

export function formatKg(kg: number): string {
  const rounded = round1(kg);
  return Number.isInteger(rounded) ? `${rounded}kg` : `${rounded.toFixed(1)}kg`;
}
