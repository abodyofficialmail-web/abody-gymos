export type LabReportMeasurement = {
  start: number;
  end: number;
  samples: number;
};

export type LabReportFacts = {
  monthLabel: string;
  visitCount: number;
  totalMinutes: number | null;
  visitGoal: number | null;
  goalRate: number | null;
  personalBestCount: number;
  exerciseCount?: number;
  highlights: Array<{
    name: string;
    firstKg: number;
    monthMaxKg: number;
    priorBestKg: number | null;
    prevMonthMaxKg?: number | null;
    growthKg: number;
    updated: boolean;
  }>;
  parts: Array<{ part: string; count: number }>;
  weight: LabReportMeasurement | null;
  bodyFat: LabReportMeasurement | null;
  trainerComments: string[];
};

const BANNED = /継続月|継続期間|入会|ランキング|他の会員|ヶ月目|バッジ/;

export function reportHasSignal(facts: LabReportFacts): boolean {
  return (
    facts.visitCount > 0 ||
    facts.highlights.length > 0 ||
    facts.trainerComments.length > 0 ||
    facts.parts.some((part) => part.count > 0)
  );
}

export function allowedReportNumbers(facts: LabReportFacts): Set<string> {
  const values: number[] = [facts.visitCount, facts.personalBestCount];
  const month = Number(facts.monthLabel.replace(/[^\d]/g, ""));
  if (month >= 1 && month <= 12) values.push(month, month === 12 ? 1 : month + 1);
  if (facts.totalMinutes != null) values.push(facts.totalMinutes);
  if (facts.visitGoal != null) values.push(facts.visitGoal);
  if (facts.goalRate != null) values.push(facts.goalRate);
  if (facts.exerciseCount != null) values.push(facts.exerciseCount);
  for (const part of facts.parts) values.push(part.count);
  for (const row of facts.highlights) {
    values.push(row.firstKg, row.monthMaxKg, row.growthKg);
    if (row.priorBestKg != null) values.push(row.priorBestKg);
    if (row.prevMonthMaxKg != null) values.push(row.prevMonthMaxKg);
  }
  for (const comment of facts.trainerComments) {
    for (const token of comment.match(/\d+(?:\.\d+)?/g) ?? []) values.push(Number(token));
  }
  for (const measure of [facts.weight, facts.bodyFat]) {
    if (!measure) continue;
    values.push(measure.start, measure.end, measure.samples);
    values.push(Math.round((measure.end - measure.start) * 10) / 10);
  }
  const allowed = new Set<string>();
  for (const value of values) {
    if (!Number.isFinite(value)) continue;
    const rounded = Math.round(value * 10) / 10;
    allowed.add(String(rounded));
    allowed.add(Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1));
    if (Number.isInteger(rounded)) allowed.add(String(rounded));
    else allowed.add(String(Math.trunc(rounded)));
  }
  return allowed;
}

export function acceptReportCopy(input: {
  summary: string;
  nextFocus: string;
  allowedNumbers: Set<string>;
  knownWords: string[];
}): { summary: string; nextFocus: string | null } | null {
  const summary = input.summary.replace(/\s+/g, " ").trim();
  if (summary.length < 20 || summary.length > 320) return null;
  if (BANNED.test(summary) || !numbersAreAllowed(summary, input.allowedNumbers)) return null;
  const next = input.nextFocus.replace(/\s+/g, " ").trim();
  const nextOk =
    next.length > 0 &&
    next.length <= 120 &&
    !BANNED.test(next) &&
    numbersAreAllowed(next, input.allowedNumbers) &&
    input.knownWords.some((word) => word && next.includes(word));
  return { summary, nextFocus: nextOk ? next : null };
}

function numbersAreAllowed(text: string, allowed: Set<string>): boolean {
  const found = text.match(/\d+(?:\.\d+)?/g) ?? [];
  return found.every((token) => allowed.has(token) || allowed.has(String(Number(token))));
}

export function measurementSpan(points: Array<{ date: string; value: number }>): LabReportMeasurement | null {
  const sorted = points
    .filter((point) => Number.isFinite(point.value) && point.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length === 0) return null;
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return null;
  return { start: first.value, end: last.value, samples: sorted.length };
}

export function extractTrainerComment(content: string): string {
  const lines = String(content || "").split("\n");
  const index = lines.findIndex((line) => line.includes("【トレーナーからのフィードバック】"));
  if (index < 0) return "";
  const out: string[] = [];
  for (const line of lines.slice(index + 1)) {
    if (line.startsWith("【")) break;
    if (line.trim()) out.push(line.trim());
  }
  return out.join(" ").slice(0, 160);
}

export function parseBodyFatFromContent(content: string): number | null {
  const matched = String(content || "").match(/体脂肪(?:率)?\s*(?:\(%\))?\s*[:：]\s*(\d+(?:\.\d+)?)/);
  if (!matched) return null;
  const value = Number(matched[1]);
  return Number.isFinite(value) && value >= 3 && value <= 60 ? Math.round(value * 10) / 10 : null;
}
