import { DateTime } from "luxon";
import { getMemberIdFromCookie } from "../_cookies";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { countAttendedVisits, listAttendedVisitDates } from "@/lib/attendedVisit";
import { isConsumedCancelNote } from "@/lib/karteConsumedCancel";
import { PRIMARY_GOAL_OPTIONS } from "@/lib/goalHearing";
import { membershipPlanLabel, parseMembershipPlan } from "@/lib/memberPlans";
import { isMemberLabPreview } from "@/lib/memberLabPreview";
import {
  buildLabExerciseRecords,
  buildLabInsight,
  summarizeLabPartDetails,
  summarizeLabParts,
  sumAttendedSessionMinutes,
  type LabNote,
} from "@/lib/memberLabActivity";

const TZ = "Asia/Tokyo";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function positive(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function visitGoalOf(value: unknown): number | null {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
}

function goalLabel(id: unknown): string | null {
  const key = String(id ?? "").trim();
  if (!key) return null;
  return PRIMARY_GOAL_OPTIONS.find((option) => option.id === key)?.label ?? null;
}

export async function GET() {
  try {
    const memberId = getMemberIdFromCookie();
    if (!memberId) return json({ error: "未ログイン" }, 401);

    const supabase = createSupabaseServiceClient();
    let memberQuery = await (supabase as any)
      .from("members")
      .select("id, member_code, store_id, membership_plan, lab_visit_goal")
      .eq("id", memberId)
      .maybeSingle();
    if (memberQuery.error && /lab_visit_goal/i.test(String(memberQuery.error.message ?? ""))) {
      memberQuery = await (supabase as any)
        .from("members")
        .select("id, member_code, store_id, membership_plan")
        .eq("id", memberId)
        .maybeSingle();
    }
    if (memberQuery.error && /membership_plan/i.test(String(memberQuery.error.message ?? ""))) {
      memberQuery = await (supabase as any)
        .from("members")
        .select("id, member_code, store_id")
        .eq("id", memberId)
        .maybeSingle();
    }
    if (memberQuery.error) return json({ error: "会員の取得に失敗しました" }, 500);
    const member = memberQuery.data as {
      member_code?: string | null;
      store_id?: string | null;
      membership_plan?: string | null;
      lab_visit_goal?: number | null;
    } | null;
    if (!member || !isMemberLabPreview(member.member_code)) return json({ error: "対象外" }, 404);

    const now = DateTime.now().setZone(TZ);
    const nowIso = now.toISO() ?? new Date().toISOString();
    const monthKey = now.toFormat("yyyy-MM");
    const monthStart = now.startOf("month");
    const monthEnd = monthStart.plus({ months: 1 });
    const weekStart = now.minus({ days: now.weekday - 1 }).startOf("day");
    const rangeStart = weekStart < monthStart ? weekStart : monthStart;

    const [reservationQuery, noteQuery, storeQuery, hearingQuery] = await Promise.all([
      (supabase as any)
        .from("reservations")
        .select("start_at, end_at, status")
        .eq("member_id", memberId)
        .gte("start_at", rangeStart.toUTC().toISO() ?? rangeStart.toISO())
        .lt("start_at", monthEnd.toUTC().toISO() ?? monthEnd.toISO()),
      (supabase as any).from("client_notes").select("date, content, note_kind").eq("member_id", memberId),
      member.store_id
        ? (supabase as any).from("stores").select("name").eq("id", member.store_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      (supabase as any)
        .from("goal_hearing_responses")
        .select(
          "primary_goal, secondary_goal, tertiary_goal, focus_areas, current_weight_kg, target_weight_kg, current_body_fat_pct, target_body_fat_pct, current_waist_cm, target_waist_cm"
        )
        .eq("member_id", memberId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (reservationQuery.error) return json({ error: "来店実績の取得に失敗しました" }, 500);

    let notesRaw = (noteQuery.data ?? []) as LabNote[];
    if (noteQuery.error && /note_kind/i.test(String(noteQuery.error.message ?? ""))) {
      const retry = await (supabase as any).from("client_notes").select("date, content").eq("member_id", memberId);
      if (retry.error) return json({ error: "カルテの取得に失敗しました" }, 500);
      notesRaw = (retry.data ?? []) as LabNote[];
    } else if (noteQuery.error) {
      return json({ error: "カルテの取得に失敗しました" }, 500);
    }

    const notes = notesRaw.filter((note) => !isConsumedCancelNote(note));
    const reservations = (reservationQuery.data ?? []) as Array<{
      start_at: string;
      end_at?: string | null;
      status?: string | null;
    }>;
    const records = buildLabExerciseRecords(notes, monthKey);
    const visitCount = countAttendedVisits({
      reservations,
      notes,
      monthKey,
      nowIso,
    });
    const weekLabels = ["月", "火", "水", "木", "金", "土", "日"];
    const weekVisitDates = new Set(
      listAttendedVisitDates({
        reservations,
        notes,
        fromYmd: weekStart.toISODate() ?? "",
        toYmd: weekStart.plus({ days: 6 }).toISODate() ?? "",
        nowIso,
      })
    );
    const weekDays = weekLabels.map((label, index) => {
      const ymd = weekStart.plus({ days: index }).toISODate() ?? "";
      return { label, visited: weekVisitDates.has(ymd) };
    });
    const hearing = hearingQuery.error ? null : hearingQuery.data;
    const qualitative = [
      goalLabel(hearing?.primary_goal),
      goalLabel(hearing?.secondary_goal),
      goalLabel(hearing?.tertiary_goal),
    ].filter((label, index, list): label is string => Boolean(label) && list.indexOf(label) === index);
    const focusAreas = Array.isArray(hearing?.focus_areas)
      ? (hearing.focus_areas as unknown[]).map((area) => String(area).trim()).filter(Boolean)
      : [];
    const weightCurrent = positive(hearing?.current_weight_kg);
    const weightTarget = positive(hearing?.target_weight_kg);
    const fatCurrent = positive(hearing?.current_body_fat_pct);
    const fatTarget = positive(hearing?.target_body_fat_pct);
    const waistCurrent = positive(hearing?.current_waist_cm);
    const waistTarget = positive(hearing?.target_waist_cm);

    return json({
      monthKey,
      monthLabel: `${now.month}月`,
      storeName: storeQuery.error ? null : (storeQuery.data?.name ?? null),
      planLabel: membershipPlanLabel(parseMembershipPlan(member.membership_plan)),
      visitCount,
      visitGoal: Object.prototype.hasOwnProperty.call(member, "lab_visit_goal") ? visitGoalOf(member.lab_visit_goal) : null,
      visitGoalAvailable: Object.prototype.hasOwnProperty.call(member, "lab_visit_goal"),
      weekDays,
      totalMinutes: sumAttendedSessionMinutes(reservations, monthKey, nowIso),
      exerciseCount: records.filter((record) => record.trainedThisMonth).length,
      personalBestCount: records.filter((record) => record.updatedThisMonth).length,
      records,
      parts: summarizeLabParts(notes, nowIso),
      partDetails: summarizeLabPartDetails(notes, nowIso),
      insight: buildLabInsight(records, visitCount),
      goals: {
        qualitative,
        focusAreas,
        weight: weightTarget != null ? { current: weightCurrent, target: weightTarget } : null,
        bodyFat: fatTarget != null ? { current: fatCurrent, target: fatTarget } : null,
        waist: waistTarget != null ? { current: waistCurrent, target: waistTarget } : null,
      },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: "集計に失敗しました", detail: message }, 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const memberId = getMemberIdFromCookie();
    if (!memberId) return json({ error: "未ログイン" }, 401);

    const body = (await request.json().catch(() => null)) as { visit_goal?: unknown } | null;
    const raw = body?.visit_goal;
    const visitGoal = raw === null ? null : visitGoalOf(raw);
    if (raw !== null && visitGoal == null) return json({ error: "1〜31の整数で入れてください" }, 400);

    const supabase = createSupabaseServiceClient();
    const memberQuery = await (supabase as any)
      .from("members")
      .select("member_code")
      .eq("id", memberId)
      .maybeSingle();
    if (memberQuery.error) return json({ error: "会員の取得に失敗しました" }, 500);
    const member = memberQuery.data as { member_code?: string | null } | null;
    if (!member || !isMemberLabPreview(member.member_code)) return json({ error: "対象外" }, 404);

    const updated = await (supabase as any)
      .from("members")
      .update({ lab_visit_goal: visitGoal })
      .eq("id", memberId);
    if (updated.error && /lab_visit_goal/i.test(String(updated.error.message ?? ""))) {
      return json({ error: "この端末には残しました。アカウントの列がまだないため、アカウントには保存できていません" }, 503);
    }
    if (updated.error) return json({ error: "保存に失敗しました" }, 500);
    return json({ visitGoal });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: "保存に失敗しました", detail: message }, 500);
  }
}
