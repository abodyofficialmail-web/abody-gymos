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

function partsFromNote(content: string): string[] {
  const listed = parsePartLine(content);
  const found = listed.length > 0 ? [...new Set(listed)] : [];
  if (found.length === 0) {
    for (const exercise of parseMenu(content)) {
      const part = EXERCISE_PART.get(exercise.name);
      if (part && !found.includes(part)) found.push(part);
    }
  }
  for (const exercise of parseMenu(content)) {
    if (GLUTE_EXERCISES.has(exercise.name) && !found.includes("お尻")) found.push("お尻");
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
  const counts = new Map<string, number>();
  for (const part of PART_ORDER) counts.set(part, 0);
  for (const note of notes) {
    const ymd = ymdOf(note.date);
    if (!ymd || ymd < fromYmd || ymd > toYmd) continue;
    for (const part of partsFromNote(String(note.content ?? ""))) {
      if (!counts.has(part)) counts.set(part, 0);
      counts.set(part, (counts.get(part) ?? 0) + 1);
    }
  }
  const known = new Set<string>(PART_ORDER);
  const ordered = PART_ORDER.map((part) => ({ part, count: counts.get(part) ?? 0 }));
  const extra = [...counts.entries()]
    .filter(([part, count]) => !known.has(part) && count > 0)
    .map(([part, count]) => ({ part, count }));
  return [...ordered, ...extra];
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
