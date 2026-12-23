import { DateTime } from "luxon";
import { getMemberIdFromCookie } from "../_cookies";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { countAttendedVisits } from "@/lib/attendedVisit";
import { isConsumedCancelNote } from "@/lib/karteConsumedCancel";
import { isMemberLabPreview } from "@/lib/memberLabPreview";
import {
  buildLabExerciseRecords,
  summarizeMonthParts,
  sumAttendedSessionMinutes,
  type LabNote,
} from "@/lib/memberLabActivity";
import { parseBodyWeightFromContent } from "@/lib/weightProgress/buildWeightProgress";
import {
  acceptReportCopy,
  allowedReportNumbers,
  extractTrainerComment,
  measurementSpan,
  parseBodyFatFromContent,
  reportHasSignal,
  type LabReportFacts,
} from "@/lib/memberLabReport";

const TZ = "Asia/Tokyo";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function monthLabel(yearMonth: string) {
  const month = Number(yearMonth.slice(5, 7));
  return `${month}月`;
}

function nextMonthLabel(yearMonth: string) {
  const base = DateTime.fromISO(`${yearMonth}-01`, { zone: TZ });
  return `${base.plus({ months: 1 }).month}月`;
}

async function writeSummary(facts: LabReportFacts): Promise<{ summary: string; nextFocus: string | null } | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key || !reportHasSignal(facts)) return null;
  const model = process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";
  const knownWords = [
    ...facts.highlights.map((row) => row.name),
    ...facts.parts.filter((part) => part.count > 0).map((part) => part.part),
    ...(facts.visitCount > 0 ? ["来店"] : []),
  ];
  const prompt = {
    rules: [
      "渡した事実だけを使い、会員向けの総評を2〜4文で書く",
      "書いていない数字、体重、体脂肪、姿勢、継続月数、入会期間、他会員との比較は書かない",
      "next_focus は、回数のある部位か、記録のある種目について1文。無ければ空文字",
    ],
    facts,
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "パーソナルジムの月間レポートを書きます。JSONのみ。形式は {\"summary\":\"...\",\"next_focus\":\"...\"}。事実にない内容は書かないでください。",
          },
          { role: "user", content: JSON.stringify(prompt) },
        ],
      }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const parsed = JSON.parse(String(body.choices?.[0]?.message?.content ?? "")) as {
      summary?: string;
      next_focus?: string;
    };
    return acceptReportCopy({
      summary: String(parsed.summary ?? ""),
      nextFocus: String(parsed.next_focus ?? ""),
      allowedNumbers: allowedReportNumbers(facts),
      knownWords,
    });
  } catch (e) {
    console.warn("lab report summary failed", e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request: Request) {
  try {
    const memberId = getMemberIdFromCookie();
    if (!memberId) return json({ error: "未ログイン" }, 401);
    const supabase = createSupabaseServiceClient();
    const memberQuery = await (supabase as any)
      .from("members")
      .select("id, member_code")
      .eq("id", memberId)
      .maybeSingle();
    if (memberQuery.error) return json({ error: "会員の取得に失敗しました" }, 500);
    if (!memberQuery.data || !isMemberLabPreview(memberQuery.data.member_code)) return json({ error: "対象外" }, 404);

    const now = DateTime.now().setZone(TZ);
    const today = now.toISODate() ?? "";
    const currentKey = now.toFormat("yyyy-MM");
    const url = new URL(request.url);
    const requested = url.searchParams.get("year_month") || currentKey;
    if (!/^\d{4}-\d{2}$/.test(requested) || requested > currentKey) {
      return json({ error: "対象月が正しくありません" }, 400);
    }
    const goalRaw = Number(url.searchParams.get("visit_goal"));
    const visitGoal = Number.isInteger(goalRaw) && goalRaw >= 1 && goalRaw <= 31 ? goalRaw : null;

    const [noteQuery, reservationQuery, weightQuery] = await Promise.all([
      (supabase as any).from("client_notes").select("date, content, note_kind, trainers(display_name)").eq("member_id", memberId),
      (supabase as any).from("reservations").select("start_at, end_at, status").eq("member_id", memberId),
      (supabase as any)
        .from("member_weight_logs")
        .select("log_date, weight_kg, body_fat_pct")
        .eq("member_id", memberId)
        .gte("log_date", `${requested}-01`)
        .lte("log_date", DateTime.fromISO(`${requested}-01`, { zone: TZ }).endOf("month").toISODate() ?? `${requested}-28`),
    ]);

    let noteRows = (noteQuery.data ?? []) as Array<LabNote & { trainers?: { display_name?: string | null } | null }>;
    if (noteQuery.error) {
      const retry = await (supabase as any).from("client_notes").select("date, content").eq("member_id", memberId);
      if (retry.error) return json({ error: "カルテの取得に失敗しました" }, 500);
      noteRows = (retry.data ?? []) as typeof noteRows;
    }
    if (reservationQuery.error) return json({ error: "来店実績の取得に失敗しました" }, 500);

    const notes = noteRows.filter((note) => !isConsumedCancelNote(note));
    const reservations = (reservationQuery.data ?? []) as Array<{
      start_at: string;
      end_at?: string | null;
      status?: string | null;
    }>;
    const monthKeys = new Set<string>();
    for (const note of notes) {
      const ymd = String(note.date ?? "").slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(ymd) && ymd <= today) monthKeys.add(ymd.slice(0, 7));
    }
    for (const row of reservations) {
      const ymd = DateTime.fromISO(row.start_at).setZone(TZ).toISODate();
      if (ymd && ymd <= today && String(row.status ?? "").toLowerCase() !== "cancelled") monthKeys.add(ymd.slice(0, 7));
    }
    monthKeys.add(currentKey);
    const months = [...monthKeys]
      .filter((key) => key <= currentKey)
      .sort((a, b) => b.localeCompare(a))
      .slice(0, 18)
      .map((yearMonth) => ({ yearMonth, label: `${yearMonth.slice(0, 4)}年${Number(yearMonth.slice(5))}月` }));

    const nowIso = requested === currentKey ? (now.toISO() ?? new Date().toISOString()) : DateTime.fromISO(`${requested}-01`, { zone: TZ }).endOf("month").toISO() ?? "";
    const records = buildLabExerciseRecords(notes, requested);
    const trained = records.filter((record) => record.trainedThisMonth && record.monthMaxKg != null);
    const visitCount = countAttendedVisits({ reservations, notes, monthKey: requested, nowIso });
    const parts = summarizeMonthParts(notes, requested, today).filter((part) =>
      ["胸", "背中", "肩", "腕", "脚", "お尻", "腹筋"].includes(part.part)
    );
    const comments = notes
      .filter((note) => String(note.date ?? "").startsWith(requested))
      .map((note) => ({
        date: String(note.date ?? "").slice(0, 10),
        trainerName: String(note.trainers?.display_name ?? "").trim(),
        text: extractTrainerComment(String(note.content ?? "")),
      }))
      .filter((comment) => comment.text)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 3);

    const weightPoints: Array<{ date: string; value: number }> = [];
    const fatPoints: Array<{ date: string; value: number }> = [];
    if (!weightQuery.error) {
      for (const row of (weightQuery.data ?? []) as Array<{ log_date?: string; weight_kg?: number; body_fat_pct?: number | null }>) {
        const date = String(row.log_date ?? "");
        if (row.weight_kg != null) weightPoints.push({ date, value: Number(row.weight_kg) });
        if (row.body_fat_pct != null) fatPoints.push({ date, value: Number(row.body_fat_pct) });
      }
    }
    if (weightPoints.length === 0 || fatPoints.length === 0) {
      for (const note of notes) {
        if (!String(note.date ?? "").startsWith(requested)) continue;
        const date = String(note.date ?? "").slice(0, 10);
        const content = String(note.content ?? "");
        if (weightPoints.length === 0) {
          const weight = parseBodyWeightFromContent(content);
          if (weight != null) weightPoints.push({ date, value: weight });
        }
        if (fatPoints.length === 0) {
          const fat = parseBodyFatFromContent(content);
          if (fat != null) fatPoints.push({ date, value: fat });
        }
      }
    }

    const facts: LabReportFacts = {
      monthLabel: monthLabel(requested),
      visitCount,
      totalMinutes: sumAttendedSessionMinutes(reservations, requested, nowIso),
      visitGoal,
      goalRate: visitGoal ? Math.min(100, Math.round((visitCount / visitGoal) * 100)) : null,
      personalBestCount: trained.filter((record) => record.updatedThisMonth).length,
      exerciseCount: trained.length,
      highlights: trained.slice(0, 4).map((record) => ({
        name: record.name,
        firstKg: record.firstKg,
        monthMaxKg: record.monthMaxKg ?? record.latestKg,
        priorBestKg: record.priorBestKg,
        prevMonthMaxKg: record.prevMonthMaxKg,
        growthKg: record.growthKg,
        updated: record.updatedThisMonth,
      })),
      parts: parts.filter((part) => part.count > 0),
      weight: measurementSpan(weightPoints),
      bodyFat: measurementSpan(fatPoints),
      trainerComments: comments.map((comment) => comment.text),
    };
    const copy = await writeSummary(facts);

    return json({
      yearMonth: requested,
      monthLabel: facts.monthLabel,
      nextMonthLabel: nextMonthLabel(requested),
      months,
      available: reportHasSignal(facts),
      visitCount: facts.visitCount,
      totalMinutes: facts.totalMinutes,
      visitGoal,
      goalRate: facts.goalRate,
      personalBestCount: facts.personalBestCount,
      exerciseCount: trained.length,
      inProgress: requested === currentKey && now.day !== now.daysInMonth,
      highlights: facts.highlights,
      parts,
      weight: facts.weight,
      bodyFat: facts.bodyFat,
      trainerComments: comments,
      summary: copy?.summary ?? null,
      nextFocus: copy?.nextFocus ?? null,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: "月間レポートの取得に失敗しました", detail: message }, 500);
  }
}
