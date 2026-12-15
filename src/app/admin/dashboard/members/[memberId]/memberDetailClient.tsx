"use client";

import { MemberBodyPhotoSection } from "@/components/karte/MemberBodyPhotoSection";
import { MemberBookingHabits } from "@/components/karte/MemberBookingHabits";
import { MemberReservationHistory } from "@/components/karte/MemberReservationHistory";
import { MemberGoalHearingSection, splitGoalHearingNotes } from "@/components/karte/MemberGoalHearingSection";
import { MemberGoalPhotoSection } from "@/components/karte/MemberGoalPhotoSection";
import { MemberYearReviewSection } from "@/components/karte/MemberYearReviewSection";
import { isYearReviewKarteContent } from "@/lib/yearReview2027";
import { MemberNutritionTargetSection } from "@/components/karte/MemberNutritionTargetSection";
import { WeightLogPanel } from "@/components/member/WeightLogPanel";
import { isMemberWeightLogEnabled } from "@/lib/memberWeightLogRollout";
import { isMemberMealPersonalEnabled } from "@/lib/memberMealPersonalRollout";
import { MealPersonalPanel } from "@/components/member/MealPersonalPanel";
import {
  WeightProgressPanel,
  type WeightProgressPanelData,
} from "@/components/weight-progress/WeightProgressPanel";
import { ReferrerMemberPicker, type ReferrerChoice } from "@/components/admin/ReferrerMemberPicker";
import { BookingStopGlanceMark } from "@/components/karte/BookingStopGlanceMark";
import { MemberBookingPlanSection } from "@/components/karte/MemberBookingPlanSection";
import { bookingStopGlanceLabel, summarizeBookingStopCounts, type BookingStopGlance } from "@/lib/booking/bookingStopGlance";
import { MemberCoachingPanel } from "@/components/karte/MemberCoachingPanel";
import { changeLogMark, consumedCancelMark, reservationMarkClass, RESERVATION_MARK_LABEL } from "@/lib/reservationAppearance";
import { countAttendedVisits } from "@/lib/attendedVisit";
import type { MembershipPlan } from "@/lib/memberPlans";
import {
  formatPreSessionSurveyDetailLines,
  formatPreSessionSurveySummary,
  type PreSessionSurveyForKarte,
} from "@/lib/preSessionSurveyDisplay";
import {
  formatSurveyDetailLines,
  formatSurveySummary,
  type SessionSurveyForKarte,
} from "@/lib/sessionSurveyDisplay";
import {
  formatHiatusPeriod,
  formatWithdrawnAt,
  MEMBERSHIP_STATUS_OPTIONS,
  membershipStatusBadgeClass,
  membershipStatusButtonClass,
  membershipStatusLabel,
  resolveMembershipStatus,
  type MembershipStatus,
} from "@/lib/memberMembershipStatus";
import {
  campaignNeedsReferrer,
  ENROLLMENT_CAMPAIGN_OTHER,
  ENROLLMENT_CAMPAIGN_PRESETS,
  formatEnrollmentCampaign,
  formatEnrollmentFee,
  formatJoinedAt,
  formatMinCommitmentMonths,
  formatTenureFromYmd,
  isPresetCampaign,
  MIN_COMMITMENT_MONTH_OPTIONS,
  provisionalContractSourceLabel,
  resolveProvisionalContractDate,
} from "@/lib/memberEnrollment";
import {
  createKarteRepOptions,
  createKarteSecondOptions,
  createKarteWeightOptions,
  formatKarteExerciseName,
  formatKarteSetLine,
  isKarteDurationExercise,
  KARTE_EXERCISE_CATALOG,
  KARTE_TRAINING_PARTS,
  type MenuItem,
} from "@/lib/karteSession";
import { parseKarteSessionTraining } from "@/lib/karteTrainingParse";
import { DateTime } from "luxon";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Children, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  isLowBookingMotivationNeed,
  lowBookingMotivationBannerText,
} from "@/lib/lowBookingMotivation";

const TZ = "Asia/Tokyo";

function karteNoteHasPart(content: string, part: string, id: string, date: string): boolean {
  const parsed = parseKarteSessionTraining(content, { id, log_date: date });
  if (parsed?.parts.includes(part)) return true;
  const m = String(content ?? "").match(/部位\s*[:：]\s*(.+)/);
  if (!m) return false;
  return m[1].split(/[\/／,、]/).some((x) => x.trim() === part);
}

function surveyRateBadgeClass(rate: number | null): string {
  const base = "rounded-full px-3 py-1 text-xs font-semibold border";
  if (rate != null && rate >= 70) return `${base} border-emerald-200 bg-emerald-50 text-emerald-800`;
  if (rate != null && rate >= 40) return `${base} border-amber-200 bg-amber-50 text-amber-800`;
  return `${base} border-red-200 bg-red-50 text-red-800`;
}

function KarteSwipePager({
  labels,
  children,
}: {
  labels: string[];
  children: ReactNode;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [index, setIndex] = useState(0);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const slides = Children.toArray(children);

  const measure = useCallback((i: number) => {
    const el = slideRefs.current[i];
    if (el) setHeight(el.scrollHeight);
  }, []);

  useEffect(() => {
    measure(index);
    const el = slideRefs.current[index];
    if (!el) return;
    const ro = new ResizeObserver(() => measure(index));
    ro.observe(el);
    return () => ro.disconnect();
  }, [index, measure]);

  function currentIndex() {
    const el = scrollerRef.current;
    if (!el || el.clientWidth <= 0) return 0;
    return Math.max(0, Math.min(slides.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
  }

  function goTo(i: number) {
    const el = scrollerRef.current;
    if (!el) return;
    const dest = slideRefs.current[i];
    if (dest) {
      const nextH = dest.scrollHeight;
      if (!height || nextH > height) setHeight(nextH);
    }
    setIndex(i);
    const left = i * el.clientWidth;
    requestAnimationFrame(() => {
      el.scrollTo({ left, behavior: "smooth" });
    });
  }

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let timer = 0;
    const onScroll = () => {
      const next = currentIndex();
      setIndex(next);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => measure(next), 120);
    };
    const onScrollEnd = () => measure(currentIndex());
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("scrollend", onScrollEnd);
    return () => {
      el.removeEventListener("scroll", onScroll);
      el.removeEventListener("scrollend", onScrollEnd);
      window.clearTimeout(timer);
    };
  }, [measure, slides.length]);

  return (
    <div className="space-y-3">
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {labels.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => goTo(i)}
            className={[
              "flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
              i === index ? "bg-white text-slate-900 shadow-sm" : "text-slate-600",
            ].join(" ")}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        ref={scrollerRef}
        className="flex w-full min-w-0 items-start snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain touch-pan-x [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        style={{ height }}
      >
        {slides.map((slide, i) => (
          <div
            key={labels[i] ?? i}
            ref={(node) => {
              slideRefs.current[i] = node;
            }}
            className="min-w-0 shrink-0 snap-start self-start overflow-hidden"
            style={{ flex: "0 0 100%" }}
          >
            {slide}
          </div>
        ))}
      </div>
    </div>
  );
}

type ReservationRow = {
  id: string;
  store_id: string;
  store_name?: string;
  trainer_id: string | null;
  trainer_name?: string;
  member_id: string;
  member_code?: string;
  start_at: string;
  end_at: string;
  status: string;
  created_at: string;
};

type ChangeLogRow = {
  id: string;
  summary: string;
  action: string;
  created_at: string;
  before_start_at?: string | null;
};

type ClientNoteRow = {
  id: string;
  member_id: string;
  store_id: string;
  store_name?: string;
  trainer_id: string;
  trainer_name?: string;
  date: string; // YYYY-MM-DD
  content: string;
  note_kind?: string | null;
  created_at: string;
};

type StoreRow = { id: string; name: string };
type TrainerRow = { id: string; display_name: string };

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path, { cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any)?.error ?? "取得に失敗しました");
  return json as T;
}

async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any)?.error ?? "保存に失敗しました");
  return json as T;
}

function withBillingNote(base: string, billing?: { summary?: string | null } | null): string {
  const summary = billing?.summary?.trim();
  return summary ? `${base}。${summary}` : base;
}

async function apiPatch<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any)?.error ?? "更新に失敗しました");
  return json as T;
}

export function MemberDetailClient({
  memberId,
  member,
}: {
  memberId: string;
  member: {
    id: string;
    member_code: string;
    name: string;
    email: string | null;
    is_active: boolean;
    membership_status?: MembershipStatus | null;
    withdrawn_at?: string | null;
    withdrawn_trainer_id?: string | null;
    withdrawn_trainer_name?: string | null;
    hiatus_start_at?: string | null;
    hiatus_end_at?: string | null;
    joined_at?: string | null;
    created_at?: string | null;
    line_followed_at?: string | null;
    min_commitment_months?: number | null;
    has_enrollment_fee?: boolean | null;
    enrollment_campaign?: string | null;
    referrer_member_id?: string | null;
    referrer_member_code?: string | null;
    referrer_member_name?: string | null;
    has_changing_clothes_plan?: boolean | null;
    has_meal_personal?: boolean | null;
    membership_plan?: MembershipPlan | null;
    bonus_ticket_koma?: number;
    booking_stop_proposed?: boolean;
    line_user_id: string | null;
    line_channel_key?: string | null;
    line_channel_label?: string | null;
    trainer_visibility_pass_active?: boolean;
    trainer_visibility_pass_status?: string;
    trainer_visibility_pass_email?: string | null;
    trainer_visibility_pass_period_end?: string | null;
    trainer_visibility_stripe_customer_id?: string | null;
    trainer_visibility_stripe_subscription_id?: string | null;
    meal_personal_full_enabled?: boolean;
    meal_personal_pass_status?: string;
    meal_personal_pass_period_end?: string | null;
    meal_personal_stripe_customer_id?: string | null;
    meal_personal_stripe_subscription_id?: string | null;
  };
}) {
  const router = useRouter();
  const month = useMemo(() => DateTime.now().setZone(TZ).toFormat("yyyy-MM"), []);
  const lastMonth = useMemo(
    () => DateTime.fromISO(`${month}-01`, { zone: TZ }).minus({ months: 1 }).toFormat("yyyy-MM"),
    [month]
  );
  const monthLabel = useMemo(() => DateTime.now().setZone(TZ).setLocale("ja").toFormat("M月"), []);
  const todayYmd = useMemo(() => DateTime.now().setZone(TZ).toISODate()!, []);
  const [stopGlance, setStopGlance] = useState<BookingStopGlance>({
    proposed: Boolean(member.booking_stop_proposed),
    blockedDates: [],
  });
  const onStopGlanceChange = useCallback((glance: BookingStopGlance) => {
    setStopGlance(glance);
  }, []);
  const [membershipStatus, setMembershipStatus] = useState<MembershipStatus>(() =>
    resolveMembershipStatus(member.membership_status, member.is_active)
  );
  const [withdrawnAt, setWithdrawnAt] = useState(member.withdrawn_at ?? todayYmd);
  const [withdrawnTrainerId, setWithdrawnTrainerId] = useState(member.withdrawn_trainer_id ?? "");
  const [withdrawnTrainerName, setWithdrawnTrainerName] = useState(member.withdrawn_trainer_name ?? "");
  const [withdrawFormOpen, setWithdrawFormOpen] = useState(false);
  const [hiatusStartAt, setHiatusStartAt] = useState(member.hiatus_start_at ?? todayYmd);
  const [hiatusEndAt, setHiatusEndAt] = useState(member.hiatus_end_at ?? todayYmd);
  const [hiatusFormOpen, setHiatusFormOpen] = useState(false);
  const provisionalContract = useMemo(
    () =>
      resolveProvisionalContractDate({
        joinedAt: member.joined_at,
        lineFollowedAt: member.line_followed_at,
        createdAt: member.created_at,
      }),
    [member.joined_at, member.line_followed_at, member.created_at]
  );
  const [joinedAt, setJoinedAt] = useState(provisionalContract.ymd);
  const [contractDateConfirmed, setContractDateConfirmed] = useState(Boolean(member.joined_at));
  const provisionalContractLabel =
    !contractDateConfirmed && joinedAt && joinedAt === provisionalContract.ymd
      ? provisionalContractSourceLabel(provisionalContract.source)
      : null;
  const [minCommitment, setMinCommitment] = useState(
    member.min_commitment_months != null && member.min_commitment_months > 0
      ? String(member.min_commitment_months)
      : ""
  );
  const [hasEnrollmentFee, setHasEnrollmentFee] = useState<boolean | null>(
    typeof member.has_enrollment_fee === "boolean" ? member.has_enrollment_fee : null
  );
  const [campaignPreset, setCampaignPreset] = useState(() => {
    const c = String(member.enrollment_campaign ?? "").trim();
    if (!c) return "";
    return isPresetCampaign(c) ? c : ENROLLMENT_CAMPAIGN_OTHER;
  });
  const [campaignOther, setCampaignOther] = useState(() => {
    const c = String(member.enrollment_campaign ?? "").trim();
    return c && !isPresetCampaign(c) ? c : "";
  });
  const [referrer, setReferrer] = useState<ReferrerChoice | null>(() =>
    member.referrer_member_id
      ? {
          id: member.referrer_member_id,
          member_code: member.referrer_member_code ?? "",
          name: member.referrer_member_name ?? "",
        }
      : null
  );
  const [hasChangingClothes, setHasChangingClothes] = useState<boolean | null>(
    typeof member.has_changing_clothes_plan === "boolean" ? member.has_changing_clothes_plan : null
  );
  const [hasMealPersonalOption, setHasMealPersonalOption] = useState<boolean | null>(
    typeof member.has_meal_personal === "boolean" ? member.has_meal_personal : null
  );
  const [enrollmentSaving, setEnrollmentSaving] = useState(false);
  const [enrollmentMsg, setEnrollmentMsg] = useState<string | null>(null);
  const [withdrawTrainers, setWithdrawTrainers] = useState<TrainerRow[]>([]);
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [rows, setRows] = useState<ReservationRow[] | null>(null);
  const [lastRows, setLastRows] = useState<ReservationRow[] | null>(null);
  const [changeLogs, setChangeLogs] = useState<ChangeLogRow[]>([]);
  const [notes, setNotes] = useState<ClientNoteRow[] | null>(null);
  const [kartePartFilter, setKartePartFilter] = useState<string | null>(null);
  const [weightProgress, setWeightProgress] = useState<WeightProgressPanelData | null>(null);
  const [weightProgressLoading, setWeightProgressLoading] = useState(true);
  const [weightProgressError, setWeightProgressError] = useState<string | null>(null);
  const weightAiRefreshTried = useRef(false);
  const [surveyByDate, setSurveyByDate] = useState<Record<string, SessionSurveyForKarte>>({});
  const [latestSurvey, setLatestSurvey] = useState<SessionSurveyForKarte | null>(null);
  const [surveyStats, setSurveyStats] = useState<{
    invite_count: number;
    response_count: number;
    response_rate: number | null;
  }>({ invite_count: 0, response_count: 0, response_rate: null });
  const [preSessionByDate, setPreSessionByDate] = useState<Record<string, PreSessionSurveyForKarte>>({});
  const [latestPreSession, setLatestPreSession] = useState<PreSessionSurveyForKarte | null>(null);
  const [preSessionStats, setPreSessionStats] = useState<{
    invite_count: number;
    response_count: number;
    response_rate: number | null;
  }>({ invite_count: 0, response_count: 0, response_rate: null });
  const [preSessionInviteByDate, setPreSessionInviteByDate] = useState<Record<string, true>>({});
  const [inviteByDate, setInviteByDate] = useState<Record<string, true>>({});
  const [err, setErr] = useState<string | null>(null);
  const [email, setEmail] = useState(member.email ?? "");
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailMsg, setEmailMsg] = useState<string | null>(null);

  // 本日のカルテ入力
  const [stores, setStores] = useState<StoreRow[] | null>(null);
  const [trainers, setTrainers] = useState<TrainerRow[] | null>(null);
  /** 確認画面: 当日シフトに入っているトレーナー（優先表示） */
  const [shiftTrainerOptions, setShiftTrainerOptions] = useState<TrainerRow[]>([]);
  const [shiftFetchDone, setShiftFetchDone] = useState(false);
  /** 確認画面: シフト・店舗APIとも空のときだけ /api/trainers から同店舗を補完（undefined=未試行） */
  const [allTrainersFallback, setAllTrainersFallback] = useState<TrainerRow[] | undefined>(undefined);
  const [storeId, setStoreId] = useState<string>("");
  const [trainerId, setTrainerId] = useState<string>("");
  const [noteDate, setNoteDate] = useState<string>(todayYmd);

  const [bodyWeightKg, setBodyWeightKg] = useState("");
  const [bodyFatPct, setBodyFatPct] = useState("");
  const [condition, setCondition] = useState<string>("");

  const [trainingParts, setTrainingParts] = useState<string[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [stretch, setStretch] = useState<string>("あり");
  const [stretchDetail, setStretchDetail] = useState("");
  const [trainingConcept, setTrainingConcept] = useState("");

  const [goodPoint, setGoodPoint] = useState("");
  const [improvePoint, setImprovePoint] = useState("");
  const [painLevel, setPainLevel] = useState<string>("なし");
  const [communication, setCommunication] = useState("");

  const [noteSaving, setNoteSaving] = useState(false);
  const [noteMsg, setNoteMsg] = useState<string | null>(null);

  // ステップ式（店舗/担当確認→入力）
  const [karteStep, setKarteStep] = useState<"idle" | "confirm" | "edit">("idle");
  const [confirmErr, setConfirmErr] = useState<string | null>(null);
  const [suggestedReservationId, setSuggestedReservationId] = useState<string | null>(null);

  useEffect(() => {
    // SSR/キャッシュ差分で email が空になることがあるので、画面表示時に必ず最新を取り直す
    apiGet<{ member: { email: string | null } }>(`/api/admin/members/${encodeURIComponent(memberId)}/get`)
      .then((d) => {
        const next = d.member?.email ?? "";
        setEmail((cur) => {
          // ユーザーが既に入力し始めている場合は上書きしない
          if (cur.trim().length > 0) return cur;
          return next;
        });
      })
      .catch(() => {
        // 取得失敗は致命ではない（手入力で救える）
      });
  }, [memberId]);

  useEffect(() => {
    fetch("/api/trainers", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { trainers?: { id: string; name: string; store_name?: string }[] }) => {
        const list = (data.trainers ?? [])
          .map((t) => ({
            id: t.id,
            display_name: [t.name, t.store_name].filter(Boolean).join(" / ") || t.name,
          }))
          .sort((a, b) => a.display_name.localeCompare(b.display_name, "ja"));
        setWithdrawTrainers(list);
      })
      .catch(() => setWithdrawTrainers([]));
  }, []);

  useEffect(() => {
    apiGet<{ stores: StoreRow[] }>("/api/booking-v2/stores")
      .then((d) => setStores(d.stores ?? []))
      .catch(() => setStores([]));
  }, []);

  useEffect(() => {
    if (!stores || stores.length === 0) return;
    if (!storeId) setStoreId(stores[0].id);
  }, [stores, storeId]);

  useEffect(() => {
    if (!storeId) return;
    apiGet<{ trainers: TrainerRow[] }>(`/api/booking-v2/trainers?store_id=${encodeURIComponent(storeId)}`)
      .then((d) => setTrainers(d.trainers ?? []))
      .catch(() => setTrainers([]));
  }, [storeId]);

  useEffect(() => {
    if (karteStep !== "confirm") {
      setShiftTrainerOptions([]);
      setShiftFetchDone(false);
      setAllTrainersFallback(undefined);
    }
  }, [karteStep]);

  useEffect(() => {
    if (karteStep !== "confirm" || !storeId || !noteDate) return;
    setShiftFetchDone(false);
    setAllTrainersFallback(undefined);
    let cancelled = false;
    apiGet<{ shifts: { trainer_id: string; trainer_name: string }[] }>(
      `/api/admin/shifts/by-store-date?store_id=${encodeURIComponent(storeId)}&date=${encodeURIComponent(noteDate)}`
    )
      .then((d) => {
        if (cancelled) return;
        const seen = new Set<string>();
        const list: TrainerRow[] = [];
        for (const s of d.shifts ?? []) {
          const id = String(s.trainer_id ?? "").trim();
          if (!id || seen.has(id)) continue;
          seen.add(id);
          list.push({
            id,
            display_name: String(s.trainer_name ?? "").trim() || "（名前なし）",
          });
        }
        list.sort((a, b) => a.display_name.localeCompare(b.display_name, "ja"));
        setShiftTrainerOptions(list);
      })
      .catch(() => {
        if (!cancelled) setShiftTrainerOptions([]);
      })
      .finally(() => {
        if (!cancelled) setShiftFetchDone(true);
      });
    return () => {
      cancelled = true;
    };
  }, [karteStep, storeId, noteDate]);

  useEffect(() => {
    if (karteStep !== "confirm" || !storeId) return;
    if (!shiftFetchDone) return;
    if (trainers === null) return;
    if (shiftTrainerOptions.length > 0 || trainers.length > 0) {
      if (allTrainersFallback !== undefined) setAllTrainersFallback(undefined);
      return;
    }
    if (allTrainersFallback !== undefined) return;
    let cancelled = false;
    fetch("/api/trainers", { cache: "no-store" })
      .then((r) => r.json())
      .then((data: { trainers?: { id: string; name: string; store_id: string }[] }) => {
        if (cancelled) return;
        const list = (data.trainers ?? [])
          .filter((t) => String(t.store_id) === storeId)
          .map((t) => ({ id: t.id, display_name: t.name }))
          .sort((a, b) => a.display_name.localeCompare(b.display_name, "ja"));
        setAllTrainersFallback(list);
      })
      .catch(() => {
        if (!cancelled) setAllTrainersFallback([]);
      });
    return () => {
      cancelled = true;
    };
  }, [karteStep, storeId, shiftFetchDone, trainers, shiftTrainerOptions, allTrainersFallback]);

  const confirmTrainerOptions = useMemo(() => {
    if (shiftTrainerOptions.length > 0) return shiftTrainerOptions;
    if (trainers && trainers.length > 0) return trainers;
    return allTrainersFallback ?? [];
  }, [shiftTrainerOptions, trainers, allTrainersFallback]);

  useEffect(() => {
    if (karteStep !== "confirm") return;
    const opts = confirmTrainerOptions;
    if (opts.length === 0) return;
    if (!trainerId || !opts.some((t) => t.id === trainerId)) {
      setTrainerId(opts[0].id);
    }
  }, [karteStep, confirmTrainerOptions, trainerId]);

  useEffect(() => {
    if (karteStep === "confirm") return;
    if (!trainers || trainers.length === 0) return;
    if (!trainerId) setTrainerId(trainers[0].id);
  }, [trainers, trainerId, karteStep]);

  useEffect(() => {
    setErr(null);
    setLastRows(null);
    apiGet<{ reservations: ReservationRow[] }>(
      `/api/booking-v2/reservations?member_id=${encodeURIComponent(memberId)}&month=${encodeURIComponent(month)}`
    )
      .then((d) => setRows(d.reservations ?? []))
      .catch((e: any) => {
        setErr(String(e?.message ?? "取得に失敗しました"));
        setRows([]);
      });
    apiGet<{ reservations: ReservationRow[] }>(
      `/api/booking-v2/reservations?member_id=${encodeURIComponent(memberId)}&month=${encodeURIComponent(lastMonth)}`
    )
      .then((d) => setLastRows(d.reservations ?? []))
      .catch((e: any) => {
        setErr(String(e?.message ?? "取得に失敗しました"));
        setLastRows(null);
      });
    apiGet<{ logs: ChangeLogRow[] }>(
      `/api/admin/reservation-change-logs?member_id=${encodeURIComponent(memberId)}`
    )
      .then((d) => setChangeLogs(d.logs ?? []))
      .catch(() => setChangeLogs([]));
  }, [memberId, month, lastMonth]);

  const refreshNotes = async () => {
    const d = await apiGet<{
      notes: ClientNoteRow[];
      survey_by_date?: Record<string, SessionSurveyForKarte>;
      latest_survey?: SessionSurveyForKarte | null;
      survey_stats?: { invite_count: number; response_count: number; response_rate: number | null };
      invite_by_date?: Record<string, true>;
      pre_session_by_date?: Record<string, PreSessionSurveyForKarte>;
      latest_pre_session?: PreSessionSurveyForKarte | null;
      pre_session_stats?: { invite_count: number; response_count: number; response_rate: number | null };
      pre_session_invite_by_date?: Record<string, true>;
    }>(`/api/client-notes?member_id=${encodeURIComponent(memberId)}&include_survey=1`);
    setNotes(d.notes ?? []);
    setSurveyByDate(d.survey_by_date ?? {});
    setLatestSurvey(d.latest_survey ?? null);
    setSurveyStats(d.survey_stats ?? { invite_count: 0, response_count: 0, response_rate: null });
    setInviteByDate(d.invite_by_date ?? {});
    setPreSessionByDate(d.pre_session_by_date ?? {});
    setLatestPreSession(d.latest_pre_session ?? null);
    setPreSessionStats(d.pre_session_stats ?? { invite_count: 0, response_count: 0, response_rate: null });
    setPreSessionInviteByDate(d.pre_session_invite_by_date ?? {});
  };

  const refreshWeightProgress = async () => {
    setWeightProgressLoading(true);
    setWeightProgressError(null);
    try {
      const d = await apiGet<WeightProgressPanelData>(
        `/api/admin/members/${encodeURIComponent(memberId)}/weight-progress`
      );
      setWeightProgress(d);
    } catch (e: any) {
      setWeightProgress(null);
      setWeightProgressError(String(e?.message ?? "重量進捗の取得に失敗しました"));
    } finally {
      setWeightProgressLoading(false);
    }
  };

  useEffect(() => {
    weightAiRefreshTried.current = false;
    refreshNotes().catch(() => setNotes([]));
    refreshWeightProgress().catch(() => undefined);
  }, [memberId]);

  // AIコメント未生成なら生成APIを待ってから再取得
  useEffect(() => {
    const status = weightProgress?.aiCommentStatus;
    if (!status || status === "ready") return;
    if (weightAiRefreshTried.current) return;
    weightAiRefreshTried.current = true;
    let cancelled = false;
    (async () => {
      try {
        await fetch(`/api/admin/members/${encodeURIComponent(memberId)}/weight-progress/refresh`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
        });
        if (cancelled) return;
        await refreshWeightProgress();
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [memberId, weightProgress?.aiCommentStatus]);

  const parts = KARTE_TRAINING_PARTS;
  const exerciseCatalog = KARTE_EXERCISE_CATALOG;

  const togglePart = (id: string) => {
    setTrainingParts((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };

  const monthSessionCount = useMemo(() => {
    const list = (rows ?? []).filter((r) => String(r.status ?? "") !== "cancelled");
    return list.length;
  }, [rows]);
  const monthVisitCount = useMemo(() => {
    if (rows === null || notes === null) return null;
    return countAttendedVisits({
      reservations: rows,
      notes,
      monthKey: month,
      nowIso: DateTime.now().setZone(TZ).toISO() ?? new Date().toISOString(),
    });
  }, [rows, notes, month]);
  const lastMonthVisitCount = useMemo(() => {
    if (lastRows === null || notes === null) return null;
    return countAttendedVisits({
      reservations: lastRows,
      notes,
      monthKey: lastMonth,
      nowIso: DateTime.now().setZone(TZ).toISO() ?? new Date().toISOString(),
    });
  }, [lastRows, notes, lastMonth]);
  const stopCounts = useMemo(
    () =>
      summarizeBookingStopCounts({
        reservations: [...(lastRows ?? []), ...(rows ?? [])],
        todayYmd,
      }),
    [lastRows, rows, todayYmd]
  );
  const stopGlanceLabel = bookingStopGlanceLabel({
    ...stopGlance,
    todayYmd,
    lastMonthVisits: lastRows === null ? null : stopCounts.lastMonthVisits,
    firstWeekKoma: rows === null ? null : stopCounts.firstWeekKoma,
  });

  const { hearingNotes, sessionNotes: notesExceptHearing } = useMemo(() => splitGoalHearingNotes(notes), [notes]);
  const yearReviewNotes = useMemo(
    () => notesExceptHearing.filter((n) => isYearReviewKarteContent(n.content)),
    [notesExceptHearing]
  );
  const sessionNotes = useMemo(
    () => notesExceptHearing.filter((n) => !isYearReviewKarteContent(n.content)),
    [notesExceptHearing]
  );
  const filteredSessionNotes = useMemo(() => {
    if (!kartePartFilter) return sessionNotes;
    return sessionNotes.filter((n) => karteNoteHasPart(n.content, kartePartFilter, n.id, n.date));
  }, [sessionNotes, kartePartFilter]);

  const reservationsForToday = useMemo(() => {
    const ymd = noteDate || todayYmd;
    const list = (rows ?? []).filter((r) => DateTime.fromISO(r.start_at).setZone(TZ).toISODate() === ymd);
    return list.sort((a, b) => DateTime.fromISO(a.start_at).toMillis() - DateTime.fromISO(b.start_at).toMillis());
  }, [rows, noteDate, todayYmd]);

  const startKarteFlow = () => {
    setConfirmErr(null);
    // 1) 同日の予約があればそれを提案
    const first = reservationsForToday[0];
    if (first) {
      setSuggestedReservationId(first.id);
      setStoreId(first.store_id);
      // trainer_id が null の予約もあるので、シフト/一覧から選び直させる
      if (first.trainer_id) setTrainerId(first.trainer_id);
      else setTrainerId("");
    } else {
      setSuggestedReservationId(null);
    }
    setKarteStep("confirm");
  };

  const goToEdit = () => {
    if (!storeId) return setConfirmErr("店舗を選択してください");
    if (!trainerId) return setConfirmErr("担当トレーナーを選択してください");
    setConfirmErr(null);
    setKarteStep("edit");
  };

  const addMenuItem = (exercise: string) => {
    const id = `${Date.now()}_${Math.random().toString(16).slice(2)}`;
    const isCustom = exercise === "その他";
    setMenuItems((cur) => [
      ...cur,
      { id, exercise: isCustom ? "" : exercise, sets: [{ reps: "", weight: "" }], isCustom },
    ]);
  };

  const repOptions = useMemo(() => createKarteRepOptions(), []);
  const secondOptions = useMemo(() => createKarteSecondOptions(), []);
  const weightOptions = useMemo(() => createKarteWeightOptions(), []);

  const appendSet = (itemId: string) => {
    setMenuItems((cur) =>
      cur.map((x) => (x.id !== itemId ? x : { ...x, sets: [...x.sets, { reps: "", weight: "" }] }))
    );
  };

  const copyLastSet = (itemId: string) => {
    setMenuItems((cur) =>
      cur.map((x) => {
        if (x.id !== itemId) return x;
        const last = x.sets[x.sets.length - 1] ?? { reps: "", weight: "" };
        return { ...x, sets: [...x.sets, { reps: last.reps, weight: last.weight }] };
      })
    );
  };

  const removeSetAt = (itemId: string, idx: number) => {
    setMenuItems((cur) =>
      cur.map((x) => {
        if (x.id !== itemId) return x;
        if (x.sets.length <= 1) return x;
        const next = x.sets.filter((_, i) => i !== idx);
        return { ...x, sets: next.length ? next : x.sets };
      })
    );
  };

  const allExerciseOptions = useMemo(() => {
    const selected = trainingParts.length ? trainingParts : Object.keys(exerciseCatalog);
    const out: string[] = [];
    for (const p of selected) {
      for (const ex of exerciseCatalog[p] ?? []) out.push(ex);
    }
    return Array.from(new Set(out));
  }, [exerciseCatalog, trainingParts]);

  // 種目選択モーダル
  const [exercisePickerOpen, setExercisePickerOpen] = useState(false);
  const [exercisePickerQuery, setExercisePickerQuery] = useState("");
  const filteredExerciseOptions = useMemo(() => {
    const q = exercisePickerQuery.trim().toLowerCase();
    if (!q) return allExerciseOptions;
    return allExerciseOptions.filter((x) => x.toLowerCase().includes(q));
  }, [allExerciseOptions, exercisePickerQuery]);

  const buildContent = () => {
    const lines: string[] = [];
    lines.push("【基本情報】");
    lines.push(`会員ID: ${member.member_code || member.id}`);
    if (member.name) lines.push(`会員名: ${member.name}`);
    if (bodyWeightKg.trim() || bodyFatPct.trim()) {
      lines.push("");
      lines.push("【体組成】");
      if (bodyWeightKg.trim()) lines.push(`体重(kg): ${bodyWeightKg.trim()}`);
      if (bodyFatPct.trim()) lines.push(`体脂肪率(%): ${bodyFatPct.trim()}`);
    }
    if (condition.trim()) {
      lines.push("");
      lines.push("【今日の体調】");
      lines.push(condition.trim());
    }
    lines.push("");
    lines.push("【本日のトレーニング内容】");
    lines.push(`部位: ${trainingParts.length ? trainingParts.join(" / ") : "-"}`);
    lines.push("");
    lines.push("【本日のメニュー】");
    if (menuItems.length === 0) {
      lines.push("-");
    } else {
      for (const item of menuItems) {
        const exerciseName = formatKarteExerciseName(item);
        lines.push(`■ ${exerciseName}`);
        const sets = item.sets.filter((s) => s.reps.trim() || s.weight.trim());
        if (sets.length === 0) {
          lines.push("  -");
        } else {
          for (const s of sets) {
            lines.push(`  ${formatKarteSetLine(exerciseName, s)}`);
          }
        }
      }
    }
    lines.push("");
    lines.push("【ストレッチ】");
    lines.push(stretch);
    if (stretchDetail.trim()) lines.push(`ストレッチ内容: ${stretchDetail.trim()}`);
    if (trainingConcept.trim()) {
      lines.push("");
      lines.push("【トレーニングコンセプト】");
      lines.push(trainingConcept.trim());
    }
    lines.push("");
    lines.push("【トレーナーからのフィードバック】");
    if (goodPoint.trim()) lines.push(goodPoint.trim());
    if (improvePoint.trim()) {
      lines.push("");
      lines.push("【改善点】");
      lines.push(improvePoint.trim());
    }
    lines.push("");
    lines.push("【痛みや違和感】");
    lines.push(painLevel);
    if (communication.trim()) {
      lines.push("");
      lines.push("【会員とのコミュニケーション内容】");
      lines.push(communication.trim());
    }
    return lines.join("\n");
  };

  const buildLineMessage = () => {
    const storeName = (stores ?? []).find((s) => s.id === storeId)?.name ?? "";
    const trainerName = (trainers ?? []).find((t) => t.id === trainerId)?.display_name ?? "";
    const dateLabel = DateTime.fromISO(noteDate, { zone: TZ }).setLocale("ja").toFormat("yyyy年M月d日");

    const lines: string[] = [];
    const honor = member.name ? `${member.name}様` : `${member.member_code || member.id}様`;
    lines.push(honor);
    lines.push("");
    lines.push("本日もトレーニングお疲れさまでした！");
    lines.push("");
    if (trainerName) lines.push(`担当：${trainerName}`);
    lines.push(`実施日：${dateLabel}`);
    if (storeName) lines.push(`店舗：${storeName}店`);
    lines.push(`今月の来店回数：${monthVisitCount ?? monthSessionCount}回`);
    lines.push("");
    lines.push("【本日のトレーニング内容】");
    lines.push(`部位：${trainingParts.length ? trainingParts.join(" / ") : "-"}`);
    lines.push("");
    lines.push("【本日のメニュー】");
    if (menuItems.length === 0) {
      lines.push("・-");
    } else {
      for (const item of menuItems) {
        lines.push(`■ ${item.exercise}`);
        const sets = item.sets.filter((s) => s.reps.trim() || s.weight.trim());
        if (sets.length === 0) {
          lines.push("  -");
        } else {
          for (const s of sets) {
            const reps = s.reps.trim() ? `${s.reps.trim()}回` : "";
            const w = s.weight.trim() ? `${s.weight.trim()}kg` : "";
            lines.push(`  ${[w, reps].filter(Boolean).join("×") || "-"}`);
          }
        }
      }
    }
    lines.push("");
    lines.push("【ストレッチ】");
    lines.push(stretch);
    lines.push("");
    lines.push("【トレーナーからのフィードバック】");
    if (goodPoint.trim()) lines.push(goodPoint.trim());
    if (improvePoint.trim()) lines.push(improvePoint.trim());
    lines.push("");
    lines.push("※ご不明点や「この種目が難しかった」などあれば、いつでも気軽にLINEでご連絡ください！");
    if (storeName) lines.push(`\nAbody ${storeName}店`);
    return lines.join("\n");
  };

  const saveMembershipStatus = async (next: MembershipStatus) => {
    if (next === "withdrawn") {
      setWithdrawFormOpen(true);
      setHiatusFormOpen(false);
      setStatusMsg(null);
      if (!withdrawnAt) setWithdrawnAt(todayYmd);
      return;
    }
    if (next === "hiatus") {
      setHiatusFormOpen(true);
      setWithdrawFormOpen(false);
      setStatusMsg(null);
      if (!hiatusStartAt) setHiatusStartAt(todayYmd);
      if (!hiatusEndAt) setHiatusEndAt(todayYmd);
      return;
    }
    if (next === membershipStatus || statusSaving) return;

    setStatusSaving(true);
    setStatusMsg(null);
    setWithdrawFormOpen(false);
    setHiatusFormOpen(false);
    const prev = membershipStatus;
    setMembershipStatus(next);
    try {
      const res = await apiPatch<{
        member: {
          membership_status?: MembershipStatus;
          is_active?: boolean;
          withdrawn_at?: string | null;
          withdrawn_trainer_id?: string | null;
          withdrawn_trainer_name?: string | null;
          hiatus_start_at?: string | null;
          hiatus_end_at?: string | null;
        };
        membership_billing?: { summary?: string | null } | null;
      }>(`/api/admin/members/${encodeURIComponent(memberId)}`, { membership_status: next });
      const saved = resolveMembershipStatus(res.member?.membership_status, res.member?.is_active ?? next === "active");
      setMembershipStatus(saved);
      setWithdrawnAt(res.member?.withdrawn_at ?? todayYmd);
      setWithdrawnTrainerId(res.member?.withdrawn_trainer_id ?? "");
      setWithdrawnTrainerName(res.member?.withdrawn_trainer_name ?? "");
      setHiatusStartAt(res.member?.hiatus_start_at ?? todayYmd);
      setHiatusEndAt(res.member?.hiatus_end_at ?? todayYmd);
      setStatusMsg(withBillingNote(`${membershipStatusLabel(saved)}に更新しました`, res.membership_billing));
      router.refresh();
    } catch (e: any) {
      setMembershipStatus(prev);
      setStatusMsg(String(e?.message ?? "更新に失敗しました"));
    } finally {
      setStatusSaving(false);
    }
  };

  const confirmHiatus = async () => {
    if (!hiatusStartAt.trim()) {
      setStatusMsg("休会開始日を入力してください");
      return;
    }
    if (!hiatusEndAt.trim()) {
      setStatusMsg("休会終了日を入力してください");
      return;
    }
    if (hiatusStartAt > hiatusEndAt) {
      setStatusMsg("休会終了日は開始日以降にしてください");
      return;
    }
    if (statusSaving) return;

    setStatusSaving(true);
    setStatusMsg(null);
    const prevStatus = membershipStatus;
    const prevStart = member.hiatus_start_at ?? todayYmd;
    const prevEnd = member.hiatus_end_at ?? todayYmd;

    setMembershipStatus("hiatus");
    try {
      const res = await apiPatch<{
        member: {
          membership_status?: MembershipStatus;
          is_active?: boolean;
          hiatus_start_at?: string | null;
          hiatus_end_at?: string | null;
        };
        membership_billing?: { summary?: string | null } | null;
      }>(`/api/admin/members/${encodeURIComponent(memberId)}`, {
        membership_status: "hiatus",
        hiatus_start_at: hiatusStartAt,
        hiatus_end_at: hiatusEndAt,
      });
      const saved = resolveMembershipStatus(res.member?.membership_status, res.member?.is_active ?? true);
      setMembershipStatus(saved);
      setHiatusStartAt(res.member?.hiatus_start_at ?? hiatusStartAt);
      setHiatusEndAt(res.member?.hiatus_end_at ?? hiatusEndAt);
      setHiatusFormOpen(false);
      setStatusMsg(withBillingNote("休会期間を保存しました", res.membership_billing));
      router.refresh();
    } catch (e: any) {
      setMembershipStatus(prevStatus);
      setHiatusStartAt(prevStart);
      setHiatusEndAt(prevEnd);
      setStatusMsg(String(e?.message ?? "更新に失敗しました"));
    } finally {
      setStatusSaving(false);
    }
  };

  const confirmWithdrawal = async () => {
    if (!withdrawnAt.trim()) {
      setStatusMsg("退会日を入力してください");
      return;
    }
    if (!withdrawnTrainerId) {
      setStatusMsg("退会時担当トレーナーを選択してください");
      return;
    }
    if (statusSaving) return;

    setStatusSaving(true);
    setStatusMsg(null);
    const prevStatus = membershipStatus;
    const prevAt = member.withdrawn_at ?? todayYmd;
    const prevTrainerId = member.withdrawn_trainer_id ?? "";
    const prevTrainerName = member.withdrawn_trainer_name ?? "";

    setMembershipStatus("withdrawn");
    try {
      const res = await apiPatch<{
        member: {
          membership_status?: MembershipStatus;
          is_active?: boolean;
          withdrawn_at?: string | null;
          withdrawn_trainer_id?: string | null;
          withdrawn_trainer_name?: string | null;
        };
        membership_billing?: { summary?: string | null } | null;
      }>(`/api/admin/members/${encodeURIComponent(memberId)}`, {
        membership_status: "withdrawn",
        withdrawn_at: withdrawnAt,
        withdrawn_trainer_id: withdrawnTrainerId,
      });
      const saved = resolveMembershipStatus(res.member?.membership_status, false);
      setMembershipStatus(saved);
      setWithdrawnAt(res.member?.withdrawn_at ?? withdrawnAt);
      setWithdrawnTrainerId(res.member?.withdrawn_trainer_id ?? withdrawnTrainerId);
      setWithdrawnTrainerName(res.member?.withdrawn_trainer_name ?? "");
      setWithdrawFormOpen(false);
      setStatusMsg(withBillingNote("退会処理を保存しました", res.membership_billing));
      router.refresh();
    } catch (e: any) {
      setMembershipStatus(prevStatus);
      setWithdrawnAt(prevAt);
      setWithdrawnTrainerId(prevTrainerId);
      setWithdrawnTrainerName(prevTrainerName);
      setStatusMsg(String(e?.message ?? "更新に失敗しました"));
    } finally {
      setStatusSaving(false);
    }
  };

  const saveEnrollment = async () => {
    if (!joinedAt) {
      setEnrollmentMsg("入会日を入力してください");
      return;
    }
    if (hasEnrollmentFee == null) {
      setEnrollmentMsg("入会金のあり・なしを選んでください");
      return;
    }
    const campaign =
      campaignPreset === ENROLLMENT_CAMPAIGN_OTHER ? campaignOther.trim() : campaignPreset.trim();
    if (!campaign) {
      setEnrollmentMsg("入会キャンペーンを選んでください");
      return;
    }
    if (campaignNeedsReferrer(campaign) && !referrer) {
      setEnrollmentMsg("紹介者を選択してください");
      return;
    }
    if (hasChangingClothes == null) {
      setEnrollmentMsg("着替えプランのあり・なしを選んでください");
      return;
    }
    if (hasMealPersonalOption == null) {
      setEnrollmentMsg("食事パーソナルのあり・なしを選んでください");
      return;
    }
    if (enrollmentSaving) return;

    setEnrollmentSaving(true);
    setEnrollmentMsg(null);
    try {
      const res = await apiPatch<{
        member: {
          joined_at?: string | null;
          min_commitment_months?: number | null;
          has_enrollment_fee?: boolean | null;
          enrollment_campaign?: string | null;
          referrer_member_id?: string | null;
          has_changing_clothes_plan?: boolean | null;
          has_meal_personal?: boolean | null;
        };
      }>(`/api/admin/members/${encodeURIComponent(memberId)}`, {
        joined_at: joinedAt,
        min_commitment_months: minCommitment ? Number(minCommitment) : null,
        has_enrollment_fee: hasEnrollmentFee,
        enrollment_campaign: campaign,
        referrer_member_id: campaignNeedsReferrer(campaign) ? referrer?.id ?? null : null,
        has_changing_clothes_plan: hasChangingClothes,
        has_meal_personal: hasMealPersonalOption,
      });
      setJoinedAt(res.member?.joined_at ?? joinedAt);
      setContractDateConfirmed(true);
      setMinCommitment(
        res.member?.min_commitment_months != null && res.member.min_commitment_months > 0
          ? String(res.member.min_commitment_months)
          : minCommitment ? minCommitment : ""
      );
      if (typeof res.member?.has_enrollment_fee === "boolean") {
        setHasEnrollmentFee(res.member.has_enrollment_fee);
      }
      const savedCampaign = String(res.member?.enrollment_campaign ?? campaign).trim();
      if (isPresetCampaign(savedCampaign)) {
        setCampaignPreset(savedCampaign);
        setCampaignOther("");
      } else {
        setCampaignPreset(ENROLLMENT_CAMPAIGN_OTHER);
        setCampaignOther(savedCampaign);
      }
      if (!campaignNeedsReferrer(savedCampaign)) setReferrer(null);
      if (typeof res.member?.has_changing_clothes_plan === "boolean") {
        setHasChangingClothes(res.member.has_changing_clothes_plan);
      }
      if (typeof res.member?.has_meal_personal === "boolean") {
        setHasMealPersonalOption(res.member.has_meal_personal);
      }
      setEnrollmentMsg("入会情報を保存しました");
      router.refresh();
    } catch (e: any) {
      setEnrollmentMsg(String(e?.message ?? "更新に失敗しました"));
    } finally {
      setEnrollmentSaving(false);
    }
  };

  const saveTodayNote = async () => {
    setNoteMsg(null);
    if (!storeId) return setNoteMsg("店舗を選択してください");
    if (!trainerId) return setNoteMsg("担当トレーナーを選択してください");
    if (!noteDate) return setNoteMsg("日付を選択してください");
    const content = buildContent();
    if (!content.trim()) return setNoteMsg("内容を入力してください");

    setNoteSaving(true);
    try {
      const res = await apiPost<{
        line?: {
          karte?: { sent: boolean; channel?: string | null; source?: string };
          survey?: { sent: boolean };
        };
      }>("/api/client-notes", {
        member_id: memberId,
        store_id: storeId,
        trainer_id: trainerId,
        date: noteDate,
        content,
        line_message: buildLineMessage(),
        training_parts: trainingParts,
        training_condition: condition || null,
      });
      await refreshNotes();
      await refreshWeightProgress().catch(() => undefined);
      const karteLine = res.line?.karte;
      const surveyLine = res.line?.survey;
      if (!member.line_user_id) {
        setNoteMsg("保存しました（LINE未連携のため送信されません）");
      } else if (karteLine?.sent === false) {
        setNoteMsg("カルテは保存しましたが、LINE送信に失敗しました。会員のLINE連携チャネルをご確認ください。");
      } else if (karteLine?.sent) {
        const channel = karteLine.channel ? `（${karteLine.channel}）` : "";
        const surveyNote =
          surveyLine?.sent === false ? " アンケートのLINE送信はスキップまたは失敗しました。" : "";
        setNoteMsg(`保存しました。LINEでカルテ${surveyLine?.sent ? "とアンケート" : ""}を送信しました${channel}。${surveyNote}`);
      } else {
        setNoteMsg("保存しました");
      }
    } catch (e: any) {
      setNoteMsg(String(e?.message ?? "保存に失敗しました"));
    } finally {
      setNoteSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Link href="/admin/dashboard/members" prefetch={false} className="text-sm text-slate-600 underline">
        ← 一覧へ
      </Link>

      {err ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{err}</div> : null}

      {/* 会員基本情報 / プラン・予約制限 */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        {stopGlanceLabel ? (
          <div className="mb-3">
            <BookingStopGlanceMark label={stopGlanceLabel} prominent />
          </div>
        ) : null}
        <KarteSwipePager labels={["会員情報", "プラン・予約制限"]}>
          <div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-base font-bold text-slate-900">{member.member_code || member.id}</div>
              <div className="pt-1 text-sm text-slate-700">{member.name || ""}</div>
              <div className="pt-2">
                <span className={membershipStatusBadgeClass(membershipStatus)}>
                  {membershipStatusLabel(membershipStatus)}
                </span>
              </div>
              <div className="pt-2 text-sm font-semibold text-slate-900">
                今月の来店 {monthVisitCount == null ? "…" : `${monthVisitCount}回`}
                <span className="ml-2 text-xs font-medium text-slate-500">
                  先月 {lastMonthVisitCount == null ? "…" : `${lastMonthVisitCount}回`}
                </span>
              </div>
              {membershipStatus === "active" && monthVisitCount != null && isLowBookingMotivationNeed(monthVisitCount) ? (
                <div className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950">
                  {lowBookingMotivationBannerText(monthVisitCount, monthLabel)}
                </div>
              ) : null}
              {membershipStatus === "withdrawn" && !withdrawFormOpen ? (
                <div className="pt-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 space-y-0.5">
                  <div>退会日: {formatWithdrawnAt(withdrawnAt)}</div>
                  <div>退会時担当: {withdrawnTrainerName || "—"}</div>
                </div>
              ) : null}
              {membershipStatus === "hiatus" && !hiatusFormOpen ? (
                <div className="pt-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                  休会期間: {formatHiatusPeriod(hiatusStartAt, hiatusEndAt)}
                </div>
              ) : null}
              <div className="pt-1 text-[11px] text-slate-400 break-all">ID: {member.id}</div>
            </div>
            <div className="text-right space-y-1">
              <div
                className={[
                  "inline-flex rounded-full px-3 py-1 text-xs font-semibold border",
                  member.line_user_id ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-slate-200 bg-slate-50 text-slate-600",
                ].join(" ")}
              >
                {member.line_user_id ? "LINE連携済み" : "LINE未連携"}
              </div>
              {member.line_user_id && member.line_channel_label ? (
                <div className="text-[11px] text-slate-500">送信先: {member.line_channel_label}</div>
              ) : null}
              <div
                title={member.trainer_visibility_pass_status || "inactive"}
                className={[
                  "inline-flex rounded-full px-3 py-1 text-xs font-semibold border",
                  member.trainer_visibility_pass_active
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-600",
                ].join(" ")}
              >
                {member.trainer_visibility_pass_active ? "出勤表示パス" : "出勤表示なし"}
              </div>
              {member.trainer_visibility_pass_active ? (
                <div className="text-[11px] text-slate-500 space-y-0.5">
                  {member.trainer_visibility_pass_email ? (
                    <div>決済メール: {member.trainer_visibility_pass_email}</div>
                  ) : null}
                  {member.trainer_visibility_pass_period_end ? (
                    <div>
                      期限:{" "}
                      {DateTime.fromISO(member.trainer_visibility_pass_period_end).setZone("Asia/Tokyo").toFormat("yyyy/MM/dd")}
                    </div>
                  ) : null}
                  {member.trainer_visibility_stripe_customer_id ? (
                    <div className="break-all">Stripe: {member.trainer_visibility_stripe_customer_id}</div>
                  ) : null}
                </div>
              ) : null}
              <div
                title={member.meal_personal_pass_status || "inactive"}
                className={[
                  "inline-flex rounded-full px-3 py-1 text-xs font-semibold border",
                  member.meal_personal_full_enabled
                    ? "border-teal-200 bg-teal-50 text-teal-800"
                    : "border-slate-200 bg-slate-50 text-slate-600",
                ].join(" ")}
              >
                {member.meal_personal_full_enabled ? "食事パーソナル" : "食事パーソナルなし"}
              </div>
              {member.meal_personal_full_enabled ? (
                <div className="text-[11px] text-slate-500 space-y-0.5">
                  {member.meal_personal_pass_period_end ? (
                    <div>
                      期限:{" "}
                      {DateTime.fromISO(member.meal_personal_pass_period_end).setZone("Asia/Tokyo").toFormat("yyyy/MM/dd")}
                    </div>
                  ) : null}
                  {member.meal_personal_stripe_customer_id ? (
                    <div className="break-all">Stripe: {member.meal_personal_stripe_customer_id}</div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          <MemberBookingHabits memberId={memberId} />
          </div>
          <MemberBookingPlanSection
            memberId={memberId}
            initialPlan={member.membership_plan ?? null}
            initialTickets={member.bonus_ticket_koma ?? 0}
            initialStopProposed={Boolean(member.booking_stop_proposed)}
            onStopGlanceChange={onStopGlanceChange}
            lastMonthVisits={lastRows === null ? null : stopCounts.lastMonthVisits}
            firstWeekKoma={rows === null ? null : stopCounts.firstWeekKoma}
            embedded
          />
        </KarteSwipePager>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-700">メールアドレス</div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailMsg(null);
              }}
              inputMode="email"
              placeholder="未登録（入力して保存）"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={emailSaving}
              onClick={async () => {
                setEmailSaving(true);
                setEmailMsg(null);
                try {
                  await apiPatch(`/api/admin/members/${encodeURIComponent(memberId)}`, { email });
                  setEmailMsg("保存しました");
                } catch (e: any) {
                  setEmailMsg(String(e?.message ?? "保存に失敗しました"));
                } finally {
                  setEmailSaving(false);
                }
              }}
              className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {emailSaving ? "保存中…" : "保存"}
            </button>
          </div>
          {emailMsg ? <div className="text-xs text-slate-600">{emailMsg}</div> : null}
        </div>

        <div className="pt-2 space-y-2 border-t border-slate-100">
          <div className="text-xs font-semibold text-slate-700">会員ステータス</div>
          <div className="flex flex-wrap gap-2">
            {MEMBERSHIP_STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                disabled={statusSaving}
                onClick={() => void saveMembershipStatus(opt.id)}
                className={membershipStatusButtonClass(
                  opt.id,
                  opt.id === "withdrawn"
                    ? membershipStatus === "withdrawn" || withdrawFormOpen
                    : opt.id === "hiatus"
                      ? (membershipStatus === "hiatus" || hiatusFormOpen) && !withdrawFormOpen
                      : membershipStatus === opt.id && !withdrawFormOpen && !hiatusFormOpen
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {hiatusFormOpen ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-3">
              <div className="text-xs font-semibold text-amber-950">休会期間</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">開始日</label>
                  <input
                    type="date"
                    value={hiatusStartAt}
                    onChange={(e) => {
                      setHiatusStartAt(e.target.value);
                      setStatusMsg(null);
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">終了日</label>
                  <input
                    type="date"
                    value={hiatusEndAt}
                    onChange={(e) => {
                      setHiatusEndAt(e.target.value);
                      setStatusMsg(null);
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="text-[11px] text-slate-600 leading-relaxed">
                終了日の翌日に自動で入会中へ戻ります。休会中も予約は取れます。
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={statusSaving}
                  onClick={() => void confirmHiatus()}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {statusSaving ? "保存中…" : "休会を確定"}
                </button>
                <button
                  type="button"
                  disabled={statusSaving}
                  onClick={() => {
                    setHiatusFormOpen(false);
                    setStatusMsg(null);
                    if (membershipStatus !== "hiatus") {
                      setHiatusStartAt(member.hiatus_start_at ?? todayYmd);
                      setHiatusEndAt(member.hiatus_end_at ?? todayYmd);
                    }
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800"
                >
                  キャンセル
                </button>
              </div>
            </div>
          ) : null}

          {withdrawFormOpen ? (
            <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 space-y-3">
              <div className="text-xs font-semibold text-slate-800">退会情報</div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">退会日</label>
                <input
                  type="date"
                  value={withdrawnAt}
                  onChange={(e) => {
                    setWithdrawnAt(e.target.value);
                    setStatusMsg(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-700">退会時担当トレーナー</label>
                <select
                  value={withdrawnTrainerId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setWithdrawnTrainerId(id);
                    const name = withdrawTrainers.find((t) => t.id === id)?.display_name ?? "";
                    setWithdrawnTrainerName(name);
                    setStatusMsg(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">選択してください</option>
                  {withdrawTrainers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.display_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={statusSaving}
                  onClick={() => void confirmWithdrawal()}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                >
                  {statusSaving ? "保存中…" : "退会を確定"}
                </button>
                <button
                  type="button"
                  disabled={statusSaving}
                  onClick={() => {
                    setWithdrawFormOpen(false);
                    setStatusMsg(null);
                    if (membershipStatus !== "withdrawn") {
                      setWithdrawnAt(member.withdrawn_at ?? todayYmd);
                      setWithdrawnTrainerId(member.withdrawn_trainer_id ?? "");
                      setWithdrawnTrainerName(member.withdrawn_trainer_name ?? "");
                    }
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-800"
                >
                  キャンセル
                </button>
              </div>
            </div>
          ) : null}

          {membershipStatus === "hiatus" && !hiatusFormOpen ? (
            <button
              type="button"
              disabled={statusSaving}
              onClick={() => {
                setHiatusFormOpen(true);
                setWithdrawFormOpen(false);
                setStatusMsg(null);
              }}
              className="text-xs font-semibold text-slate-600 underline"
            >
              休会期間を編集
            </button>
          ) : null}
          {membershipStatus === "withdrawn" && !withdrawFormOpen ? (
            <button
              type="button"
              disabled={statusSaving}
              onClick={() => {
                setWithdrawFormOpen(true);
                setHiatusFormOpen(false);
                setStatusMsg(null);
              }}
              className="text-xs font-semibold text-slate-600 underline"
            >
              退会情報を編集
            </button>
          ) : null}
          {statusMsg ? <div className="text-xs text-slate-600">{statusMsg}</div> : null}
          <div className="text-[11px] text-slate-500 leading-relaxed">
            休会中・退会後も予約・ログインはできます。休会は期間が過ぎると自動で入会中に戻ります。カルテの閲覧・入力も引き続き可能です。
          </div>
        </div>

        <div className="pt-2 space-y-2 border-t border-slate-100">
          <div className="text-xs font-semibold text-slate-700">入会情報</div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 space-y-0.5">
            <div>
              入会日: {formatJoinedAt(joinedAt)}
              {provisionalContractLabel ? `（${provisionalContractLabel}）` : ""}
            </div>
            <div>継続期間: {formatTenureFromYmd(joinedAt, todayYmd)}</div>
            <div>最低継続期間: {formatMinCommitmentMonths(minCommitment ? Number(minCommitment) : null)}</div>
            <div>入会金: {formatEnrollmentFee(hasEnrollmentFee)}</div>
            <div>
              キャンペーン:{" "}
              {formatEnrollmentCampaign(
                campaignPreset === ENROLLMENT_CAMPAIGN_OTHER ? campaignOther : campaignPreset
              )}
            </div>
            {campaignNeedsReferrer(campaignPreset === ENROLLMENT_CAMPAIGN_OTHER ? campaignOther : campaignPreset) ? (
              <div>
                紹介者: {referrer ? `${referrer.member_code} ${referrer.name}`.trim() : "未選択"}
              </div>
            ) : null}
            <div>着替えプラン: {formatEnrollmentFee(hasChangingClothes)}</div>
            <div>食事パーソナル: {formatEnrollmentFee(hasMealPersonalOption)}</div>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">入会日</span>
            <input
              type="date"
              value={joinedAt}
              onChange={(e) => {
                setJoinedAt(e.target.value);
                setEnrollmentMsg(null);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">最低継続期間</span>
            <select
              value={minCommitment}
              onChange={(e) => {
                setMinCommitment(e.target.value);
                setEnrollmentMsg(null);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">なし</option>
              {MIN_COMMITMENT_MONTH_OPTIONS.map((n) => (
                <option key={n} value={String(n)}>
                  {n}ヶ月
                </option>
              ))}
              {minCommitment &&
              !(MIN_COMMITMENT_MONTH_OPTIONS as readonly number[]).includes(Number(minCommitment)) ? (
                <option value={minCommitment}>{minCommitment}ヶ月</option>
              ) : null}
            </select>
          </label>
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-700">入会金</div>
            <div className="flex flex-wrap gap-2">
              {[
                { id: true, label: "あり" },
                { id: false, label: "なし" },
              ].map((opt) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  onClick={() => {
                    setHasEnrollmentFee(opt.id);
                    setEnrollmentMsg(null);
                  }}
                  className={[
                    "rounded-full border px-3 py-1 text-xs font-semibold",
                    hasEnrollmentFee === opt.id
                      ? "border-slate-400 bg-white text-slate-900"
                      : "border-slate-200 bg-white text-slate-700",
                  ].join(" ")}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-700">入会キャンペーン</span>
            <select
              value={campaignPreset}
              onChange={(e) => {
                setCampaignPreset(e.target.value);
                setEnrollmentMsg(null);
              }}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">選択してください</option>
              {ENROLLMENT_CAMPAIGN_PRESETS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              {campaignPreset === ENROLLMENT_CAMPAIGN_OTHER && campaignOther ? (
                <option value={ENROLLMENT_CAMPAIGN_OTHER}>{campaignOther}</option>
              ) : null}
            </select>
          </label>
          {campaignNeedsReferrer(campaignPreset) ? (
            <ReferrerMemberPicker
              compact
              value={referrer}
              excludeMemberId={memberId}
              onChange={(next) => {
                setReferrer(next);
                setEnrollmentMsg(null);
              }}
            />
          ) : null}
          {campaignPreset === ENROLLMENT_CAMPAIGN_OTHER ? (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-700">キャンペーン名</span>
              <input
                value={campaignOther}
                onChange={(e) => {
                  setCampaignOther(e.target.value);
                  setEnrollmentMsg(null);
                }}
                placeholder="キャンペーン名を入力"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </label>
          ) : null}
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-700">着替えプラン</div>
            <div className="flex flex-wrap gap-2">
              {[
                { id: true, label: "あり" },
                { id: false, label: "なし" },
              ].map((opt) => (
                <button
                  key={`clothes-${String(opt.id)}`}
                  type="button"
                  onClick={() => {
                    setHasChangingClothes(opt.id);
                    setEnrollmentMsg(null);
                  }}
                  className={[
                    "rounded-full border px-3 py-1 text-xs font-semibold",
                    hasChangingClothes === opt.id
                      ? "border-slate-400 bg-white text-slate-900"
                      : "border-slate-200 bg-white text-slate-700",
                  ].join(" ")}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-xs font-medium text-slate-700">食事パーソナル</div>
            <div className="flex flex-wrap gap-2">
              {[
                { id: true, label: "あり" },
                { id: false, label: "なし" },
              ].map((opt) => (
                <button
                  key={`meal-${String(opt.id)}`}
                  type="button"
                  onClick={() => {
                    setHasMealPersonalOption(opt.id);
                    setEnrollmentMsg(null);
                  }}
                  className={[
                    "rounded-full border px-3 py-1 text-xs font-semibold",
                    hasMealPersonalOption === opt.id
                      ? "border-slate-400 bg-white text-slate-900"
                      : "border-slate-200 bg-white text-slate-700",
                  ].join(" ")}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="text-[11px] text-slate-500">入会時の契約有無です。マイページの食事機能は、別途の利用開始後に有効になります。</div>
          </div>
          <button
            type="button"
            disabled={enrollmentSaving}
            onClick={() => void saveEnrollment()}
            className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {enrollmentSaving ? "保存中…" : "入会情報を保存"}
          </button>
          {enrollmentMsg ? <div className="text-xs text-slate-600">{enrollmentMsg}</div> : null}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
        <div className="text-sm font-bold text-slate-900">予約のキャンセル・時間変更</div>
        <div className="flex flex-wrap gap-1.5">
          {(["cancel", "same_day", "no_show"] as const).map((mark) => (
            <span key={mark} className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${reservationMarkClass(mark).badge}`}>
              {RESERVATION_MARK_LABEL[mark]}
            </span>
          ))}
          <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-900">時間変更</span>
        </div>
        <div className="max-h-64 space-y-1.5 overflow-y-auto">
          {changeLogs.length > 0 ? (
            changeLogs.slice(0, 30).map((l) => {
              const mark = changeLogMark(l);
              const label = mark === "create" ? "予約追加" : mark === "reschedule" ? "時間変更" : RESERVATION_MARK_LABEL[mark];
              const tone = mark === "create" || mark === "reschedule" ? null : reservationMarkClass(mark);
              const plain = mark === "create" ? "border-sky-200 bg-sky-50" : "border-indigo-200 bg-indigo-50";
              const plainBadge = mark === "create" ? "bg-sky-200 text-sky-950" : "bg-indigo-200 text-indigo-950";
              return (
                <div key={l.id} className={`rounded-lg border px-3 py-2 text-xs ${tone ? tone.card : plain}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-medium leading-relaxed text-slate-800">{l.summary}</div>
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${tone ? tone.badge : plainBadge}`}>
                      {label}
                    </span>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-xs text-slate-500">操作の記録はまだありません。下の予約履歴には、記録が残る前のキャンセルも出ます。</div>
          )}
        </div>
      </section>

      <MemberBodyPhotoSection memberId={memberId} />

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
        <div className="text-sm font-bold text-slate-900">本日のカルテ入力</div>

        {preSessionStats.invite_count > 0 || surveyStats.invite_count > 0 ? (
          <div className="flex flex-wrap gap-2">
            {preSessionStats.invite_count > 0 ? (
              <div className={surveyRateBadgeClass(preSessionStats.response_rate)}>
                今月のセッション前ヒアリング回答率{" "}
                {preSessionStats.response_rate != null ? `${preSessionStats.response_rate.toFixed(1)}%` : "—"}（
                {preSessionStats.response_count}/{preSessionStats.invite_count}件）
              </div>
            ) : null}
            {surveyStats.invite_count > 0 ? (
              <div className={surveyRateBadgeClass(surveyStats.response_rate)}>
                今月のセッション後アンケート回答率{" "}
                {surveyStats.response_rate != null ? `${surveyStats.response_rate.toFixed(1)}%` : "—"}（
                {surveyStats.response_count}/{surveyStats.invite_count}件）
              </div>
            ) : null}
          </div>
        ) : null}

        {(() => {
          const hearing = preSessionByDate[noteDate] ?? (latestPreSession?.session_date === noteDate ? latestPreSession : null);
          if (hearing) {
            return (
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-3 text-sm space-y-1">
                <div className="font-semibold text-slate-900">セッション前ヒアリング（会員回答）</div>
                <div className="text-xs text-slate-600">
                  {hearing.session_date}
                  {[hearing.store_name, hearing.trainer_name].filter(Boolean).length > 0
                    ? `（${[hearing.store_name, hearing.trainer_name].filter(Boolean).join(" / ")}）`
                    : ""}
                </div>
                {formatPreSessionSurveyDetailLines(hearing).map((line) => (
                  <div key={line} className="text-slate-800">
                    {line}
                  </div>
                ))}
              </div>
            );
          }
          if (preSessionInviteByDate[noteDate]) {
            return (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800">
                セッション前ヒアリング未回答（リマインド送信済み）
              </div>
            );
          }
          return null;
        })()}

        {karteStep === "idle" ? (
          <div className="pt-2">
            <button
              type="button"
              onClick={startKarteFlow}
              className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white"
            >
              本日のカルテを入力する
            </button>
            <div className="pt-2 text-xs text-slate-600">
              予約一覧から店舗/担当を自動提案します（違う場合は選び直せます）。
            </div>
          </div>
        ) : null}

        {karteStep === "confirm" ? (
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 space-y-3">
            <div className="text-xs font-semibold text-slate-700">確認</div>
            {suggestedReservationId ? (
              <div className="text-xs text-slate-600">
                本日の予約から提案しました。違う場合は下で変更してください。
              </div>
            ) : (
              <div className="text-xs text-slate-600">本日の予約が見つからないため、店舗/担当を選択してください。</div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <div className="text-xs font-semibold text-slate-700">日付</div>
                <input
                  type="date"
                  value={noteDate}
                  onChange={(e) => {
                    setNoteDate(e.target.value);
                    setConfirmErr(null);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700">店舗</div>
                <select
                  value={storeId}
                  onChange={(e) => {
                    setStoreId(e.target.value);
                    setTrainerId("");
                    setConfirmErr(null);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                >
                  {(stores ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700">担当トレーナー</div>
                <select
                  value={trainerId}
                  onChange={(e) => {
                    setTrainerId(e.target.value);
                    setConfirmErr(null);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                >
                  <option value="">選択してください</option>
                  {confirmTrainerOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.display_name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {confirmErr ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{confirmErr}</div> : null}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setKarteStep("idle")}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800"
              >
                戻る
              </button>
              <button
                type="button"
                onClick={goToEdit}
                className="flex-1 rounded-xl bg-rose-600 px-4 py-3 text-sm font-semibold text-white"
              >
                OK（入力へ）
              </button>
            </div>
          </div>
        ) : null}

        {karteStep === "edit" ? (
          <div className="pb-20">
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="text-xs font-semibold text-slate-700">体組成データ（任意）</div>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="text-xs text-slate-600">体重（kg）</div>
                  <input
                    value={bodyWeightKg}
                    onChange={(e) => setBodyWeightKg(e.target.value)}
                    inputMode="decimal"
                    placeholder="例: 70.5"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                  />
                </div>
                <div>
                  <div className="text-xs text-slate-600">体脂肪率（%）</div>
                  <input
                    value={bodyFatPct}
                    onChange={(e) => setBodyFatPct(e.target.value)}
                    inputMode="decimal"
                    placeholder="例: 15.5"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                  />
                </div>
              </div>
            </div>

            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="text-xs font-semibold text-slate-700">今日の体調</div>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
              >
                <option value="">選択してください</option>
                <option value="良い">良い</option>
                <option value="普通">普通</option>
                <option value="やや不調">やや不調</option>
                <option value="不調">不調</option>
              </select>
            </div>

            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 space-y-3">
              <div className="text-sm font-bold text-slate-900">トレーニング内容</div>

              <div>
                <div className="text-xs font-semibold text-slate-700">トレーニング部位（複数選択可）</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {parts.map((p) => {
                    const active = trainingParts.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => togglePart(p.id)}
                        className={[
                          "rounded-xl border px-3 py-2 text-sm font-semibold",
                          active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50",
                        ].join(" ")}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 先に固定で出したい項目（メニューより上） */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-700">ストレッチ</div>
                    <select
                      value={stretch}
                      onChange={(e) => setStretch(e.target.value)}
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                    >
                      <option value="あり">あり</option>
                      <option value="なし">なし</option>
                    </select>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-700">痛みや違和感</div>
                    <select
                      value={painLevel}
                      onChange={(e) => setPainLevel(e.target.value)}
                      className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                    >
                      <option value="なし">なし</option>
                      <option value="軽い">軽い</option>
                      <option value="中">中</option>
                      <option value="強い">強い</option>
                    </select>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-700">ストレッチ内容</div>
                  <input
                    value={stretchDetail}
                    onChange={(e) => setStretchDetail(e.target.value)}
                    placeholder="例: 肩周り/股関節中心に実施"
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                  />
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-700">トレーニングコンセプト</div>
                  <textarea
                    value={trainingConcept}
                    onChange={(e) => setTrainingConcept(e.target.value)}
                    placeholder="例: 大胸筋の上部を意識、フォーム改良に集中"
                    className="mt-2 min-h-[80px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                  />
                </div>
              </div>

              {/* コンセプトの下にメニュー */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
                <div className="text-xs font-semibold text-slate-700">本日のメニュー</div>

                <div className="space-y-3">
                  {menuItems.map((item) => {
                    const duration = isKarteDurationExercise(item.exercise);
                    const countOptions = duration ? secondOptions : repOptions;
                    return (
                    <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        {item.isCustom ? (
                          <input
                            value={item.exercise}
                            onChange={(e) => {
                              const v = e.target.value;
                              setMenuItems((cur) => cur.map((x) => (x.id !== item.id ? x : { ...x, exercise: v })));
                            }}
                            placeholder="種目名を入力（自由記述）"
                            className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900"
                          />
                        ) : (
                          <div className="text-sm font-semibold text-slate-900">{item.exercise}</div>
                        )}
                        <button
                          type="button"
                          onClick={() => setMenuItems((cur) => cur.filter((x) => x.id !== item.id))}
                          className="shrink-0 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700"
                        >
                          メニュー削除
                        </button>
                      </div>

                      <div className="space-y-2">
                        {item.sets.map((s, idx) => (
                          <div key={idx} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-semibold text-slate-700">セット{idx + 1}</div>
                              <button
                                type="button"
                                onClick={() => removeSetAt(item.id, idx)}
                                disabled={item.sets.length <= 1}
                                className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-red-700 disabled:opacity-50"
                              >
                                セット削除
                              </button>
                            </div>
                            <div className="grid gap-2 sm:grid-cols-2">
                              <div>
                                <div className="text-xs text-slate-600">重量（kg）</div>
                                <select
                                  value={s.weight}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    setMenuItems((cur) =>
                                      cur.map((x) =>
                                        x.id !== item.id
                                          ? x
                                          : { ...x, sets: x.sets.map((ss, i) => (i === idx ? { ...ss, weight: v } : ss)) }
                                      )
                                    );
                                  }}
                                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                                >
                                  <option value="">選択</option>
                                  {weightOptions.map((w) => (
                                    <option key={w} value={w}>
                                      {w}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <div className="text-xs text-slate-600">{duration ? "秒数" : "回数"}</div>
                                <select
                                  value={s.reps}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    setMenuItems((cur) =>
                                      cur.map((x) =>
                                        x.id !== item.id
                                          ? x
                                          : { ...x, sets: x.sets.map((ss, i) => (i === idx ? { ...ss, reps: v } : ss)) }
                                      )
                                    );
                                  }}
                                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
                                >
                                  <option value="">選択</option>
                                  {countOptions.map((r) => (
                                    <option key={r} value={r}>
                                      {r}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => appendSet(item.id)}
                          className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800"
                        >
                          ＋セット追加
                        </button>
                        <button
                          type="button"
                          onClick={() => copyLastSet(item.id)}
                          className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 disabled:opacity-50"
                        >
                          コピー
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>

        </div>

        <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 space-y-3">
          <div className="text-sm font-bold text-slate-900">セッション記録</div>

          <div>
            <div className="text-xs font-semibold text-slate-700">良かった点</div>
            <textarea
              value={goodPoint}
              onChange={(e) => setGoodPoint(e.target.value)}
              placeholder="例: 肩の動きが良くなった"
              className="mt-2 min-h-[70px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
            />
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-700">改善点や気付き</div>
            <textarea
              value={improvePoint}
              onChange={(e) => setImprovePoint(e.target.value)}
              placeholder="例: 背中使い、肩甲骨の寄せ"
              className="mt-2 min-h-[70px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
            />
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-700">会員とのコミュニケーション内容</div>
            <textarea
              value={communication}
              onChange={(e) => setCommunication(e.target.value)}
              placeholder="例: 今日感じた身体の不調、気づいた点などを記載してください。"
              className="mt-2 min-h-[90px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[16px]"
            />
          </div>

          <button
            type="button"
            onClick={saveTodayNote}
            disabled={noteSaving}
            className="w-full rounded-xl bg-rose-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {noteSaving ? "保存中…" : "記録を保存する"}
          </button>
          {noteMsg ? <div className="text-xs text-slate-600">{noteMsg}</div> : null}
        </div>
          </div>
        ) : null}
      </section>

      <MemberCoachingPanel
        memberId={memberId}
        month={month}
        todayYmd={todayYmd}
        thisMonthCount={monthVisitCount}
        lastMonthCount={lastMonthVisitCount}
        joinedAt={member.joined_at || member.created_at || null}
        membershipStatus={membershipStatus}
        hiatusEndAt={membershipStatus === "hiatus" ? hiatusEndAt || null : member.hiatus_end_at ?? null}
        defaultTrainerId={trainerId}
        notes={
          notes === null
            ? null
            : sessionNotes.filter((n) => !consumedCancelMark(n)).map((n) => ({
                id: n.id,
                date: n.date,
                trainerName: n.trainer_name || "",
                storeName: n.store_name || "",
                content: n.content,
                createdAt: n.created_at,
              }))
        }
      />

      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <KarteSwipePager labels={["目標ヒアリング", "目標写真"]}>
          <MemberGoalHearingSection notes={hearingNotes} embedded />
          <MemberGoalPhotoSection memberId={memberId} embedded />
        </KarteSwipePager>
      </section>

      <MemberYearReviewSection memberId={memberId} />

      {/* 画面下固定: メニュー追加（スクロール不要） */}
      {karteStep === "edit" ? (
        <div
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 p-3 backdrop-blur"
          style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}
        >
          <div className="mx-auto max-w-3xl">
            <button
              type="button"
              onClick={() => {
                setExercisePickerQuery("");
                setExercisePickerOpen(true);
              }}
              className="w-full rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800"
            >
              ＋メニュー追加
            </button>
          </div>
        </div>
      ) : null}

      <MemberReservationHistory memberId={memberId} currentMonth={month} />

      {isMemberWeightLogEnabled(member.member_code) ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <KarteSwipePager labels={["体重", "目標PFC"]}>
            <WeightLogPanel
              compact
              readOnly
              showNutrition={false}
              apiPath={`/api/admin/members/${encodeURIComponent(memberId)}/weight-logs`}
            />
            <MemberNutritionTargetSection memberId={memberId} embedded />
          </KarteSwipePager>
        </section>
      ) : (
        <MemberNutritionTargetSection memberId={memberId} />
      )}

      <section className="min-w-0 space-y-3 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="text-sm font-bold text-slate-900">カルテ（全店舗）</div>

        {member.meal_personal_full_enabled || isMemberMealPersonalEnabled(member.member_code) ? (
          <MealPersonalPanel
            compact
            readOnly
            apiPath={`/api/admin/members/${encodeURIComponent(memberId)}/meal-logs`}
          />
        ) : null}

        <KarteSwipePager labels={["カルテ履歴", "種目別MAX"]}>
          <div className="space-y-3">
            <div>
              <div className="text-xs font-semibold text-slate-700">部位で絞り込み</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setKartePartFilter(null)}
                  className={[
                    "rounded-full border px-3 py-1.5 text-xs font-semibold",
                    kartePartFilter === null
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50",
                  ].join(" ")}
                >
                  すべて
                </button>
                {parts.map((p) => {
                  const active = kartePartFilter === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setKartePartFilter(active ? null : p.id)}
                      className={[
                        "rounded-full border px-3 py-1.5 text-xs font-semibold",
                        active
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-200 bg-white text-slate-800 hover:bg-slate-50",
                      ].join(" ")}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {latestPreSession ? (
              <div className="rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-3 text-sm space-y-1">
                <div className="font-semibold text-slate-900">直近のセッション前ヒアリング</div>
                <div className="text-xs text-slate-600">
                  {latestPreSession.session_date}
                  {[latestPreSession.store_name, latestPreSession.trainer_name].filter(Boolean).length > 0
                    ? `（${[latestPreSession.store_name, latestPreSession.trainer_name].filter(Boolean).join(" / ")}）`
                    : ""}
                </div>
                <div className="text-slate-800">{formatPreSessionSurveySummary(latestPreSession)}</div>
              </div>
            ) : null}

            {latestSurvey ? (
              <div
                className={`rounded-xl border px-3 py-3 text-sm space-y-1 ${
                  latestSurvey.needs_followup
                    ? "border-red-200 bg-red-50"
                    : "border-rose-200 bg-rose-50/60"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">直近のセッション評価</span>
                  {latestSurvey.needs_followup ? (
                    <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                      要ヒアリング
                    </span>
                  ) : null}
                </div>
                <div className="text-xs text-slate-600">
                  {latestSurvey.session_date}
                  {[latestSurvey.store_name, latestSurvey.trainer_name].filter(Boolean).length > 0
                    ? `（${[latestSurvey.store_name, latestSurvey.trainer_name].filter(Boolean).join(" / ")}）`
                    : ""}
                </div>
                <div className="text-slate-800">{formatSurveySummary(latestSurvey)}</div>
              </div>
            ) : null}

            {notes === null ? <div className="text-sm text-slate-600">読み込み中…</div> : null}
            {notes !== null && sessionNotes.length === 0 && hearingNotes.length === 0 && yearReviewNotes.length === 0 ? (
              <div className="text-sm text-slate-600">履歴がありません。</div>
            ) : null}
            {notes !== null && sessionNotes.length === 0 && (hearingNotes.length > 0 || yearReviewNotes.length > 0) ? (
              <div className="text-sm text-slate-600">セッション記録はまだありません。</div>
            ) : null}
            {notes !== null && sessionNotes.length > 0 && filteredSessionNotes.length === 0 ? (
              <div className="text-sm text-slate-600">「{kartePartFilter}」の記録はありません。</div>
            ) : null}
            <div className="grid gap-2">
              {filteredSessionNotes.map((n) => {
                const survey = surveyByDate[n.date];
                const preSession = preSessionByDate[n.date];
                const cancelMark = consumedCancelMark(n);
                const cancelTone = cancelMark ? reservationMarkClass(cancelMark) : null;
                return (
                  <div
                    key={n.id}
                    className={`rounded-xl border px-3 py-2 text-sm space-y-2 ${cancelTone ? cancelTone.card : "border-slate-200"}`}
                  >
                    <div className="font-semibold">
                      {n.date} {n.store_name || n.store_id}（{n.trainer_name || n.trainer_id}）
                      {cancelMark ? (
                        <span className={`ml-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${cancelTone?.badge ?? ""}`}>
                          {RESERVATION_MARK_LABEL[cancelMark]}
                        </span>
                      ) : null}
                    </div>
                    <div className="whitespace-pre-wrap text-slate-800">{n.content}</div>
                    {preSession ? (
                      <div className="rounded-lg border-l-4 border-blue-400 bg-blue-50/50 pl-3 py-2 space-y-0.5">
                        <div className="text-xs font-semibold text-blue-800">セッション前ヒアリング（会員回答）</div>
                        {formatPreSessionSurveyDetailLines(preSession).map((line) => (
                          <div key={line} className="text-slate-700">
                            {line}
                          </div>
                        ))}
                      </div>
                    ) : preSessionInviteByDate[n.date] ? (
                      <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800">
                        セッション前ヒアリング未回答（リマインド送信済み）
                      </div>
                    ) : null}
                    {survey ? (
                      <div
                        className={`rounded-lg border-l-4 pl-3 py-2 space-y-0.5 ${
                          survey.needs_followup
                            ? "border-red-400 bg-red-50/80"
                            : "border-rose-400 bg-rose-50/50"
                        }`}
                      >
                        <div className="text-xs font-semibold text-rose-800">セッション評価（会員回答）</div>
                        {formatSurveyDetailLines(survey).map((line) => (
                          <div key={line} className="text-slate-700">
                            {line}
                          </div>
                        ))}
                      </div>
                    ) : inviteByDate[n.date] ? (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                        セッションアンケート未回答（LINE送信済み）
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
          <WeightProgressPanel
            data={weightProgress}
            loading={weightProgressLoading}
            error={weightProgressError}
            embedded
          />
        </KarteSwipePager>
      </section>

      {/* 種目選択モーダル */}
      {exercisePickerOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-lg space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-slate-900">種目を選択</div>
              <button
                type="button"
                onClick={() => setExercisePickerOpen(false)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
              >
                閉じる
              </button>
            </div>

            <input
              value={exercisePickerQuery}
              onChange={(e) => setExercisePickerQuery(e.target.value)}
              placeholder="検索（例: スクワット / プレス）"
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-[16px] outline-none focus:border-slate-400"
            />

            <div className="max-h-[60vh] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-2">
              {filteredExerciseOptions.length === 0 ? (
                <div className="px-2 py-6 text-sm text-slate-600">該当する種目がありません。</div>
              ) : (
                <div className="space-y-1">
                  {filteredExerciseOptions.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      onClick={() => {
                        addMenuItem(ex);
                        setExercisePickerOpen(false);
                      }}
                      className="w-full rounded-xl border border-transparent bg-white px-3 py-3 text-left text-sm font-semibold text-slate-900 hover:border-slate-200"
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

