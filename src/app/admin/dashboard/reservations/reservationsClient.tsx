"use client";

import { DateTime } from "luxon";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  isLowBookingMotivationNeed,
  lowBookingMotivationBadgeClass,
  lowBookingMotivationBadgeLabel,
} from "@/lib/lowBookingMotivation";
import { formatPreSessionFormatBadge, type ReservationPreSessionHearing } from "@/lib/preSessionSurveyDisplay";
import { BookingStopGlanceMark } from "@/components/karte/BookingStopGlanceMark";
import { bookingStopGlanceLabel } from "@/lib/booking/bookingStopGlance";
import {
  isSakuragichoSameDayFreeze,
  SAKURAGICHO_SAME_DAY_CLOSED_MESSAGE,
} from "@/lib/booking/sakuragichoTodayFreeze";
import { isSessionOnLocalDate, staffCanCancelReservation } from "@/lib/karteConsumedCancel";
import { showsShinjukuOpenSlotReview } from "@/lib/shinjukuOpenSlotCleaning";
import {
  OpenSlotTaskPanel,
  type OpenSlotDto,
  type OpenSlotTaskReport,
} from "./openSlotTaskPanel";

const TZ = "Asia/Tokyo";

type Store = { id: string; name: string };

type ShiftDto = {
  id: string;
  trainer_id: string;
  trainer_name: string;
  store_id: string;
  date: string; // YYYY-MM-DD
  start_local: string;
  end_local: string;
  breaks: Array<{ id: string; start_time: string; end_time: string }>;
};

type MemberRow = {
  id: string;
  member_code: string;
  name: string | null;
  email?: string | null;
  line_user_id?: string | null;
  booking_stop_proposed?: boolean;
  booking_stop_dates?: string[];
  booking_stop_last_month_visits?: number;
  booking_stop_first_week_koma?: number;
};

type ReservationRow = {
  id: string;
  store_id: string;
  store_name?: string;
  trainer_id: string | null;
  trainer_name?: string;
  trainer_candidates?: string[];
  member_id: string | null;
  guest_name?: string | null;
  blocks_capacity?: boolean;
  member_code?: string;
  member_name?: string;
  booking_stop_proposed?: boolean;
  booking_stop_dates?: string[];
  booking_stop_last_month_visits?: number;
  booking_stop_first_week_koma?: number;
  session_type?: string | null;
  start_at: string;
  end_at: string;
  status: string;
  created_at: string;
  pre_session?: ReservationPreSessionHearing | null;
};

/** 予約一覧に混ぜて表示するシフト休憩（APIと同一ソース） */
type DayBreakItem = {
  key: string;
  store_id: string;
  store_name: string;
  trainer_name: string;
  start_time: string;
  end_time: string;
  startMs: number;
};

/** trainer_events（撮影などの予定）。予約一覧のタイムラインに混ぜて表示する */
type TrainerEventRow = {
  id: string;
  store_id: string;
  trainer_id: string;
  event_date: string;
  start_local: string;
  end_local: string;
  title: string;
  notes?: string | null;
  block_booking: boolean;
};

type DayEventItem = {
  key: string;
  title: string;
  notes: string | null;
  trainer_name: string;
  start_time: string;
  end_time: string;
  block_booking: boolean;
  startMs: number;
};

type DayTimelineEntry =
  | { kind: "reservation"; sort: number; r: ReservationRow }
  | { kind: "event"; sort: number; e: DayEventItem }
  | { kind: "break"; sort: number; b: DayBreakItem }
  | { kind: "open"; sort: number; slot: OpenSlotDto; reports: OpenSlotTaskReport[] }
  | { kind: "task"; sort: number; report: OpenSlotTaskReport };

type StoreTheme = {
  accent: string;
  accentSoft: string;
  accentBorder: string;
};

function themeForStoreName(storeName: string): StoreTheme {
  if (storeName === "上野") {
    return { accent: "#16A34A", accentSoft: "#ECFDF5", accentBorder: "#86EFAC" };
  }
  if (storeName === "恵比寿") {
    return { accent: "#2563EB", accentSoft: "#EFF6FF", accentBorder: "#93C5FD" };
  }
  if (storeName === "桜木町") {
    return { accent: "#CA8A04", accentSoft: "#FFFBEB", accentBorder: "#FDE68A" };
  }
  if (storeName === "新宿") {
    return { accent: "#DC2626", accentSoft: "#FEF2F2", accentBorder: "#FECACA" };
  }
  if (storeName === "福岡") {
    return { accent: "#06B6D4", accentSoft: "#ECFEFF", accentBorder: "#A5F3FC" };
  }
  return { accent: "#111827", accentSoft: "#F3F4F6", accentBorder: "#E5E7EB" };
}

function sessionTypeBadge(sessionType: string | null | undefined) {
  const t = String(sessionType ?? "store");
  if (t === "online") return "💻 オンライン";
  return "🏠 店舗";
}

type BodyPhotoStatusRow = {
  last_photo_date: string | null;
  needs_photo: boolean;
  reason: "never" | "stale_month" | null;
};

type OperatorTrainer = { id: string; display_name: string; store_name?: string };

type ChangeLogRow = {
  id: string;
  reservation_id: string;
  action: string;
  source: string;
  actor_label: string | null;
  before_start_at: string | null;
  after_start_at: string | null;
  before_store_id: string | null;
  after_store_id: string | null;
  created_at: string;
  summary: string;
};

function memberStopLabel(
  member:
    | {
        booking_stop_proposed?: boolean;
        booking_stop_dates?: string[];
        booking_stop_last_month_visits?: number;
        booking_stop_first_week_koma?: number;
      }
    | null
    | undefined
) {
  if (!member) return null;
  return bookingStopGlanceLabel({
    proposed: Boolean(member.booking_stop_proposed),
    blockedDates: member.booking_stop_dates ?? [],
    lastMonthVisits: member.booking_stop_last_month_visits ?? 0,
    firstWeekKoma: member.booking_stop_first_week_koma ?? 0,
    todayYmd: DateTime.now().setZone(TZ).toISODate() ?? "",
  });
}

function bodyPhotoBadge(status: BodyPhotoStatusRow | undefined) {
  if (!status?.needs_photo) return null;
  if (status.reason === "never") {
    return (
      <span className="ml-2 rounded-md bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-900">
        写真なし・撮影推奨
      </span>
    );
  }
  return (
    <span className="ml-2 rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-900">
      今月未撮影・撮影推奨
    </span>
  );
}

function reservationAccent(stores: Store[] | null, r: ReservationRow): { border: string; soft: string } {
  const sessionType = String(r.session_type ?? "store");
  if (sessionType === "online") return { border: "#A855F7", soft: "#FAF5FF" }; // purple
  // 店舗セッションは店舗色（上野=緑、恵比寿=青、桜木町=黄、新宿=赤、福岡=水色）
  const storeName = (stores ?? []).find((s) => s.id === r.store_id)?.name ?? r.store_name ?? "";
  if (storeName === "上野") return { border: "#16A34A", soft: "#ECFDF5" };
  if (storeName === "桜木町") return { border: "#CA8A04", soft: "#FFFBEB" };
  if (storeName === "新宿") return { border: "#DC2626", soft: "#FEF2F2" };
  if (storeName === "福岡") return { border: "#06B6D4", soft: "#ECFEFF" };
  return { border: "#2563EB", soft: "#EFF6FF" }; // 恵比寿など
}

function OperatorTrainerFields(props: {
  trainers: OperatorTrainer[];
  trainerId: string;
  onTrainerId: (id: string) => void;
  password: string;
  onPassword: (v: string) => void;
  needPassword: boolean;
  disabled?: boolean;
}) {
  return (
    <div>
      <div className="text-xs font-semibold text-slate-700">担当トレーナー</div>
      <div className="mt-1 text-[11px] text-slate-500">この処理をしたトレーナーです。履歴と会員のLINEに名前が残ります。</div>
      <select
        value={props.trainerId}
        disabled={props.disabled}
        onChange={(e) => props.onTrainerId(e.target.value)}
        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
      >
        <option value="">選択してください</option>
        {props.trainers.map((t) => (
          <option key={t.id} value={t.id}>
            {t.display_name}
            {t.store_name ? `（${t.store_name}）` : ""}
          </option>
        ))}
      </select>
      {props.needPassword ? (
        <input
          type="password"
          value={props.password}
          onChange={(e) => props.onPassword(e.target.value)}
          placeholder="このトレーナーのパスワード"
          className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
          disabled={props.disabled}
        />
      ) : null}
    </div>
  );
}

async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(path, { cache: "no-store" });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any)?.error ?? "取得に失敗しました");
  return json as T;
}

async function apiPost<T>(path: string, body: any): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = (json as any)?.error ?? "保存に失敗しました";
    const detail = (json as any)?.detail;
    const detailMsg =
      typeof detail === "string"
        ? detail
        : detail != null && typeof detail === "object"
          ? JSON.stringify(detail)
          : "";
    throw new Error(detailMsg ? `${errMsg}: ${detailMsg}` : errMsg);
  }
  return json as T;
}

async function apiPatch<T>(path: string, body: any): Promise<T> {
  const res = await fetch(path, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = (json as any)?.error ?? "更新に失敗しました";
    const detail = (json as any)?.detail;
    const detailMsg =
      typeof detail === "string"
        ? detail
        : detail != null && typeof detail === "object"
          ? JSON.stringify(detail)
          : "";
    throw new Error(detailMsg ? `${errMsg}: ${detailMsg}` : errMsg);
  }
  return json as T;
}

export function ReservationsClient({ initialStores = [] }: { initialStores?: Store[] }) {
  const [month, setMonth] = useState(() => DateTime.now().setZone(TZ).startOf("month"));
  const monthKey = useMemo(() => month.toFormat("yyyy-MM"), [month]);

  const [stores] = useState<Store[]>(initialStores);
  /** 空文字 = 未選択（店舗選択後にのみ月次取得する） */
  const [selectedStoreId, setSelectedStoreId] = useState<string>("");

  const [rows, setRows] = useState<ReservationRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [selectedYmd, setSelectedYmd] = useState<string | null>(null);
  /** 日付詳細用: 未割当予約のトレーナー候補（日付タップ時のみ取得） */
  const [dayCandidatesById, setDayCandidatesById] = useState<Map<string, string[]> | null>(null);

  const [busy, setBusy] = useState(false);

  // 予約追加モーダル
  const [addOpen, setAddOpen] = useState(false);
  const [addStep, setAddStep] = useState<"member" | "slot" | "confirm">("member");
  const [memberQuery, setMemberQuery] = useState("");
  const [memberResults, setMemberResults] = useState<MemberRow[] | null>(null);
  const [selectedMember, setSelectedMember] = useState<MemberRow | null>(null);
  const [addStoreId, setAddStoreId] = useState<string>("");
  const [addDateYmd, setAddDateYmd] = useState<string>("");
  const [addSlots, setAddSlots] = useState<Array<{ start_at: string; end_at: string }> | null>(null);
  const [addSelectedSlot, setAddSelectedSlot] = useState<{ start_at: string; end_at: string } | null>(null);
  const [addSessionType, setAddSessionType] = useState<"store" | "online">("store");
  const [addErr, setAddErr] = useState<string | null>(null);

  // 体験予約モーダル（休憩追加と同様、会員の予約追加とは別）
  const [trialOpen, setTrialOpen] = useState(false);
  const [trialErr, setTrialErr] = useState<string | null>(null);
  const [trialStep, setTrialStep] = useState<"form" | "confirm">("form");
  const [trialGuestName, setTrialGuestName] = useState("");
  const [trialBlocks, setTrialBlocks] = useState(true);
  const [trialTrainerId, setTrialTrainerId] = useState("");
  const [trialTrainers, setTrialTrainers] = useState<Array<{ id: string; display_name: string; store_name?: string }> | null>(null);
  const [trialStoreId, setTrialStoreId] = useState("");
  const [trialDateYmd, setTrialDateYmd] = useState("");
  const [trialStartTime, setTrialStartTime] = useState("10:00");
  const [trialEndTime, setTrialEndTime] = useState("10:30");
  const [trialSessionType, setTrialSessionType] = useState<"store" | "online">("store");

  // 予約変更モーダル
  const [editTarget, setEditTarget] = useState<ReservationRow | null>(null);
  const [editStoreId, setEditStoreId] = useState<string>("");
  const [editDateYmd, setEditDateYmd] = useState<string>("");
  const [editSlots, setEditSlots] = useState<Array<{ start_at: string; end_at: string }> | null>(null);
  const [editSelectedSlot, setEditSelectedSlot] = useState<{ start_at: string; end_at: string } | null>(null);
  const [editErr, setEditErr] = useState<string | null>(null);

  // キャンセルモーダル
  const [cancelTarget, setCancelTarget] = useState<ReservationRow | null>(null);
  const [cancelKind, setCancelKind] = useState<"no_show" | "same_day" | "standard">("standard");
  const [cancelErr, setCancelErr] = useState<string | null>(null);

  const [operatorTrainers, setOperatorTrainers] = useState<OperatorTrainer[]>([]);
  const [lastOperatorTrainerId, setLastOperatorTrainerId] = useState("");
  const [actionTrainerId, setActionTrainerId] = useState("");
  const [actionPassword, setActionPassword] = useState("");
  const [actionNeedPassword, setActionNeedPassword] = useState(false);
  const [dayChangeLogs, setDayChangeLogs] = useState<ChangeLogRow[]>([]);

  // 休憩追加モーダル
  const [breakOpen, setBreakOpen] = useState(false);
  const [breakErr, setBreakErr] = useState<string | null>(null);
  const [breakStoreId, setBreakStoreId] = useState<string>("");
  const [breakDateYmd, setBreakDateYmd] = useState<string>("");
  const [breakShifts, setBreakShifts] = useState<ShiftDto[] | null>(null);
  const [breakShiftId, setBreakShiftId] = useState<string>("");
  const [breakSlots, setBreakSlots] = useState<Array<{ start_time: string; end_time: string }> | null>(null);
  const [breakSelected, setBreakSelected] = useState<{ start_time: string; end_time: string } | null>(null);

  /** 当日・店舗フィルタに合わせたシフト（休憩一覧用） */
  const [dayShiftsByStore, setDayShiftsByStore] = useState<Array<{ store_id: string; store_name: string; shifts: ShiftDto[] }> | null>(
    null
  );

  /** 選択日・選択店舗の予定（撮影など）。取得失敗時は予定なし扱い */
  const [dayEvents, setDayEvents] = useState<TrainerEventRow[]>([]);

  /** 選択日の会員向け：体型写真の月一撮影ステータス */
  const [bodyPhotoStatusByMember, setBodyPhotoStatusByMember] = useState<Record<string, BodyPhotoStatusRow>>(
    {}
  );
  const [openSlots, setOpenSlots] = useState<OpenSlotDto[] | null>(null);
  const [slotReports, setSlotReports] = useState<OpenSlotTaskReport[]>([]);
  const [slotReportsReady, setSlotReportsReady] = useState(true);
  const [openSlotCountByStore, setOpenSlotCountByStore] = useState<Record<string, number>>({});
  const [taskSlot, setTaskSlot] = useState<OpenSlotDto | null>(null);
  const [slotReload, setSlotReload] = useState(0);

  const selectedStoreName = useMemo(() => {
    return stores.find((s) => s.id === selectedStoreId)?.name ?? "";
  }, [stores, selectedStoreId]);

  const theme = useMemo(() => {
    if (!selectedStoreId) return themeForStoreName("");
    return themeForStoreName(selectedStoreName);
  }, [selectedStoreId, selectedStoreName]);

  const sakuragichoDayClosed = useMemo(
    () => isSakuragichoSameDayFreeze({ storeName: selectedStoreName, dateYmd: selectedYmd }),
    [selectedStoreName, selectedYmd]
  );

  const todayYmd = useMemo(() => DateTime.now().setZone(TZ).toISODate()!, []);
  const showOpenSlotColumn = Boolean(
    selectedYmd && (selectedYmd === todayYmd || showsShinjukuOpenSlotReview(selectedStoreName, selectedYmd))
  );

  const loadOpenSlotTasks = useCallback(async () => {
    if (!selectedStoreId || !selectedYmd || !showOpenSlotColumn) {
      setOpenSlots([]);
      setSlotReports([]);
      return;
    }
    const data = await apiGet<{ slots: OpenSlotDto[]; reports: OpenSlotTaskReport[]; reports_ready?: boolean }>(
      `/api/admin/open-slot-tasks?store_id=${encodeURIComponent(selectedStoreId)}&date=${encodeURIComponent(selectedYmd)}`
    );
    setOpenSlots(data.slots ?? []);
    setSlotReports(data.reports ?? []);
    setSlotReportsReady(data.reports_ready !== false);
  }, [selectedStoreId, selectedYmd, showOpenSlotColumn]);

  useEffect(() => {
    if (stores.length === 0) return;
    let cancelled = false;
    Promise.all(
      stores.map(async (store) => {
        const data = await apiGet<{ slots: OpenSlotDto[] }>(
          `/api/admin/open-slot-tasks?store_id=${encodeURIComponent(store.id)}&date=${encodeURIComponent(todayYmd)}`
        );
        return [store.id, data.slots?.length ?? 0] as const;
      })
    )
      .then((pairs) => {
        if (cancelled) return;
        setOpenSlotCountByStore(Object.fromEntries(pairs));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [stores, todayYmd, slotReload]);

  useEffect(() => {
    if (!selectedStoreId || !showOpenSlotColumn) {
      setOpenSlots([]);
      setSlotReports([]);
      return;
    }
    let cancelled = false;
    setOpenSlots(null);
    loadOpenSlotTasks().catch(() => {
      if (!cancelled) {
        setOpenSlots([]);
        setSlotReports([]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadOpenSlotTasks, selectedStoreId, showOpenSlotColumn]);

  useEffect(() => {
    if (slotReload === 0) return;
    if (!selectedStoreId || !showOpenSlotColumn) return;
    loadOpenSlotTasks().catch(() => undefined);
  }, [loadOpenSlotTasks, selectedStoreId, showOpenSlotColumn, slotReload]);

  useEffect(() => {
    apiGet<{ operator: { trainer_id: string; display_name: string } | null }>("/api/admin/reservation-ops-session")
      .then((d) => {
        if (d.operator?.trainer_id) setLastOperatorTrainerId(d.operator.trainer_id);
      })
      .catch(() => undefined);
    apiGet<{ trainers: OperatorTrainer[] }>("/api/booking-v2/trainers?all=1")
      .then((d) => setOperatorTrainers(d.trainers ?? []))
      .catch(() => setOperatorTrainers([]));
  }, []);

  useEffect(() => {
    if (!selectedYmd) {
      setDayChangeLogs([]);
      return;
    }
    let cancelled = false;
    apiGet<{ logs: ChangeLogRow[] }>(`/api/admin/reservation-change-logs?date=${encodeURIComponent(selectedYmd)}`)
      .then((d) => {
        if (!cancelled) setDayChangeLogs(d.logs ?? []);
      })
      .catch(() => {
        if (!cancelled) setDayChangeLogs([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYmd]);

  const resetActionTrainer = (preferredId?: string | null) => {
    const preferred = String(preferredId ?? "").trim();
    const exists = Boolean(preferred && operatorTrainers.some((t) => t.id === preferred));
    setActionTrainerId(exists ? preferred : lastOperatorTrainerId);
    setActionPassword("");
    setActionNeedPassword(false);
  };

  const operatorPayload = () => {
    const body: { operator_trainer_id: string; operator_password?: string } = {
      operator_trainer_id: actionTrainerId,
    };
    if (actionNeedPassword && actionPassword) body.operator_password = actionPassword;
    return body;
  };

  const handleOperatorError = (e: any, setErr: (msg: string) => void) => {
    const msg = String(e?.message ?? "");
    if (msg.includes("password_required")) {
      setActionNeedPassword(true);
      setErr("このトレーナーはパスワードが必要です");
      return;
    }
    setErr(msg || "処理に失敗しました");
  };

  const refreshDayChangeLogs = () => {
    if (!selectedYmd) return;
    apiGet<{ logs: ChangeLogRow[] }>(`/api/admin/reservation-change-logs?date=${encodeURIComponent(selectedYmd)}`)
      .then((d) => setDayChangeLogs(d.logs ?? []))
      .catch(() => undefined);
  };

  const refreshRows = async () => {
    if (!selectedStoreId) {
      setRows([]);
      return;
    }
    const qs = new URLSearchParams();
    qs.set("month", monthKey);
    qs.set("store_id", selectedStoreId);
    // カレンダー用は候補計算スキップ
    qs.set("include_candidates", "0");
    const d = await apiGet<{ reservations: ReservationRow[] }>(`/api/booking-v2/reservations?${qs.toString()}`);
    setRows(d.reservations ?? []);

    // 日付詳細を開いている場合は候補も取り直す
    if (selectedYmd) {
      const dayQs = new URLSearchParams();
      dayQs.set("store_id", selectedStoreId);
      dayQs.set("date", selectedYmd);
      dayQs.set("include_candidates", "1");
      try {
        const day = await apiGet<{ reservations: ReservationRow[] }>(`/api/booking-v2/reservations?${dayQs.toString()}`);
        const m = new Map<string, string[]>();
        for (const r of day.reservations ?? []) {
          if (r.trainer_candidates && r.trainer_candidates.length > 0) {
            m.set(r.id, r.trainer_candidates);
          }
        }
        setDayCandidatesById(m);
      } catch {
        // 候補は補助表示のため失敗しても一覧は維持
      }
    }
  };

  const loadDayShiftsForSelectedDate = useCallback(async () => {
    if (!selectedYmd || stores.length === 0 || !selectedStoreId) {
      setDayShiftsByStore(null);
      return;
    }
    const storeIds = [selectedStoreId];
    setDayShiftsByStore(null);
    try {
      const blocks = await Promise.all(
        storeIds.map(async (sid) => {
          const d = await apiGet<{ shifts: ShiftDto[] }>(
            `/api/admin/shifts/by-store-date?store_id=${encodeURIComponent(sid)}&date=${encodeURIComponent(selectedYmd)}`
          );
          const name = stores.find((s) => s.id === sid)?.name ?? sid;
          return { store_id: sid, store_name: name, shifts: d.shifts ?? [] };
        })
      );
      setDayShiftsByStore(blocks);
    } catch {
      setDayShiftsByStore([]);
    }
  }, [selectedYmd, selectedStoreId, stores]);

  useEffect(() => {
    void loadDayShiftsForSelectedDate();
  }, [loadDayShiftsForSelectedDate]);

  useEffect(() => {
    if (!selectedYmd || !selectedStoreId) {
      setDayEvents([]);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({ date: selectedYmd, store_id: selectedStoreId });
    apiGet<{ events: TrainerEventRow[] }>(`/api/trainer-events?${qs.toString()}`)
      .then((d) => {
        if (!cancelled) setDayEvents(d.events ?? []);
      })
      .catch(() => {
        // 予定は補助表示のため、失敗しても予約・休憩の一覧は維持する
        if (!cancelled) setDayEvents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYmd, selectedStoreId]);

  useEffect(() => {
    setErr(null);
    setRows(null);
    setDayCandidatesById(null);
    if (!selectedStoreId) {
      setRows([]);
      return;
    }
    const qs = new URLSearchParams();
    qs.set("month", monthKey);
    qs.set("store_id", selectedStoreId);
    qs.set("include_candidates", "0");
    apiGet<{ reservations: ReservationRow[] }>(`/api/booking-v2/reservations?${qs.toString()}`)
      .then((d) => setRows(d.reservations ?? []))
      .catch((e: any) => {
        setErr(String(e?.message ?? "取得に失敗しました"));
        setRows([]);
      });
  }, [monthKey, selectedStoreId]);

  // 日付詳細を開いたときだけトレーナー候補を取得（月次一覧の N+1 を避ける）
  useEffect(() => {
    if (!selectedYmd || !selectedStoreId) {
      setDayCandidatesById(null);
      return;
    }
    let cancelled = false;
    setDayCandidatesById(null);
    const qs = new URLSearchParams();
    qs.set("store_id", selectedStoreId);
    qs.set("date", selectedYmd);
    qs.set("include_candidates", "1");
    apiGet<{ reservations: ReservationRow[] }>(`/api/booking-v2/reservations?${qs.toString()}`)
      .then((d) => {
        if (cancelled) return;
        const m = new Map<string, string[]>();
        for (const r of d.reservations ?? []) {
          if (r.trainer_candidates && r.trainer_candidates.length > 0) {
            m.set(r.id, r.trainer_candidates);
          }
        }
        setDayCandidatesById(m);
      })
      .catch(() => {
        if (!cancelled) setDayCandidatesById(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYmd, selectedStoreId]);

  // 休憩追加: 初期値（店舗/日付）
  useEffect(() => {
    if (stores.length === 0) return;
    const defaultStoreId = selectedStoreId || stores[0]?.id || "";
    if (!breakStoreId) setBreakStoreId(defaultStoreId);
  }, [stores, selectedStoreId, breakStoreId]);

  useEffect(() => {
    const d = selectedYmd ?? todayYmd;
    if (!breakDateYmd) setBreakDateYmd(d);
  }, [selectedYmd, todayYmd, breakDateYmd]);

  useEffect(() => {
    if (stores.length === 0) return;
    const defaultStoreId = selectedStoreId || stores[0]?.id || "";
    if (!trialStoreId && trialOpen) setTrialStoreId(defaultStoreId);
  }, [stores, selectedStoreId, trialStoreId, trialOpen]);

  useEffect(() => {
    const d = selectedYmd ?? todayYmd;
    if (trialOpen && !trialDateYmd) setTrialDateYmd(d);
  }, [selectedYmd, todayYmd, trialOpen, trialDateYmd]);

  const openBreak = async () => {
    setBreakErr(null);
    setBreakOpen(true);
    setBreakSelected(null);
    setBreakSlots(null);
    setBreakShifts(null);
    setBreakShiftId("");
    setBusy(true);
    try {
      const d = await apiGet<{ shifts: ShiftDto[] }>(
        `/api/admin/shifts/by-store-date?store_id=${encodeURIComponent(breakStoreId)}&date=${encodeURIComponent(breakDateYmd)}`
      );
      const list = d.shifts ?? [];
      setBreakShifts(list);
      const first = list[0]?.id ?? "";
      setBreakShiftId(first);
    } catch (e: any) {
      setBreakErr(String(e?.message ?? "シフトの取得に失敗しました"));
      setBreakShifts([]);
    } finally {
      setBusy(false);
    }
  };

  function hhmmToMin(t: string): number {
    const s = String(t ?? "");
    const hh = Number(s.slice(0, 2));
    const mm = Number(s.slice(3, 5));
    if (!Number.isFinite(hh) || !Number.isFinite(mm)) return NaN;
    return hh * 60 + mm;
  }

  function minToHHMM(m: number): string {
    const hh = Math.floor(m / 60);
    const mm = m % 60;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }

  const buildBreakSlots = (shift: ShiftDto | null): Array<{ start_time: string; end_time: string }> => {
    if (!shift) return [];
    const sm = hhmmToMin(shift.start_local);
    const em = hhmmToMin(shift.end_local);
    if (!Number.isFinite(sm) || !Number.isFinite(em) || em <= sm) return [];
    const SLOT = 30;
    const out: Array<{ start_time: string; end_time: string }> = [];
    for (let m = sm; m + SLOT <= em; m += SLOT) {
      out.push({ start_time: minToHHMM(m), end_time: minToHHMM(m + SLOT) });
    }
    return out;
  };

  useEffect(() => {
    if (!breakOpen) return;
    const shift = (breakShifts ?? []).find((s) => s.id === breakShiftId) ?? null;
    setBreakSelected(null);
    setBreakSlots(buildBreakSlots(shift));
  }, [breakOpen, breakShiftId, breakShifts]);

  const saveBreak = async () => {
    if (!breakShiftId || !breakSelected) {
      setBreakErr("休憩時間を選択してください");
      return;
    }
    setBreakErr(null);
    setBusy(true);
    try {
      await apiPost(`/api/shifts/${encodeURIComponent(breakShiftId)}/breaks`, breakSelected);
      setBreakOpen(false);
      // 枠の提案に影響するので、予約一覧も更新（任意）
      await refreshRows();
      await loadDayShiftsForSelectedDate();
    } catch (e: any) {
      setBreakErr(String(e?.message ?? "休憩の追加に失敗しました"));
    } finally {
      setBusy(false);
    }
  };

  // 追加: 初期値のセット
  useEffect(() => {
    if (stores.length === 0) return;
    const defaultStoreId = selectedStoreId || stores[0]?.id || "";
    if (!addStoreId) setAddStoreId(defaultStoreId);
    if (!editStoreId && editTarget) setEditStoreId(editTarget.store_id);
  }, [stores, selectedStoreId, addStoreId, editStoreId, editTarget]);

  useEffect(() => {
    const d = selectedYmd ?? todayYmd;
    if (!addDateYmd) setAddDateYmd(d);
  }, [selectedYmd, todayYmd, addDateYmd]);

  // 会員検索（追加用）
  useEffect(() => {
    if (!addOpen || addStep !== "member") return;
    setAddErr(null);
    const q = memberQuery.trim();
    const timer = setTimeout(() => {
      apiGet<{ members: MemberRow[] }>(`/api/admin/members/search?q=${encodeURIComponent(q)}&limit=20`)
        .then((d) => setMemberResults(d.members ?? []))
        .catch((e: any) => {
          setAddErr(String(e?.message ?? "会員検索に失敗しました"));
          setMemberResults([]);
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [memberQuery, addOpen, addStep]);

  const openAdd = () => {
    setAddErr(null);
    setAddOpen(true);
    setAddStep("member");
    setMemberQuery("");
    setMemberResults(null);
    setSelectedMember(null);
    setAddSelectedSlot(null);
    setAddSlots(null);
    setAddSessionType("store");
  };

  const openTrial = () => {
    setTrialErr(null);
    setTrialOpen(true);
    setTrialStep("form");
    setTrialGuestName("");
    setTrialBlocks(true);
    setTrialTrainerId("");
    setTrialSessionType("store");
    setTrialStartTime("10:00");
    setTrialEndTime("10:30");
    const sid = selectedStoreId || stores.find(Boolean)?.id || "";
    setTrialStoreId(sid);
    setTrialDateYmd(selectedYmd ?? todayYmd);
  };

  function buildTrialStartEndUtc(): { start_at: string; end_at: string } | null {
    const ymd = trialDateYmd.trim();
    const startDt = DateTime.fromFormat(`${ymd} ${trialStartTime.trim()}`, "yyyy-MM-dd HH:mm", { zone: TZ });
    const endDt = DateTime.fromFormat(`${ymd} ${trialEndTime.trim()}`, "yyyy-MM-dd HH:mm", { zone: TZ });
    if (!startDt.isValid || !endDt.isValid || endDt <= startDt) return null;
    return { start_at: startDt.toUTC().toISO()!, end_at: endDt.toUTC().toISO()! };
  }

  const bumpTrialEndAfterStart = (startHHMM: string) => {
    const startDt = DateTime.fromFormat(`2000-01-01 ${startHHMM.trim()}`, "yyyy-MM-dd HH:mm", { zone: TZ });
    if (!startDt.isValid) return;
    const endDt = startDt.plus({ minutes: 30 });
    setTrialEndTime(endDt.toFormat("HH:mm"));
  };

  const fetchSlots = async (storeId: string, dateYmd: string, trainerId?: string) => {
    const qs = new URLSearchParams({ store_id: storeId, date: dateYmd, ignore_cutoff: "1" });
    if (trainerId) qs.set("trainer_id", trainerId);
    const list = await apiGet<Array<{ start_at: string; end_at: string }>>(`/api/booking-v2/available-slots?${qs.toString()}`);
    return list ?? [];
  };

  const startAddSlotStep = async () => {
    if (!selectedMember) {
      setAddErr("会員を選択してください");
      return;
    }
    if (!addStoreId || !addDateYmd) {
      setAddErr("店舗と日付を選択してください");
      return;
    }
    setAddErr(null);
    setBusy(true);
    setAddSlots(null);
    setAddSelectedSlot(null);
    try {
      const slots = await fetchSlots(addStoreId, addDateYmd);
      setAddSlots(slots);
      setAddStep("slot");
    } catch (e: any) {
      setAddErr(String(e?.message ?? "空き枠の取得に失敗しました"));
      setAddSlots([]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!trialOpen) {
      setTrialTrainers(null);
      return;
    }
    let cancelled = false;
    apiGet<{ trainers: Array<{ id: string; display_name: string; store_name?: string }> }>(`/api/booking-v2/trainers?all=1`)
      .then((d) => {
        if (!cancelled) setTrialTrainers(d.trainers ?? []);
      })
      .catch(() => {
        if (!cancelled) setTrialTrainers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [trialOpen]);

  const goTrialConfirm = () => {
    if (!trialGuestName.trim()) {
      setTrialErr("体験者名を入力してください");
      return;
    }
    if (!trialTrainerId) {
      setTrialErr("担当トレーナーを選択してください");
      return;
    }
    if (!trialStoreId || !trialDateYmd) {
      setTrialErr("店舗と日付を選択してください");
      return;
    }
    const range = buildTrialStartEndUtc();
    if (!range) {
      setTrialErr("開始・終了時刻を正しく入力してください（終了は開始より後）");
      return;
    }
    setTrialErr(null);
    resetActionTrainer(trialTrainerId);
    setTrialStep("confirm");
  };

  const confirmAdd = async () => {
    if (!actionTrainerId) {
      setAddErr("担当トレーナーを選んでください");
      return;
    }
    if (!addSelectedSlot || !selectedMember) {
      setAddErr("会員と時間を選択してください");
      return;
    }
    setAddErr(null);
    setBusy(true);
    try {
      await apiPost("/api/admin/reservations", {
        store_id: addStoreId,
        member_id: selectedMember.id,
        start_at: addSelectedSlot.start_at,
        end_at: addSelectedSlot.end_at,
        session_type: addSessionType,
        ...operatorPayload(),
      });
      setLastOperatorTrainerId(actionTrainerId);
      await refreshRows();
      refreshDayChangeLogs();
      setAddOpen(false);
    } catch (e: any) {
      handleOperatorError(e, setAddErr);
    } finally {
      setBusy(false);
    }
  };

  const confirmTrial = async () => {
    if (!actionTrainerId) {
      setTrialErr("担当トレーナーを選んでください");
      return;
    }
    const range = buildTrialStartEndUtc();
    if (!range || !trialGuestName.trim() || !trialTrainerId) {
      setTrialErr("入力が不足しています");
      return;
    }
    setTrialErr(null);
    setBusy(true);
    try {
      await apiPost("/api/admin/reservations", {
        store_id: trialStoreId,
        guest_name: trialGuestName.trim(),
        trainer_id: trialTrainerId,
        blocks_capacity: trialBlocks,
        start_at: range.start_at,
        end_at: range.end_at,
        session_type: trialSessionType,
        ...operatorPayload(),
      });
      setLastOperatorTrainerId(actionTrainerId);
      await refreshRows();
      refreshDayChangeLogs();
      setTrialOpen(false);
    } catch (e: any) {
      handleOperatorError(e, setTrialErr);
    } finally {
      setBusy(false);
    }
  };

  const openEdit = async (r: ReservationRow) => {
    setEditErr(null);
    resetActionTrainer(r.trainer_id);
    setEditTarget(r);
    const ymd = DateTime.fromISO(r.start_at).setZone(TZ).toISODate()!;
    setEditDateYmd(ymd);
    setEditStoreId(r.store_id);
    setEditSlots(null);
    setEditSelectedSlot(null);
    setBusy(true);
    try {
      const trainerFilter = r.member_id ? undefined : r.trainer_id ?? undefined;
      const slots = await fetchSlots(r.store_id, ymd, trainerFilter);
      setEditSlots(slots);
    } catch (e: any) {
      setEditErr(String(e?.message ?? "空き枠の取得に失敗しました"));
      setEditSlots([]);
    } finally {
      setBusy(false);
    }
  };

  const refetchEditSlots = async () => {
    if (!editTarget) return;
    if (!editStoreId || !editDateYmd) return;
    setEditErr(null);
    setBusy(true);
    setEditSlots(null);
    setEditSelectedSlot(null);
    try {
      const trainerFilter = editTarget.member_id ? undefined : editTarget.trainer_id ?? undefined;
      const slots = await fetchSlots(editStoreId, editDateYmd, trainerFilter);
      setEditSlots(slots);
    } catch (e: any) {
      setEditErr(String(e?.message ?? "空き枠の取得に失敗しました"));
      setEditSlots([]);
    } finally {
      setBusy(false);
    }
  };

  const confirmEdit = async () => {
    if (!actionTrainerId) {
      setEditErr("担当トレーナーを選んでください");
      return;
    }
    if (!editTarget || !editSelectedSlot) {
      setEditErr("変更先の時間を選択してください");
      return;
    }
    setEditErr(null);
    setBusy(true);
    try {
      await apiPatch(`/api/admin/reservations/${editTarget.id}`, {
        action: "reschedule",
        store_id: editStoreId,
        start_at: editSelectedSlot.start_at,
        end_at: editSelectedSlot.end_at,
        ...operatorPayload(),
      });
      setLastOperatorTrainerId(actionTrainerId);
      await refreshRows();
      refreshDayChangeLogs();
      setEditTarget(null);
    } catch (e: any) {
      handleOperatorError(e, setEditErr);
    } finally {
      setBusy(false);
    }
  };

  const confirmCancel = async () => {
    if (!actionTrainerId) {
      setCancelErr("担当トレーナーを選んでください");
      return;
    }
    if (!cancelTarget) return;
    setCancelErr(null);
    setBusy(true);
    try {
      const cancelled = await apiPatch<{ karte_warning?: string | null }>(`/api/admin/reservations/${cancelTarget.id}`, {
        action: "cancel",
        ...operatorPayload(),
        ...(cancelKind === "standard" ? {} : { cancel_kind: cancelKind }),
      });
      if (cancelled.karte_warning) setErr(cancelled.karte_warning);
      setLastOperatorTrainerId(actionTrainerId);
      await refreshRows();
      refreshDayChangeLogs();
      setCancelTarget(null);
    } catch (e: any) {
      handleOperatorError(e, setCancelErr);
    } finally {
      setBusy(false);
    }
  };

  const countsByYmd = useMemo(() => {
    const m = new Map<
      string,
      {
        store: number;
        online: number;
        total: number;
        byStore: Map<string, { store: number; online: number; total: number }>;
      }
    >();
    for (const r of rows ?? []) {
      const ymd = DateTime.fromISO(r.start_at).setZone(TZ).toISODate();
      if (!ymd) continue;
      const cur =
        m.get(ymd) ??
        ({
          store: 0,
          online: 0,
          total: 0,
          byStore: new Map(),
        });

      const st = String(r.session_type ?? "store");
      if (st === "online") cur.online += 1;
      else cur.store += 1;
      cur.total += 1;

      const sid = String(r.store_id ?? "");
      if (sid) {
        const prev = cur.byStore.get(sid) ?? { store: 0, online: 0, total: 0 };
        if (st === "online") prev.online += 1;
        else prev.store += 1;
        prev.total += 1;
        cur.byStore.set(sid, prev);
      }

      m.set(ymd, cur);
    }
    return m;
  }, [rows]);

  const selectedDayRows = useMemo(() => {
    if (!selectedYmd) return [];
    const list = (rows ?? []).filter((r) => DateTime.fromISO(r.start_at).setZone(TZ).toISODate() === selectedYmd);
    return list.sort((a, b) => DateTime.fromISO(a.start_at).toMillis() - DateTime.fromISO(b.start_at).toMillis());
  }, [rows, selectedYmd]);

  const monthBookingByMember = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) {
      if (!r.member_id) continue;
      if (String(r.status ?? "") === "cancelled") continue;
      m.set(r.member_id, (m.get(r.member_id) ?? 0) + 1);
    }
    return m;
  }, [rows]);

  useEffect(() => {
    if (!selectedYmd) {
      setBodyPhotoStatusByMember({});
      return;
    }
    const memberIds = [
      ...new Set(selectedDayRows.map((r) => r.member_id).filter((id): id is string => Boolean(id))),
    ];
    if (memberIds.length === 0) {
      setBodyPhotoStatusByMember({});
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams();
    qs.set("member_ids", memberIds.join(","));
    qs.set("as_of", selectedYmd);
    apiGet<{ status: Record<string, BodyPhotoStatusRow> }>(
      `/api/admin/member-body-photo-status?${qs.toString()}`
    )
      .then((d) => {
        if (!cancelled) setBodyPhotoStatusByMember(d.status ?? {});
      })
      .catch(() => {
        if (!cancelled) setBodyPhotoStatusByMember({});
      });
    return () => {
      cancelled = true;
    };
  }, [selectedYmd, selectedDayRows]);

  const dayBreakItems = useMemo((): DayBreakItem[] => {
    if (!selectedYmd || !dayShiftsByStore || dayShiftsByStore.length === 0) return [];
    const out: DayBreakItem[] = [];
    for (const block of dayShiftsByStore) {
      for (const sh of block.shifts) {
        for (const br of sh.breaks ?? []) {
          const startDt = DateTime.fromFormat(`${selectedYmd} ${br.start_time}`, "yyyy-MM-dd HH:mm", { zone: TZ });
          const startMs = startDt.isValid ? startDt.toMillis() : Number.MAX_SAFE_INTEGER;
          out.push({
            key: `break-${block.store_id}-${sh.id}-${br.id}`,
            store_id: block.store_id,
            store_name: block.store_name,
            trainer_name: sh.trainer_name || sh.trainer_id,
            start_time: br.start_time,
            end_time: br.end_time,
            startMs,
          });
        }
      }
    }
    return out;
  }, [dayShiftsByStore, selectedYmd]);

  const dayEventItems = useMemo((): DayEventItem[] => {
    if (!selectedYmd) return [];
    const trainerNameById = new Map<string, string>();
    for (const block of dayShiftsByStore ?? []) {
      for (const sh of block.shifts) {
        if (sh.trainer_id && sh.trainer_name) trainerNameById.set(sh.trainer_id, sh.trainer_name);
      }
    }
    for (const t of operatorTrainers) {
      if (t.id && t.display_name && !trainerNameById.has(t.id)) trainerNameById.set(t.id, t.display_name);
    }
    return dayEvents
      .filter((e) => e.event_date === selectedYmd)
      .map((e) => {
        const startTime = String(e.start_local ?? "").slice(0, 5);
        const endTime = String(e.end_local ?? "").slice(0, 5);
        const startDt = DateTime.fromFormat(`${selectedYmd} ${startTime}`, "yyyy-MM-dd HH:mm", { zone: TZ });
        return {
          key: `event-${e.id}`,
          title: String(e.title ?? "").trim() || "予定",
          notes: e.notes?.trim() ? e.notes.trim() : null,
          trainer_name: trainerNameById.get(e.trainer_id) ?? "",
          start_time: startTime,
          end_time: endTime,
          block_booking: Boolean(e.block_booking),
          startMs: startDt.isValid ? startDt.toMillis() : Number.MAX_SAFE_INTEGER,
        };
      });
  }, [dayEvents, dayShiftsByStore, operatorTrainers, selectedYmd]);

  const dayTimeline = useMemo((): DayTimelineEntry[] => {
    const entries: DayTimelineEntry[] = [];
    const sameSlot = (a: string, b: string) => Math.abs(DateTime.fromISO(a).toMillis() - DateTime.fromISO(b).toMillis()) < 2000;
    const openList = showOpenSlotColumn ? (openSlots ?? []) : [];
    for (const r of selectedDayRows) {
      entries.push({ kind: "reservation", sort: DateTime.fromISO(r.start_at).toMillis(), r });
    }
    for (const e of dayEventItems) {
      entries.push({ kind: "event", sort: e.startMs, e });
    }
    for (const b of dayBreakItems) {
      entries.push({ kind: "break", sort: b.startMs, b });
    }
    for (const slot of openList) {
      entries.push({
        kind: "open",
        sort: DateTime.fromISO(slot.start_at).toMillis(),
        slot,
        reports: slotReports.filter((report) => sameSlot(report.slot_start_at, slot.start_at)),
      });
    }
    for (const report of slotReports) {
      if (openList.some((slot) => sameSlot(slot.start_at, report.slot_start_at))) continue;
      entries.push({ kind: "task", sort: DateTime.fromISO(report.slot_start_at).toMillis(), report });
    }
    const kindOrder = (kind: DayTimelineEntry["kind"]) =>
      kind === "event" ? 0 : kind === "break" ? 1 : kind === "reservation" ? 2 : kind === "open" ? 3 : 4;
    entries.sort((a, b) => a.sort - b.sort || kindOrder(a.kind) - kindOrder(b.kind));
    return entries;
  }, [selectedDayRows, dayEventItems, dayBreakItems, openSlots, slotReports, showOpenSlotColumn]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs text-slate-500">
          表示月: <span className="font-mono">{monthKey}</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            onClick={() => {
              setMonth((m) => m.minus({ months: 1 }).startOf("month"));
              setSelectedYmd(null);
            }}
          >
            前月
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            onClick={() => {
              setMonth((m) => m.plus({ months: 1 }).startOf("month"));
              setSelectedYmd(null);
            }}
          >
            次月
          </button>
        </div>
      </div>

      <div className="grid gap-2 sm:max-w-xs">
        {stores.map((s) => {
          const active = s.id === selectedStoreId;
          const t = themeForStoreName(s.name);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedStoreId(s.id);
                setSelectedYmd(todayYmd);
              }}
              className={[
                "w-full rounded-xl border px-4 py-3 text-left text-sm font-semibold transition-colors",
                active ? "text-slate-900" : "bg-white text-slate-700 hover:bg-slate-50",
              ].join(" ")}
              style={
                active
                  ? { borderColor: t.accentBorder, background: t.accentSoft, boxShadow: `inset 0 0 0 1px ${t.accentBorder}` }
                  : { borderColor: "#E5E7EB" }
              }
            >
              <span className="flex items-center justify-between gap-2">
                <span>{s.name}</span>
                {(openSlotCountByStore[s.id] ?? 0) > 0 ? (
                  <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    本日空き {openSlotCountByStore[s.id]}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
        {stores.length === 0 ? <div className="text-sm text-slate-600">店舗がありません</div> : null}
        {stores.length > 0 && !selectedStoreId ? (
          <div className="text-sm font-semibold text-slate-600">上から店舗を選択してください</div>
        ) : null}
      </div>

      {err ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{err}</div> : null}

      {!selectedStoreId ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          店舗を選択すると、その店舗の予約カレンダーが表示されます。
        </div>
      ) : (
      <>
      <section
        className="rounded-2xl border bg-white p-4 shadow-sm"
        style={{ borderColor: theme.accentBorder, background: theme.accentSoft }}
      >
        <div className="flex items-center justify-between">
          <div className="text-sm font-bold text-slate-900">{month.toFormat("yyyy年M月")}</div>
          <div className="text-xs text-slate-600">タップで当日の予約を表示</div>
        </div>

        <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-slate-500">
          {["日", "月", "火", "水", "木", "金", "土"].map((w) => (
            <div key={w} className="py-1">
              {w}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1">
          {(() => {
            const first = month.startOf("month");
            const startDow = first.weekday % 7; // 0=Sun
            const daysInMonth = month.daysInMonth ?? 31;
            const cells = 42;
            return Array.from({ length: cells }, (_, idx) => {
              const dayNum = idx - startDow + 1;
              const inMonth = dayNum >= 1 && dayNum <= daysInMonth;
              const ymd = inMonth ? month.set({ day: dayNum }).toISODate()! : "";
              const meta = ymd ? countsByYmd.get(ymd) : undefined;
              const selected = ymd && selectedYmd === ymd;
              const isPast = ymd ? ymd < todayYmd : false;

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!inMonth || !ymd}
                  onClick={() => {
                    if (!ymd) return;
                    setSelectedYmd(ymd);
                  }}
                  className={[
                    "aspect-square rounded-xl border p-2 text-left transition-colors",
                    !inMonth ? "border-transparent bg-transparent" : "border-slate-200 bg-white",
                    inMonth && isPast ? "opacity-55" : "",
                    inMonth ? "hover:bg-white" : "",
                  ].join(" ")}
                  style={
                    selected
                      ? { borderColor: theme.accent, boxShadow: `0 0 0 2px ${theme.accent}33` }
                      : { borderColor: "#E5E7EB" }
                  }
                >
                  {inMonth ? (
                    <div className="h-full flex flex-col justify-between">
                      <div className="text-sm font-semibold text-slate-900">{dayNum}</div>
                      <div className="flex items-center justify-between gap-1 pt-1">
                        <div className="flex items-center gap-1">
                          <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ background: "#22C55E", opacity: (meta?.store ?? 0) > 0 ? 1 : 0.15 }}
                            title="店舗"
                          />
                          <span
                            className="inline-block h-2 w-2 rounded-full"
                            style={{ background: "#A855F7", opacity: (meta?.online ?? 0) > 0 ? 1 : 0.15 }}
                            title="オンライン"
                          />
                        </div>
                        <div className="text-[11px] font-semibold text-slate-600">{meta?.total ? meta.total : ""}</div>
                      </div>
                    </div>
                  ) : (
                    <div />
                  )}
                </button>
              );
            });
          })()}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: "#22C55E" }} />
            店舗セッション件数
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full" style={{ background: "#A855F7" }} />
            オンライン件数
          </div>
        </div>
      </section>

      {!selectedYmd ? (
        <div className="text-sm text-slate-600">カレンダーの日付をタップすると、その日の予約一覧が表示されます。</div>
      ) : (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900">
                {DateTime.fromISO(selectedYmd, { zone: TZ }).toFormat("M/d（ccc）")} の予約
              </div>
              {sakuragichoDayClosed ? (
                <div className="mt-1 text-xs font-semibold text-amber-800">{SAKURAGICHO_SAME_DAY_CLOSED_MESSAGE}</div>
              ) : null}
              {showOpenSlotColumn && (openSlots?.length ?? 0) > 0 ? (
                <div className="mt-1 text-xs font-semibold text-emerald-800">
                  {selectedYmd === todayYmd
                    ? `空き枠が ${openSlots?.length} 件あります。枠からタスクを実行すると、ゆうととテストアカウントに報告します。`
                    : `空き枠が ${openSlots?.length} 件あります。中身を確認できます。この日からは報告を送りません。`}
                </div>
              ) : null}
              {showOpenSlotColumn && !slotReportsReady ? (
                <div className="mt-1 text-xs font-semibold text-amber-800">
                  報告の保存先がまだありません。データベースへ open_slot_task_reports の追加が必要です。
                </div>
              ) : null}
              <div className="mt-1 text-[11px] text-slate-500">
                体型写真は月1回。
                <span className="mx-1 rounded-md bg-rose-100 px-1 py-0.5 font-semibold text-rose-900">写真なし</span>
                /
                <span className="mx-1 rounded-md bg-sky-100 px-1 py-0.5 font-semibold text-sky-900">今月未撮影</span>
                の会員はカルテから撮影してください。
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={openBreak}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                disabled={busy || !selectedStoreId}
              >
                ＋ 休憩追加
              </button>
              <button
                type="button"
                onClick={openTrial}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-amber-200 bg-amber-50 px-4 text-sm font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-50"
                disabled={busy || !selectedStoreId || sakuragichoDayClosed}
              >
                ＋ 体験予約
              </button>
              <button
                type="button"
                onClick={openAdd}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                disabled={busy || sakuragichoDayClosed}
              >
                ＋ 会員予約
              </button>
            </div>
          </div>

          {rows === null || dayShiftsByStore === null ? (
            <div className="text-sm text-slate-600">読み込み中…</div>
          ) : null}
          {showOpenSlotColumn && openSlots === null && rows !== null ? (
            <div className="text-xs text-slate-500">空き枠を確認しています…</div>
          ) : null}

          {rows !== null && dayShiftsByStore !== null && (!showOpenSlotColumn || openSlots !== null) && dayTimeline.length === 0 ? (
            <div className="text-sm text-slate-600">
              {showOpenSlotColumn ? "この日の予約・予定・休憩・空き枠はありません。" : "この日の予約・予定・休憩はありません。"}
            </div>
          ) : null}

          <div className="grid gap-2">
            {dayTimeline.map((entry) => {
              if (entry.kind === "event") {
                const e = entry.e;
                return (
                  <div
                    key={e.key}
                    className="rounded-2xl border border-violet-300 bg-violet-50 p-4 shadow-sm"
                    style={{ borderLeftWidth: 6, borderLeftColor: "#7C3AED" }}
                  >
                    <div className="text-sm font-bold text-violet-950">
                      {e.start_time}〜{e.end_time}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-violet-950">📌 {e.title}</span>
                      {e.block_booking ? (
                        <span className="rounded-md bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          予約ブロック中
                        </span>
                      ) : null}
                    </div>
                    {e.trainer_name ? <div className="mt-1 text-xs text-violet-900">{e.trainer_name}</div> : null}
                    {e.notes ? <div className="mt-1 whitespace-pre-line text-xs text-violet-900">{e.notes}</div> : null}
                  </div>
                );
              }
              if (entry.kind === "break") {
                const b = entry.b;
                return (
                  <div
                    key={b.key}
                    className="rounded-2xl border border-amber-200 bg-amber-50/90 p-4 shadow-sm"
                    style={{ borderLeftWidth: 6, borderLeftColor: "#F59E0B" }}
                  >
                    <div className="text-sm font-bold text-amber-950">
                      {b.start_time}〜{b.end_time}
                    </div>
                    <div className="mt-1 text-xs font-semibold text-amber-950">☕ トレーナー休憩</div>
                    <div className="mt-1 text-xs text-amber-900">{b.trainer_name}</div>
                  </div>
                );
              }
              if (entry.kind === "open") {
                const slot = entry.slot;
                return (
                  <div
                    key={`open-${slot.start_at}`}
                    className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/80 p-4 shadow-sm"
                    style={{ borderLeftWidth: 6, borderLeftColor: "#059669" }}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="text-sm font-bold text-emerald-950">
                          {DateTime.fromISO(slot.start_at).setZone(TZ).toFormat("HH:mm")}〜
                          {DateTime.fromISO(slot.end_at).setZone(TZ).toFormat("HH:mm")}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-emerald-900">空き枠</div>
                        {entry.reports.length > 0 ? (
                          <div className="mt-2 space-y-1">
                            {entry.reports.map((report) => (
                              <div key={report.id} className="text-xs text-emerald-950">
                                報告済み: {report.task_label}
                                {report.operator_name ? `（${report.operator_name}）` : ""}
                                {report.detail ? <span className="mt-1 block whitespace-pre-line">{report.detail}</span> : null}
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => setTaskSlot(slot)}
                        className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800"
                      >
                        {selectedYmd === todayYmd ? "タスクを選ぶ" : "中身を見る"}
                      </button>
                    </div>
                  </div>
                );
              }
              if (entry.kind === "task") {
                const report = entry.report;
                return (
                  <div
                    key={report.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-sm"
                    style={{ borderLeftWidth: 6, borderLeftColor: "#059669" }}
                  >
                    <div className="text-sm font-bold text-slate-900">
                      {DateTime.fromISO(report.slot_start_at).setZone(TZ).toFormat("HH:mm")}〜
                      {DateTime.fromISO(report.slot_end_at).setZone(TZ).toFormat("HH:mm")}
                    </div>
                    <div className="mt-1 text-xs font-semibold text-slate-700">タスク報告: {report.task_label}</div>
                    <div className="mt-1 text-xs text-slate-600">
                      {report.operator_name || "担当"}
                      {report.member_label ? ` / ${report.member_label}` : ""}
                    </div>
                    {report.detail ? <div className="mt-1 whitespace-pre-line text-xs text-slate-700">{report.detail}</div> : null}
                  </div>
                );
              }
              const r = entry.r;
              const sa = reservationAccent(stores, r);
              const stopLabel = r.member_id ? memberStopLabel(r) : null;
              const candidates = r.trainer_candidates ?? dayCandidatesById?.get(r.id);
              const trainerText =
                r.trainer_name ||
                (candidates && candidates.length > 0 ? `候補: ${candidates.join(" / ")}` : "-");
              return (
                <div
                  key={r.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  style={{ borderLeftWidth: 6, borderLeftColor: sa.border, background: sa.soft }}
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {DateTime.fromISO(r.start_at).setZone(TZ).toFormat("HH:mm")}〜
                        {DateTime.fromISO(r.end_at).setZone(TZ).toFormat("HH:mm")}
                      </div>
                      {stopLabel ? (
                        <div className="mt-1">
                          <BookingStopGlanceMark label={stopLabel} />
                        </div>
                      ) : null}
                      <div className="mt-1 text-xs font-semibold text-slate-700">
                        {sessionTypeBadge(r.session_type)}
                        {!r.member_id ? (
                          <span className="ml-2 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900">体験</span>
                        ) : null}
                        {r.blocks_capacity === false ? (
                          <span className="ml-2 rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-800">枠未確保</span>
                        ) : null}
                        {r.member_id && String(r.session_type ?? "store") !== "online"
                          ? bodyPhotoBadge(bodyPhotoStatusByMember[r.member_id])
                          : null}
                        {r.member_id &&
                        isLowBookingMotivationNeed(monthBookingByMember.get(r.member_id) ?? 0) ? (
                          <span className={`ml-2 ${lowBookingMotivationBadgeClass(monthBookingByMember.get(r.member_id) ?? 0)}`}>
                            {lowBookingMotivationBadgeLabel(monthBookingByMember.get(r.member_id) ?? 0)}
                          </span>
                        ) : null}
                        {formatPreSessionFormatBadge(r.pre_session?.session_format) ? (
                          <span className="ml-2 rounded-md bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-950">
                            {formatPreSessionFormatBadge(r.pre_session?.session_format)}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        トレーナー: {trainerText} / 店舗: {r.store_name || r.store_id}
                      </div>
                      <div className="mt-1 text-xs text-slate-500">
                        {r.member_id ? (
                          <>
                            会員: {r.member_code || r.member_id}
                            {r.member_name ? `（${r.member_name}）` : ""}
                          </>
                        ) : (
                          <>体験: {String(r.guest_name ?? "").trim() || "（名前なし）"}</>
                        )}
                      </div>
                      {r.pre_session?.request_focus?.trim() ? (
                        <div className="mt-1 text-xs font-semibold text-slate-800">
                          希望部位: {r.pre_session.request_focus.trim()}
                        </div>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                        disabled={busy || sakuragichoDayClosed}
                      >
                        予約変更
                      </button>
                      {staffCanCancelReservation(r.start_at, DateTime.now().toISO() ?? "") ? (
                        isSessionOnLocalDate(r.start_at, DateTime.now().toISO() ?? "") ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setCancelErr(null);
                                resetActionTrainer(r.trainer_id);
                                setCancelKind("same_day");
                                setCancelTarget(r);
                              }}
                              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50"
                              disabled={busy}
                            >
                              当日キャンセル
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCancelErr(null);
                                resetActionTrainer(r.trainer_id);
                                setCancelKind("no_show");
                                setCancelTarget(r);
                              }}
                              className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-amber-200 bg-white px-4 text-sm font-semibold text-amber-800 hover:bg-amber-50"
                              disabled={busy}
                            >
                              未来店
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelErr(null);
                              resetActionTrainer(r.trainer_id);
                              setCancelKind("standard");
                              setCancelTarget(r);
                            }}
                            className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50"
                            disabled={busy}
                          >
                            キャンセル
                          </button>
                        )
                      ) : null}
                      {r.member_id ? (
                        <a
                          href={`/admin/dashboard/members/${r.member_id}`}
                          className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                        >
                          カルテを見る
                        </a>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {(() => {
            const logs = dayChangeLogs.filter((l) => (l.after_store_id ?? l.before_store_id) === selectedStoreId);
            return (
              <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div className="text-xs font-semibold text-slate-700">この日のキャンセル・時間変更</div>
                <div className="mt-2 space-y-1">
                  {logs.length > 0 ? (
                    logs.map((l) => (
                      <div key={l.id} className="text-xs text-slate-800">
                        {l.summary}
                      </div>
                    ))
                  ) : (
                    <div className="text-xs text-slate-500">この日の操作記録はまだありません</div>
                  )}
                </div>
              </div>
            );
          })()}
        </section>
      )}
      </>
      )}

      {taskSlot && selectedStoreId ? (
        <OpenSlotTaskPanel
          storeId={selectedStoreId}
          storeName={selectedStoreName}
          reviewOnly={selectedYmd !== todayYmd}
          slot={taskSlot}
          reservations={selectedDayRows}
          trainers={operatorTrainers}
          defaultTrainerId={lastOperatorTrainerId}
          onClose={() => setTaskSlot(null)}
          onDone={() => {
            setSlotReload((n) => n + 1);
            void refreshRows();
            refreshDayChangeLogs();
          }}
        />
      ) : null}

      {/* 予約追加モーダル */}
      {addOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-lg">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-slate-900">会員予約を追加</div>
              <button
                type="button"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                onClick={() => setAddOpen(false)}
                disabled={busy}
              >
                閉じる
              </button>
            </div>

            {addErr ? <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{addErr}</div> : null}

            <div className="mt-4">
              <div className="text-xs font-semibold text-slate-700">ステップ</div>
              <div className="mt-1 text-sm text-slate-800">
                {addStep === "member" ? "会員を選ぶ" : addStep === "slot" ? "店舗・日時・枠" : "確認"}
              </div>
            </div>

            {addStep === "member" ? (
              <div className="mt-4 space-y-3">
                <div>
                  <div className="text-xs font-semibold text-slate-700">会員検索</div>
                  <input
                    value={memberQuery}
                    onChange={(e) => setMemberQuery(e.target.value)}
                    placeholder="会員番号 / 氏名 / メール"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-[16px] outline-none focus:border-slate-400"
                  />
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                  {memberResults === null ? (
                    <div className="px-2 py-3 text-sm text-slate-600">検索ワードを入力してください（未入力でも一覧が出ます）</div>
                  ) : memberResults.length === 0 ? (
                    <div className="px-2 py-3 text-sm text-slate-600">該当する会員がいません。</div>
                  ) : (
                    <div className="max-h-[320px] overflow-auto">
                      {memberResults.map((m) => {
                        const active = selectedMember?.id === m.id;
                        const stopLabel = memberStopLabel(m);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              setSelectedMember(m);
                              setAddErr(null);
                            }}
                            className={[
                              "w-full rounded-xl border px-3 py-3 text-left transition-colors",
                              active ? "border-slate-400 bg-white" : "border-transparent bg-transparent hover:bg-white",
                            ].join(" ")}
                          >
                            <div className="text-sm font-semibold text-slate-900">
                              {m.member_code} {m.name ? `（${m.name}）` : ""}
                            </div>
                            {stopLabel ? (
                              <div className="mt-1">
                                <BookingStopGlanceMark label={stopLabel} />
                              </div>
                            ) : null}
                            <div className="mt-1 text-xs text-slate-500 break-all">{m.email ?? ""}</div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={startAddSlotStep}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
                    disabled={busy || !selectedMember}
                  >
                    次へ
                  </button>
                </div>
              </div>
            ) : null}

            {addStep === "slot" ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="text-xs font-semibold text-slate-700">会員</div>
                  <div className="flex flex-wrap items-center gap-2 text-sm text-slate-900">
                    <span>
                      {selectedMember?.member_code} {selectedMember?.name ? `（${selectedMember.name}）` : ""}
                    </span>
                    {memberStopLabel(selectedMember) ? (
                      <BookingStopGlanceMark label={memberStopLabel(selectedMember) ?? ""} />
                    ) : null}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-700">店舗</div>
                    <select
                      value={addStoreId}
                      onChange={(e) => setAddStoreId(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                    >
                      {(stores ?? []).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-700">日付</div>
                    <input
                      type="date"
                      value={addDateYmd}
                      onChange={(e) => setAddDateYmd(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-700">セッション種別</div>
                    <select
                      value={addSessionType}
                      onChange={(e) => setAddSessionType((e.target.value as any) === "online" ? "online" : "store")}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                    >
                      <option value="store">🏠 店舗</option>
                      <option value="online">💻 オンライン</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-600">空き時間をタップしてください（30分）</div>
                  <button
                    type="button"
                    onClick={async () => {
                      setAddErr(null);
                      setBusy(true);
                      setAddSlots(null);
                      setAddSelectedSlot(null);
                      try {
                        const slots = await fetchSlots(addStoreId, addDateYmd);
                        setAddSlots(slots);
                      } catch (e: any) {
                        setAddErr(String(e?.message ?? "空き枠の取得に失敗しました"));
                        setAddSlots([]);
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    disabled={busy}
                  >
                    再取得
                  </button>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3">
                  {addSlots === null ? (
                    <div className="text-sm text-slate-600">読み込み中…</div>
                  ) : addSlots.length === 0 ? (
                    <div className="text-sm text-slate-600">空き枠がありません。</div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {addSlots.map((s) => {
                        const start = DateTime.fromISO(s.start_at).setZone(TZ).toFormat("HH:mm");
                        const end = DateTime.fromISO(s.end_at).setZone(TZ).toFormat("HH:mm");
                        const active = addSelectedSlot?.start_at === s.start_at && addSelectedSlot?.end_at === s.end_at;
                        return (
                          <button
                            key={`${s.start_at}|${s.end_at}`}
                            type="button"
                            onClick={() => {
                              setAddSelectedSlot(s);
                              resetActionTrainer();
                              setAddStep("confirm");
                              setAddErr(null);
                            }}
                            className={[
                              "rounded-xl border px-3 py-3 text-sm font-semibold",
                              active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50",
                            ].join(" ")}
                          >
                            {start}〜{end}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddStep("member");
                      setAddErr(null);
                    }}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    disabled={busy}
                  >
                    戻る
                  </button>
                </div>
              </div>
            ) : null}

            {addStep === "confirm" ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="text-xs font-semibold text-slate-700">この内容で予約を確定しますか？</div>
                  <div className="mt-2 text-sm text-slate-900">
                    <div>店舗：{(stores ?? []).find((s) => s.id === addStoreId)?.name ?? addStoreId}</div>
                    <div>
                      日時：
                      {addSelectedSlot
                        ? `${DateTime.fromISO(addSelectedSlot.start_at).setZone(TZ).toFormat("M/d（ccc） HH:mm")}〜${DateTime.fromISO(addSelectedSlot.end_at)
                            .setZone(TZ)
                            .toFormat("HH:mm")}`
                        : ""}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span>
                        会員：{selectedMember?.member_code} {selectedMember?.name ? `（${selectedMember.name}）` : ""}
                      </span>
                      {memberStopLabel(selectedMember) ? (
                        <BookingStopGlanceMark label={memberStopLabel(selectedMember) ?? ""} />
                      ) : null}
                    </div>
                    <div>セッション種別：{addSessionType === "online" ? "オンライン" : "店舗"}</div>
                  </div>
                  <div className="mt-2 text-xs text-slate-600">確定後、LINE連携済みの会員には確定LINEを送信します。</div>
                </div>

                <OperatorTrainerFields
                  trainers={operatorTrainers}
                  trainerId={actionTrainerId}
                  onTrainerId={(id) => {
                    setActionTrainerId(id);
                    setActionNeedPassword(false);
                    setActionPassword("");
                  }}
                  password={actionPassword}
                  onPassword={setActionPassword}
                  needPassword={actionNeedPassword}
                  disabled={busy}
                />

                <div className="flex justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAddStep("slot");
                      setAddErr(null);
                    }}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    disabled={busy}
                  >
                    戻る
                  </button>
                  <button
                    type="button"
                    onClick={confirmAdd}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
                    disabled={busy || !actionTrainerId || (actionNeedPassword && !actionPassword)}
                  >
                    確定
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 体験予約モーダル（休憩追加と同様に別操作） */}
      {trialOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-lg">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-slate-900">体験予約を追加</div>
              <button
                type="button"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                onClick={() => setTrialOpen(false)}
                disabled={busy}
              >
                閉じる
              </button>
            </div>

            {trialErr ? (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{trialErr}</div>
            ) : null}

            <div className="mt-4">
              <div className="text-xs font-semibold text-slate-700">ステップ</div>
              <div className="mt-1 text-sm text-slate-800">{trialStep === "form" ? "日時・内容を入力" : "確認"}</div>
            </div>

            {trialStep === "form" ? (
              <div className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-700">店舗（開催店舗）</div>
                    <select
                      value={trialStoreId}
                      onChange={(e) => {
                        setTrialStoreId(e.target.value);
                        setTrialErr(null);
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                    >
                      {(stores ?? []).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-700">日付</div>
                    <input
                      type="date"
                      value={trialDateYmd}
                      onChange={(e) => setTrialDateYmd(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                    />
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-700">開始時刻</div>
                    <input
                      type="time"
                      value={trialStartTime}
                      onChange={(e) => {
                        const v = e.target.value;
                        setTrialStartTime(v);
                        bumpTrialEndAfterStart(v);
                        setTrialErr(null);
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                    />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-700">終了時刻</div>
                    <input
                      type="time"
                      value={trialEndTime}
                      onChange={(e) => {
                        setTrialEndTime(e.target.value);
                        setTrialErr(null);
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                    />
                  </div>
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-700">体験者名（表示名）</div>
                  <input
                    value={trialGuestName}
                    onChange={(e) => setTrialGuestName(e.target.value)}
                    placeholder="例）山田 太郎（お試し）"
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-[16px] outline-none focus:border-slate-400"
                  />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-700">担当トレーナー（全店舗から選択）</div>
                  <select
                    value={trialTrainerId}
                    onChange={(e) => setTrialTrainerId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                  >
                    <option value="">選択してください</option>
                    {(trialTrainers ?? []).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.display_name}
                      </option>
                    ))}
                  </select>
                  {trialTrainers && trialTrainers.length === 0 ? (
                    <div className="mt-1 text-xs text-amber-700">アクティブなトレーナーが取得できませんでした。</div>
                  ) : null}
                </div>
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
                  <input type="checkbox" checked={trialBlocks} onChange={(e) => setTrialBlocks(e.target.checked)} className="mt-1" />
                  <span>
                    <span className="text-sm font-semibold text-slate-900">公開予約の枠を確保する</span>
                    <span className="mt-0.5 block text-xs text-slate-600">
                      オフにするとメモのみ（空き枠計算に載りません）。シフト外の時間でも登録できます。
                    </span>
                  </span>
                </label>
                <div>
                  <div className="text-xs font-semibold text-slate-700">セッション種別</div>
                  <select
                    value={trialSessionType}
                    onChange={(e) => setTrialSessionType((e.target.value as any) === "online" ? "online" : "store")}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                  >
                    <option value="store">🏠 店舗</option>
                    <option value="online">💻 オンライン</option>
                  </select>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={goTrialConfirm}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
                    disabled={busy || !trialGuestName.trim() || !trialTrainerId}
                  >
                    内容確認へ →
                  </button>
                </div>
              </div>
            ) : null}

            {trialStep === "confirm" ? (
              <div className="mt-4 space-y-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="text-xs font-semibold text-slate-700">この内容で体験予約を確定しますか？</div>
                  <div className="mt-2 text-sm text-slate-900">
                    <div>店舗：{(stores ?? []).find((s) => s.id === trialStoreId)?.name ?? trialStoreId}</div>
                    <div>
                      日時：
                      {(() => {
                        const r = buildTrialStartEndUtc();
                        if (!r) return "—";
                        return `${DateTime.fromISO(r.start_at).setZone(TZ).toFormat("M/d（ccc） HH:mm")}〜${DateTime.fromISO(r.end_at)
                          .setZone(TZ)
                          .toFormat("HH:mm")}`;
                      })()}
                    </div>
                    <div>体験者：{trialGuestName.trim()}</div>
                    <div className="text-xs text-slate-600">
                      担当：{(trialTrainers ?? []).find((t) => t.id === trialTrainerId)?.display_name ?? "—"} / 枠を確保:{" "}
                      {trialBlocks ? "はい" : "いいえ"}
                    </div>
                    <div>セッション種別：{trialSessionType === "online" ? "オンライン" : "店舗"}</div>
                  </div>
                  <div className="mt-2 text-xs text-slate-600">
                    会員向けLINE通知は送信されません。トレーナー給与には体験分の時間が時給に加算されます。
                  </div>
                </div>
                <OperatorTrainerFields
                  trainers={operatorTrainers}
                  trainerId={actionTrainerId}
                  onTrainerId={(id) => {
                    setActionTrainerId(id);
                    setActionNeedPassword(false);
                    setActionPassword("");
                  }}
                  password={actionPassword}
                  onPassword={setActionPassword}
                  needPassword={actionNeedPassword}
                  disabled={busy}
                />
                <div className="flex justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTrialStep("form");
                      setTrialErr(null);
                    }}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                    disabled={busy}
                  >
                    戻る
                  </button>
                  <button
                    type="button"
                    onClick={confirmTrial}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
                    disabled={busy || !actionTrainerId || (actionNeedPassword && !actionPassword)}
                  >
                    確定
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* 予約変更モーダル */}
      {editTarget ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-lg">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-slate-900">予約変更</div>
              <button
                type="button"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                onClick={() => setEditTarget(null)}
                disabled={busy}
              >
                閉じる
              </button>
            </div>

            {editErr ? <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{editErr}</div> : null}

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="text-xs font-semibold text-slate-700">現在の予約</div>
              <div className="mt-1 text-sm text-slate-900">
                <div>店舗：{editTarget.store_name || editTarget.store_id}</div>
                <div>
                  日時：
                  {DateTime.fromISO(editTarget.start_at).setZone(TZ).toFormat("M/d（ccc） HH:mm")}〜
                  {DateTime.fromISO(editTarget.end_at).setZone(TZ).toFormat("HH:mm")}
                </div>
                <div>
                  {editTarget.member_id ? (
                    <>
                      会員：{editTarget.member_code || editTarget.member_id}
                      {editTarget.member_name ? `（${editTarget.member_name}）` : ""}
                    </>
                  ) : (
                    <>体験：{String(editTarget.guest_name ?? "").trim() || "—"}</>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <div className="text-xs font-semibold text-slate-700">店舗</div>
                <select
                  value={editStoreId}
                  onChange={(e) => {
                    setEditStoreId(e.target.value);
                    setEditSelectedSlot(null);
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                  disabled={busy}
                >
                  {(stores ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700">日付</div>
                <input
                  type="date"
                  value={editDateYmd}
                  onChange={(e) => setEditDateYmd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                  disabled={busy}
                />
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between gap-2">
              <div className="text-xs text-slate-600">その日の空き時間をタップしてください</div>
              <button
                type="button"
                onClick={refetchEditSlots}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                disabled={busy}
              >
                空き枠を取得
              </button>
            </div>

            <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
              {editSlots === null ? (
                <div className="text-sm text-slate-600">読み込み中…</div>
              ) : editSlots.length === 0 ? (
                <div className="text-sm text-slate-600">空き枠がありません。</div>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {editSlots.map((s) => {
                    const start = DateTime.fromISO(s.start_at).setZone(TZ).toFormat("HH:mm");
                    const end = DateTime.fromISO(s.end_at).setZone(TZ).toFormat("HH:mm");
                    const active = editSelectedSlot?.start_at === s.start_at && editSelectedSlot?.end_at === s.end_at;
                    return (
                      <button
                        key={`${s.start_at}|${s.end_at}`}
                        type="button"
                        onClick={() => setEditSelectedSlot(s)}
                        className={[
                          "rounded-xl border px-3 py-3 text-sm font-semibold",
                          active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50",
                        ].join(" ")}
                      >
                        {start}〜{end}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="text-xs font-semibold text-slate-700">確認</div>
              <div className="mt-1 text-sm text-slate-900">
                <div>店舗：{(stores ?? []).find((s) => s.id === editStoreId)?.name ?? editStoreId}</div>
                <div>
                  時間：
                  {editSelectedSlot
                    ? `${DateTime.fromISO(editSelectedSlot.start_at).setZone(TZ).toFormat("M/d（ccc） HH:mm")}〜${DateTime.fromISO(editSelectedSlot.end_at)
                        .setZone(TZ)
                        .toFormat("HH:mm")}`
                    : "未選択"}
                </div>
                <div>
                  {editTarget.member_id ? (
                    <>
                      会員：{editTarget.member_code || editTarget.member_id}
                      {editTarget.member_name ? `（${editTarget.member_name}）` : ""}
                    </>
                  ) : (
                    <>体験：{String(editTarget.guest_name ?? "").trim() || "—"}</>
                  )}
                </div>
              </div>
              <div className="mt-2 text-xs text-slate-600">
                {editTarget.member_id
                  ? "確定後、履歴に担当トレーナー名を残し、LINE連携済みの会員には担当トレーナー名付きの変更LINEを送ります。"
                  : "体験予約のため会員向けLINEは送信されません。担当トレーナーは履歴に残ります。"}
              </div>
            </div>

            <div className="mt-4">
              <OperatorTrainerFields
                trainers={operatorTrainers}
                trainerId={actionTrainerId}
                onTrainerId={(id) => {
                  setActionTrainerId(id);
                  setActionNeedPassword(false);
                  setActionPassword("");
                }}
                password={actionPassword}
                onPassword={setActionPassword}
                needPassword={actionNeedPassword}
                disabled={busy}
              />
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={confirmEdit}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800"
                disabled={busy || !editSelectedSlot || !actionTrainerId || (actionNeedPassword && !actionPassword)}
              >
                この時間に変更しますか？ → 確定
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* キャンセルモーダル */}
      {cancelTarget ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-lg space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-slate-900">{cancelKind === "no_show" ? "未来店" : "予約のキャンセル"}</div>
              <button
                type="button"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                onClick={() => setCancelTarget(null)}
                disabled={busy}
              >
                閉じる
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <div className="text-xs font-semibold text-slate-700">店舗</div>
              <div className="text-sm text-slate-900">{cancelTarget.store_name || cancelTarget.store_id}</div>
              <div className="mt-2 text-xs font-semibold text-slate-700">日時</div>
              <div className="text-sm text-slate-900">
                {DateTime.fromISO(cancelTarget.start_at).setZone(TZ).toFormat("M/d（ccc）")}{" "}
                {DateTime.fromISO(cancelTarget.start_at).setZone(TZ).toFormat("HH:mm")}〜
                {DateTime.fromISO(cancelTarget.end_at).setZone(TZ).toFormat("HH:mm")}
              </div>
              <div className="mt-2 text-xs font-semibold text-slate-700">会員</div>
              <div className="text-sm text-slate-900">
                {cancelTarget.member_code || cancelTarget.member_id}
                {cancelTarget.member_name ? `（${cancelTarget.member_name}）` : ""}
              </div>
              <div className="mt-2 text-xs text-slate-600">
                {cancelKind === "no_show"
                  ? "未来店として予約を消化し、カルテに残します。カルテ送信率の分母には入れません。"
                  : cancelKind === "same_day"
                    ? "当日キャンセルとして予約を消化し、カルテに残します。カルテ送信率の分母には入れません。"
                    : "この予約をキャンセルしますか？担当トレーナーを選ぶと、履歴と会員のLINEに名前が残ります。"}
              </div>
            </div>

            <OperatorTrainerFields
              trainers={operatorTrainers}
              trainerId={actionTrainerId}
              onTrainerId={(id) => {
                setActionTrainerId(id);
                setActionNeedPassword(false);
                setActionPassword("");
              }}
              password={actionPassword}
              onPassword={setActionPassword}
              needPassword={actionNeedPassword}
              disabled={busy}
            />

            {cancelErr ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{cancelErr}</div> : null}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                disabled={busy}
              >
                やめる
              </button>
              <button
                type="button"
                onClick={confirmCancel}
                className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-red-200 bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700"
                disabled={busy || !actionTrainerId || (actionNeedPassword && !actionPassword)}
              >
                {cancelKind === "no_show" ? "未来店として記録" : cancelKind === "same_day" ? "当日キャンセルとして記録" : "キャンセル確定"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 休憩追加モーダル */}
      {breakOpen ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-lg space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-bold text-slate-900">休憩追加（30分）</div>
              <button
                type="button"
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                onClick={() => setBreakOpen(false)}
                disabled={busy}
              >
                閉じる
              </button>
            </div>

            {breakErr ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{breakErr}</div> : null}

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <div className="text-xs font-semibold text-slate-700">店舗</div>
                <select
                  value={breakStoreId}
                  onChange={(e) => setBreakStoreId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                  disabled={busy}
                >
                  {(stores ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-700">日付</div>
                <input
                  type="date"
                  value={breakDateYmd}
                  onChange={(e) => setBreakDateYmd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                  disabled={busy}
                />
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={openBreak}
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                  disabled={busy}
                >
                  シフト再取得
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 space-y-2">
              <div className="text-xs font-semibold text-slate-700">トレーナー（出勤シフト）</div>
              {breakShifts === null ? <div className="text-sm text-slate-600">読み込み中…</div> : null}
              {breakShifts !== null && breakShifts.length === 0 ? (
                <div className="text-sm text-slate-600">この日のシフトがありません。</div>
              ) : null}
              {breakShifts && breakShifts.length > 0 ? (
                <select
                  value={breakShiftId}
                  onChange={(e) => setBreakShiftId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-[16px]"
                  disabled={busy}
                >
                  {breakShifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.trainer_name || s.trainer_id}（{String(s.start_local).slice(0, 5)}〜{String(s.end_local).slice(0, 5)}）
                    </option>
                  ))}
                </select>
              ) : null}
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="text-xs text-slate-600">休憩時間（30分）をタップしてください</div>
              {breakSlots === null ? <div className="text-sm text-slate-600">候補を生成中…</div> : null}
              {breakSlots !== null && breakSlots.length === 0 ? (
                <div className="text-sm text-slate-600">候補がありません。</div>
              ) : null}
              {breakSlots && breakSlots.length > 0 ? (
                <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {breakSlots.map((s) => {
                    const active = breakSelected?.start_time === s.start_time && breakSelected?.end_time === s.end_time;
                    return (
                      <button
                        key={`${s.start_time}|${s.end_time}`}
                        type="button"
                        onClick={() => setBreakSelected(s)}
                        className={[
                          "rounded-xl border px-3 py-3 text-sm font-semibold",
                          active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50",
                        ].join(" ")}
                      >
                        {s.start_time}〜{s.end_time}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={saveBreak}
                disabled={busy || !breakSelected}
                className="rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy ? "保存中…" : "休憩を追加する"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
