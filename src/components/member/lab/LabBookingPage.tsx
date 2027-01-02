"use client";

import { LabBottomNav } from "@/components/member/lab/LabBottomNav";
import { LabError, LabPageSkeleton } from "@/components/member/lab/LabChrome";
import {
  getMemberRescheduleEligibility,
  isCrossDayRescheduleDateDisabled,
  type MemberRescheduleEligibility,
} from "@/lib/memberReschedule";
import {
  historyReservations,
  historyStatus,
  mondayCalendarCells,
  reservationYmd,
  reservedDatesInMonth,
  sameSlot,
  sessionMinutes,
  trainerLabel,
  upcomingReservations,
  type LabScheduleReservation,
} from "@/lib/memberLabSchedule";
import { CalendarDays, Check, ChevronLeft, ChevronRight, MapPin, X } from "lucide-react";
import { DateTime } from "luxon";
import { useEffect, useMemo, useState } from "react";

const TZ = "Asia/Tokyo";
const DOW = ["月", "火", "水", "木", "金", "土", "日"];
const DOW_FULL = ["月", "火", "水", "木", "金", "土", "日"];

type ScheduleResponse = {
  email: string | null;
  ticketKoma: number;
  ticketExpiryText: string | null;
  remainingBookable: number | null;
  visitDates: string[];
  reservations: LabScheduleReservation[];
};

type Slot = {
  start_at: string;
  end_at: string;
  trainers?: Array<{ id: string; display_name: string }>;
};

type View = "list" | "change" | "confirm" | "done";

function dowLabel(dt: DateTime): string {
  return DOW_FULL[dt.weekday - 1] ?? "";
}

function formatDay(startAt: string): string {
  const dt = DateTime.fromISO(startAt).setZone(TZ);
  return `${dt.toFormat("M月d日")}（${dowLabel(dt)}）`;
}

function formatTime(startAt: string, endAt: string): string {
  const start = DateTime.fromISO(startAt).setZone(TZ);
  const end = DateTime.fromISO(endAt).setZone(TZ);
  return `${start.toFormat("HH:mm")}〜${end.toFormat("HH:mm")}`;
}

async function readJson<T>(res: Response): Promise<T> {
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? "処理に失敗しました");
  return json as T;
}

export function LabBookingPage({ phase1Pilot = false }: { phase1Pilot?: boolean }) {
  const [data, setData] = useState<ScheduleResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(() => DateTime.now().setZone(TZ).startOf("month"));
  const [selectedYmd, setSelectedYmd] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [ticketBusy, setTicketBusy] = useState(false);
  const [ticketMsg, setTicketMsg] = useState<string | null>(null);

  const [view, setView] = useState<View>("list");
  const [target, setTarget] = useState<LabScheduleReservation | null>(null);
  const [eligibility, setEligibility] = useState<MemberRescheduleEligibility | null>(null);
  const [changeMonth, setChangeMonth] = useState(() => DateTime.now().setZone(TZ).startOf("month"));
  const [changeDays, setChangeDays] = useState<Array<{ date: string; slotCount: number }> | null>(null);
  const [changeDate, setChangeDate] = useState("");
  const [changeSlots, setChangeSlots] = useState<Slot[] | null>(null);
  const [changeSlot, setChangeSlot] = useState<Slot | null>(null);
  const [changeBusy, setChangeBusy] = useState(false);
  const [changeErr, setChangeErr] = useState<string | null>(null);
  const [done, setDone] = useState<{ start_at: string; end_at: string; store_name: string } | null>(null);

  const [cancelTarget, setCancelTarget] = useState<LabScheduleReservation | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelErr, setCancelErr] = useState<string | null>(null);

  const nowIso = useMemo(() => DateTime.now().toISO() ?? new Date().toISOString(), [data]);

  async function fetchSchedule(onShift: boolean) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      return await fetch(`/api/member/lab-schedule${onShift ? "" : "?on_shift=0"}`, {
        cache: "no-store",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async function loadSchedule(isCancelled: () => boolean = () => false) {
    const litePromise = fetchSchedule(false);
    const fullPromise = fetchSchedule(true);
    const first = await litePromise;
    if (isCancelled()) return;
    if (first.status === 401) {
      window.location.replace("/login?lab=1&next=/member/reservations");
      return;
    }
    if (first.status === 404) {
      window.location.replace("/member");
      return;
    }
    const lite = await readJson<ScheduleResponse>(first);
    if (isCancelled()) return;
    setData(lite);
    setLoading(false);

    try {
      const fullRes = await fullPromise;
      if (isCancelled() || fullRes.status === 401 || fullRes.status === 404) return;
      const full = await readJson<ScheduleResponse>(fullRes);
      if (!isCancelled()) setData(full);
    } catch {
      // 担当名の追記に失敗しても、予約一覧はそのまま出す
    }
  }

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
    let cancelled = false;
    setLoading(true);
    loadSchedule(() => cancelled)
      .catch((e: unknown) => {
        if (cancelled) return;
        const aborted = e instanceof DOMException && e.name === "AbortError";
        setError(aborted ? "読み込みが終わりませんでした" : e instanceof Error ? e.message : "予約を読み込めませんでした");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const upcoming = useMemo(() => upcomingReservations(data?.reservations ?? [], nowIso), [data, nowIso]);
  const history = useMemo(() => historyReservations(data?.reservations ?? [], nowIso), [data, nowIso]);
  const reserved = useMemo(
    () => new Set(reservedDatesInMonth(data?.reservations ?? [], month.toFormat("yyyy-MM"))),
    [data, month]
  );
  const visited = useMemo(() => new Set(data?.visitDates ?? []), [data]);
  const todayYmd = DateTime.now().setZone(TZ).toISODate() ?? "";
  const cells = mondayCalendarCells(month);
  const selectedReservations = (data?.reservations ?? []).filter((row) => reservationYmd(row.start_at) === selectedYmd);

  useEffect(() => {
    if (view !== "change" || !target || !eligibility?.ok || eligibility.mode !== "cross_day") return;
    let cancelled = false;
    setChangeBusy(true);
    setChangeErr(null);
    const email = data?.email?.trim() ? `&email=${encodeURIComponent(data.email.trim())}` : "";
    fetch(
      `/api/booking-v2/available-dates?store_id=${encodeURIComponent(target.store_id)}&month=${encodeURIComponent(
        changeMonth.toFormat("yyyy-MM")
      )}${email}`,
      { cache: "no-store" }
    )
      .then((res) => readJson<{ dates?: Array<{ date: string; count: number }> }>(res))
      .then((json) => {
        if (!cancelled) setChangeDays((json.dates ?? []).map((day) => ({ date: day.date, slotCount: day.count })));
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setChangeErr(e instanceof Error ? e.message : "空き日の取得に失敗しました");
          setChangeDays([]);
        }
      })
      .finally(() => {
        if (!cancelled) setChangeBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, target, eligibility, changeMonth, data?.email]);

  useEffect(() => {
    if (view !== "change" || !target || !eligibility?.ok || !changeDate) return;
    let cancelled = false;
    setChangeBusy(true);
    setChangeErr(null);
    setChangeSlot(null);
    const ignoreCutoff = eligibility.mode === "same_day" ? "&ignore_cutoff=1" : "";
    const email = data?.email?.trim() ? `&email=${encodeURIComponent(data.email.trim())}` : "";
    fetch(
      `/api/booking-v2/available-slots?store_id=${encodeURIComponent(target.store_id)}&date=${encodeURIComponent(
        changeDate
      )}${ignoreCutoff}${email}`,
      { cache: "no-store" }
    )
      .then((res) => readJson<Slot[]>(res))
      .then((slots) => {
        if (!cancelled) {
          setChangeSlots((slots ?? []).filter((slot) => !sameSlot(slot, target)));
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setChangeErr(e instanceof Error ? e.message : "空き枠の取得に失敗しました");
          setChangeSlots([]);
        }
      })
      .finally(() => {
        if (!cancelled) setChangeBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [view, target, eligibility, changeDate, data?.email]);

  function openChange(row: LabScheduleReservation) {
    const next = getMemberRescheduleEligibility({
      reservationStartAt: row.start_at,
      rescheduleCount: row.reschedule_count,
    });
    setTarget(row);
    setEligibility(next);
    setChangeErr(next.ok ? null : next.reason);
    setChangeSlot(null);
    setChangeSlots(null);
    setChangeDays(null);
    const bookingYmd = reservationYmd(row.start_at);
    setChangeMonth(DateTime.fromISO(bookingYmd, { zone: TZ }).startOf("month"));
    setChangeDate(next.ok && next.mode === "same_day" ? bookingYmd : "");
    setView("change");
  }

  function closeFlow() {
    if (changeBusy || cancelBusy) return;
    setView("list");
    setTarget(null);
    setEligibility(null);
    setChangeSlot(null);
    setChangeErr(null);
    setDone(null);
  }

  async function confirmChange() {
    if (!target || !changeSlot || changeBusy) return;
    setChangeBusy(true);
    setChangeErr(null);
    try {
      const ignoreCutoff = eligibility?.ok && eligibility.mode === "same_day" ? "&ignore_cutoff=1" : "";
      const email = data?.email?.trim() ? `&email=${encodeURIComponent(data.email.trim())}` : "";
      const slotsRes = await fetch(
        `/api/booking-v2/available-slots?store_id=${encodeURIComponent(target.store_id)}&date=${encodeURIComponent(
          reservationYmd(changeSlot.start_at)
        )}${ignoreCutoff}${email}`,
        { cache: "no-store" }
      );
      const slots = await readJson<Slot[]>(slotsRes);
      const stillOpen = (slots ?? []).some((slot) => sameSlot(slot, changeSlot));
      if (!stillOpen) {
        setChangeErr("この時間は、いま予約できません。元の予約はそのままです。");
        setView("change");
        setChangeSlot(null);
        return;
      }
      const patch = await fetch(`/api/member/reservations/${encodeURIComponent(target.id)}/reschedule`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ start_at: changeSlot.start_at, end_at: changeSlot.end_at }),
      });
      await readJson(patch);
      await loadSchedule();
      setDone({
        start_at: changeSlot.start_at,
        end_at: changeSlot.end_at,
        store_name: target.store_name || "店舗",
      });
      setView("done");
    } catch (e: unknown) {
      setChangeErr(e instanceof Error ? e.message : "変更に失敗しました。元の予約はそのままです。");
    } finally {
      setChangeBusy(false);
    }
  }

  async function confirmCancel() {
    if (!cancelTarget || cancelBusy) return;
    setCancelBusy(true);
    setCancelErr(null);
    try {
      const res = await fetch(`/api/member/reservations/${encodeURIComponent(cancelTarget.id)}/cancel`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      await readJson(res);
      await loadSchedule();
      setCancelTarget(null);
    } catch (e: unknown) {
      setCancelErr(e instanceof Error ? e.message : "キャンセルに失敗しました");
    } finally {
      setCancelBusy(false);
    }
  }

  async function buyTicket() {
    if (ticketBusy) return;
    setTicketBusy(true);
    setTicketMsg(null);
    try {
      const res = await fetch("/api/member/tickets/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ koma: 1 }),
      });
      const json = await readJson<{ url?: string }>(res);
      if (!json.url) throw new Error("決済画面を開けませんでした");
      window.location.href = json.url;
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "決済画面を開けませんでした";
      setTicketMsg(msg.includes("|") ? msg.split("|").slice(1).join("|") : msg);
      setTicketBusy(false);
    }
  }

  const changeCells = mondayCalendarCells(changeMonth);
  const slotCountByDate = new Map((changeDays ?? []).map((day) => [day.date, day.slotCount]));

  if (error && !data) {
    return <LabError message={error} onRetry={() => window.location.reload()} nav="reservations" />;
  }

  if (loading && !data) {
    return <LabPageSkeleton title="予約管理" nav="reservations" />;
  }

  return (
    <div className="min-h-screen bg-[#0E1922] text-white" style={{ fontFamily: '"Noto Sans JP", "Hiragino Sans", sans-serif' }}>
      <div className="mx-auto min-h-screen w-full max-w-md px-4 pb-28 pt-5">
        {view === "list" ? (
          <>
            <header>
              <div className="text-[11px] font-semibold tracking-[0.18em] text-[#48E5B5]">ABODY LAB</div>
              <div className="mt-3 text-[11px] font-semibold tracking-[0.16em] text-[#48E5B5]">TRAINING SCHEDULE</div>
              <h1 className="mt-1 text-2xl font-bold">予約管理</h1>
              <p className="mt-1 text-sm text-[#91A6B0]">次のトレーニングを計画しよう。</p>
            </header>

            <section className="mt-4 rounded-2xl bg-[#192A35] p-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="text-[11px] text-[#91A6B0]">追加予約可能枠</div>
                  <div className="mt-1 text-3xl font-bold text-[#48E5B5]" style={{ fontFamily: "Inter, sans-serif" }}>
                    {data?.remainingBookable == null ? "—" : data.remainingBookable}
                  </div>
                  <div className="text-xs text-[#91A6B0]">コマ</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#91A6B0]">保有チケット</div>
                  <div className="mt-1 text-3xl font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
                    {data ? data.ticketKoma : "—"}
                  </div>
                  <div className="text-xs text-[#91A6B0]">
                    コマ{data?.ticketExpiryText ? `（${data.ticketExpiryText}）` : ""}
                  </div>
                </div>
              </div>
              <a
                href="/booking"
                className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922]"
              >
                ＋ 新しく予約する
              </a>
              <button
                type="button"
                disabled={ticketBusy}
                onClick={() => void buyTicket()}
                className="mt-3 flex min-h-10 w-full items-center justify-center gap-1 text-sm font-semibold text-[#91A6B0] disabled:opacity-60"
              >
                {ticketBusy ? "決済画面を開いています…" : "追加チケットを購入する"}
                <ChevronRight size={16} />
              </button>
              {ticketMsg ? <p className="mt-2 text-xs text-[#E7C76B]">{ticketMsg}</p> : null}
            </section>

            <section className="mt-5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold">予約スケジュール</h2>
                <CalendarDays size={16} className="text-[#48E5B5]" />
              </div>
              <div className="mt-2 rounded-2xl bg-[#192A35] p-3">
                <div className="flex items-center justify-between">
                  <button type="button" aria-label="前の月" onClick={() => setMonth((cur) => cur.minus({ months: 1 }))} className="p-2 text-[#91A6B0]">
                    <ChevronLeft size={18} />
                  </button>
                  <div className="text-sm font-semibold">{month.toFormat("yyyy年M月")}</div>
                  <button type="button" aria-label="次の月" onClick={() => setMonth((cur) => cur.plus({ months: 1 }))} className="p-2 text-[#91A6B0]">
                    <ChevronRight size={18} />
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-7 text-center text-[11px] text-[#91A6B0]">
                  {DOW.map((label) => (
                    <div key={label}>{label}</div>
                  ))}
                </div>
                <div className="mt-1 grid grid-cols-7 gap-1">
                  {cells.map((ymd, index) => {
                    if (!ymd) return <div key={`empty-${index}`} className="h-11" />;
                    const day = Number(ymd.slice(8));
                    const isToday = ymd === todayYmd;
                    const isReserved = reserved.has(ymd);
                    const isVisited = visited.has(ymd);
                    const selected = selectedYmd === ymd;
                    return (
                      <button
                        key={ymd}
                        type="button"
                        onClick={() => setSelectedYmd(ymd)}
                        className={`flex h-11 flex-col items-center justify-center rounded-xl text-sm font-semibold ${
                          isReserved ? "bg-[#48E5B5] text-[#0E1922]" : "text-white"
                        } ${isToday ? "ring-1 ring-[#48E5B5]" : ""} ${selected ? "ring-2 ring-white" : ""}`}
                      >
                        <span style={{ fontFamily: "Inter, sans-serif" }}>{day}</span>
                        {isVisited ? <Check size={10} className={isReserved ? "text-[#0E1922]" : "text-[#48E5B5]"} /> : null}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-3 flex justify-center gap-4 text-[11px] text-[#91A6B0]">
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-[#48E5B5]" />
                    予約日
                  </span>
                  <span className="flex items-center gap-1">
                    <Check size={12} className="text-[#48E5B5]" />
                    来店済み
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full ring-1 ring-[#48E5B5]" />
                    本日
                  </span>
                </div>
              </div>
              {selectedYmd ? (
                <div className="mt-2 rounded-2xl bg-[#223742] p-3">
                  <div className="text-xs font-semibold text-[#91A6B0]">
                    {DateTime.fromISO(selectedYmd, { zone: TZ }).toFormat("M月d日")}の予約
                  </div>
                  {selectedReservations.length === 0 ? (
                    <p className="mt-2 text-sm text-[#91A6B0]">この日の予約はありません。</p>
                  ) : (
                    <div className="mt-2 space-y-2">
                      {selectedReservations.map((row) => (
                        <div key={row.id} className="text-sm">
                          <div className="font-semibold">{formatTime(row.start_at, row.end_at)}</div>
                          <div className="text-xs text-[#91A6B0]">
                            {row.store_name || "店舗"} · {trainerLabel(row)} ·{" "}
                            {historyStatus(row, data?.visitDates ?? [], nowIso) === "cancelled"
                              ? "キャンセル済み"
                              : historyStatus(row, data?.visitDates ?? [], nowIso) === "visited"
                                ? "来店済み"
                                : DateTime.fromISO(row.start_at).toMillis() > DateTime.fromISO(nowIso).toMillis()
                                  ? "予約あり"
                                  : "予約のみ"}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </section>

            <section className="mt-5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-sm font-semibold">今後の予約</h2>
                <div className="text-xs font-semibold text-[#48E5B5]">{upcoming.length}件</div>
              </div>
              {loading ? (
                <div className="mt-3 space-y-2">
                  <div className="h-24 animate-pulse rounded-2xl bg-[#223742]" />
                  <div className="h-24 animate-pulse rounded-2xl bg-[#223742]" />
                </div>
              ) : null}
              {error ? <p className="mt-3 text-sm text-[#E7C76B]">{error}</p> : null}
              {!loading && !error && upcoming.length === 0 ? (
                <div className="mt-2 rounded-2xl bg-[#192A35] px-4 py-4 text-sm text-[#91A6B0]">今後の予約はありません。</div>
              ) : null}
              <div className="mt-2 space-y-3">
                {upcoming.map((row, index) => {
                  const start = DateTime.fromISO(row.start_at).setZone(TZ);
                  const minutes = sessionMinutes(row.start_at, row.end_at);
                  const canChange = getMemberRescheduleEligibility({
                    reservationStartAt: row.start_at,
                    rescheduleCount: row.reschedule_count,
                  });
                  return (
                    <article key={row.id} className="rounded-2xl bg-[#192A35] p-3">
                      <div className="flex gap-3">
                        <div className="flex h-[72px] w-[72px] shrink-0 flex-col items-center justify-center rounded-xl bg-[#223742]">
                          <div className="text-[11px] font-semibold text-[#48E5B5]">{start.toFormat("M月")}</div>
                          <div className="text-2xl font-bold leading-none" style={{ fontFamily: "Inter, sans-serif" }}>
                            {start.toFormat("d")}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#91A6B0]">{dowLabel(start)}曜日</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          {index === 0 ? (
                            <div className="text-[11px] font-semibold tracking-[0.14em] text-[#48E5B5]">NEXT TRAINING</div>
                          ) : null}
                          <div className="text-lg font-bold" style={{ fontFamily: "Inter, sans-serif" }}>
                            {formatTime(row.start_at, row.end_at)}
                          </div>
                          <div className="mt-1 flex items-center gap-1 text-xs text-[#91A6B0]">
                            <MapPin size={12} />
                            {row.store_name || "店舗"}
                            {minutes ? ` · ${minutes}分` : ""}
                          </div>
                          <div className="mt-0.5 text-xs text-[#91A6B0]">担当：{trainerLabel(row)}</div>
                        </div>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => openChange(row)}
                          className="flex min-h-11 items-center justify-center rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922]"
                        >
                          予約変更
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCancelErr(null);
                            setCancelTarget(row);
                          }}
                          className="flex min-h-11 items-center justify-center rounded-xl border border-[#E7A0A0] text-sm font-semibold text-[#E7A0A0]"
                        >
                          キャンセル
                        </button>
                      </div>
                      {!canChange.ok ? <p className="mt-2 text-[11px] text-[#91A6B0]">{canChange.reason}</p> : null}
                    </article>
                  );
                })}
              </div>
            </section>

            <section className="mt-5">
              <button
                type="button"
                onClick={() => setHistoryOpen((open) => !open)}
                className="flex min-h-12 w-full items-center justify-between rounded-2xl bg-[#192A35] px-4 text-sm font-semibold"
              >
                過去の来店履歴を見る
                <ChevronRight size={16} className={`text-[#91A6B0] ${historyOpen ? "rotate-90" : ""}`} />
              </button>
              {historyOpen ? (
                <div className="mt-2 space-y-2">
                  {history.length === 0 ? (
                    <div className="rounded-2xl bg-[#192A35] px-4 py-4 text-sm text-[#91A6B0]">過去の予約はありません。</div>
                  ) : (
                    history.map((row) => {
                      const status = historyStatus(row, data?.visitDates ?? [], nowIso);
                      const label = status === "cancelled" ? "キャンセル済み" : status === "visited" ? "来店済み" : "予約のみ";
                      return (
                        <article key={row.id} className="rounded-2xl bg-[#192A35] px-4 py-3">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-sm font-semibold">{formatDay(row.start_at)}</div>
                              <div className="mt-0.5 text-xs text-[#91A6B0]">
                                {formatTime(row.start_at, row.end_at)} · {row.store_name || "店舗"}
                              </div>
                            </div>
                            <div
                              className={`shrink-0 text-xs font-semibold ${
                                status === "cancelled" ? "text-[#E7A0A0]" : status === "visited" ? "text-[#48E5B5]" : "text-[#91A6B0]"
                              }`}
                            >
                              {label}
                            </div>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              ) : null}
            </section>
          </>
        ) : null}

        {view === "change" && target ? (
          <div>
            <header className="flex items-center justify-between">
              <button type="button" onClick={closeFlow} className="flex items-center gap-1 text-sm font-semibold">
                <ChevronLeft size={18} />
                予約変更
              </button>
              <button type="button" aria-label="閉じる" onClick={closeFlow} className="p-1 text-[#91A6B0]">
                <X size={18} />
              </button>
            </header>
            <div className="mt-4 text-[11px] font-semibold tracking-[0.16em] text-[#48E5B5]">RESCHEDULE TRAINING</div>
            <section className="mt-2 rounded-2xl bg-[#192A35] p-4">
              <div className="text-[11px] text-[#91A6B0]">現在の予約</div>
              <div className="mt-1 text-base font-bold">
                {formatDay(target.start_at)} {formatTime(target.start_at, target.end_at)}
              </div>
              <div className="mt-1 text-xs text-[#91A6B0]">
                {target.store_name || "店舗"}
                {sessionMinutes(target.start_at, target.end_at) ? ` · ${sessionMinutes(target.start_at, target.end_at)}分` : ""}
                {` · 担当：${trainerLabel(target)}`}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-[#91A6B0]">
                店舗と担当は、いまの予約のままです。変更できるのは、同じ店舗の空き時間です。
              </p>
            </section>

            {eligibility && !eligibility.ok ? (
              <p className="mt-4 text-sm text-[#E7C76B]">{eligibility.reason}</p>
            ) : (
              <>
                <section className="mt-4 rounded-2xl bg-[#192A35] p-3">
                  <div className="text-sm font-semibold">変更後の日時を選択</div>
                  {eligibility?.ok && eligibility.mode === "same_day" ? (
                    <p className="mt-1 text-xs text-[#91A6B0]">当日は、同じ日の別時間だけ変更できます。</p>
                  ) : (
                    <div className="mt-2 flex items-center justify-between">
                      <button
                        type="button"
                        aria-label="前の月"
                        onClick={() => setChangeMonth((cur) => cur.minus({ months: 1 }))}
                        className="p-2 text-[#91A6B0]"
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <div className="text-sm font-semibold">{changeMonth.toFormat("yyyy年M月")}</div>
                      <button
                        type="button"
                        aria-label="次の月"
                        onClick={() => setChangeMonth((cur) => cur.plus({ months: 1 }))}
                        className="p-2 text-[#91A6B0]"
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  )}
                  {eligibility?.ok && eligibility.mode === "cross_day" ? (
                    <>
                      <div className="mt-2 grid grid-cols-7 text-center text-[11px] text-[#91A6B0]">
                        {DOW.map((label) => (
                          <div key={label}>{label}</div>
                        ))}
                      </div>
                      <div className="mt-1 grid grid-cols-7 gap-1">
                        {changeCells.map((ymd, index) => {
                          if (!ymd) return <div key={`change-empty-${index}`} className="h-10" />;
                          const slotCount = slotCountByDate.get(ymd) ?? 0;
                          const disabled = isCrossDayRescheduleDateDisabled({ ymd, todayYmd, slotCount });
                          const selected = changeDate === ymd;
                          return (
                            <button
                              key={ymd}
                              type="button"
                              disabled={disabled || changeDays == null}
                              onClick={() => setChangeDate(ymd)}
                              className={`h-10 rounded-xl text-sm font-semibold disabled:text-[#5C717A] ${
                                selected ? "bg-[#48E5B5] text-[#0E1922]" : "text-white"
                              }`}
                            >
                              {Number(ymd.slice(8))}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  ) : null}
                </section>

                {changeDate ? (
                  <section className="mt-3">
                    <div className="px-1 text-sm font-semibold">予約可能な時間</div>
                    {changeBusy && !changeSlots ? <p className="mt-2 text-sm text-[#91A6B0]">空き時間を確認しています</p> : null}
                    {changeSlots && changeSlots.length === 0 ? (
                      <p className="mt-2 text-sm text-[#91A6B0]">この日に変更できる時間はありません。</p>
                    ) : null}
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      {(changeSlots ?? []).map((slot) => {
                        const selected = changeSlot ? sameSlot(changeSlot, slot) : false;
                        const names = (slot.trainers ?? []).map((trainer) => trainer.display_name).filter(Boolean).join("、");
                        return (
                          <button
                            key={`${slot.start_at}|${slot.end_at}`}
                            type="button"
                            onClick={() => setChangeSlot(slot)}
                            className={`rounded-xl px-3 py-3 text-left text-sm font-semibold ${
                              selected ? "bg-[#48E5B5] text-[#0E1922]" : "bg-[#223742] text-white"
                            }`}
                          >
                            <div>{formatTime(slot.start_at, slot.end_at)}</div>
                            {names ? <div className={`mt-1 text-[11px] font-normal ${selected ? "text-[#0E1922]" : "text-[#91A6B0]"}`}>{names}</div> : null}
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ) : null}

                {changeSlot ? (
                  <section className="mt-3 rounded-2xl bg-[#223742] p-4">
                    <div className="text-[11px] text-[#91A6B0]">変更後の予約</div>
                    <div className="mt-1 text-sm font-semibold text-[#48E5B5]">
                      {formatDay(changeSlot.start_at)} {formatTime(changeSlot.start_at, changeSlot.end_at)}
                    </div>
                    <div className="mt-1 text-xs text-[#91A6B0]">{target.store_name || "店舗"}</div>
                  </section>
                ) : null}
              </>
            )}

            {changeErr ? <p className="mt-3 text-sm text-[#E7C76B]">{changeErr}</p> : null}

            <button
              type="button"
              disabled={!changeSlot || changeBusy}
              onClick={() => {
                setChangeErr(null);
                setView("confirm");
              }}
              className="mt-4 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922] disabled:opacity-40"
            >
              予約変更の確認へ進む
            </button>
            <button type="button" onClick={closeFlow} className="mt-2 flex min-h-12 w-full items-center justify-center text-sm font-semibold text-[#91A6B0]">
              変更せずに戻る
            </button>
          </div>
        ) : null}

        {view === "confirm" && target && changeSlot ? (
          <div className="rounded-2xl bg-[#192A35] p-4">
            <div className="flex justify-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#223742] text-[#48E5B5]">
                <CalendarDays size={26} />
              </div>
            </div>
            <h1 className="mt-3 text-center text-lg font-bold">予約を変更しますか？</h1>
            <div className="mt-4 rounded-xl bg-[#223742] p-3">
              <div className="text-[11px] text-[#91A6B0]">変更前</div>
              <div className="mt-1 text-sm font-semibold">
                {DateTime.fromISO(target.start_at).setZone(TZ).toFormat("M/d")}（{dowLabel(DateTime.fromISO(target.start_at).setZone(TZ))}）{" "}
                {formatTime(target.start_at, target.end_at)}
              </div>
              <div className="mt-1 text-xs text-[#91A6B0]">{target.store_name || "店舗"}</div>
            </div>
            <div className="my-2 flex justify-center text-[#48E5B5]">↓</div>
            <div className="rounded-xl border border-[#48E5B5] bg-[#223742] p-3">
              <div className="text-[11px] text-[#48E5B5]">変更後</div>
              <div className="mt-1 text-sm font-semibold text-[#48E5B5]">
                {DateTime.fromISO(changeSlot.start_at).setZone(TZ).toFormat("M/d")}（
                {dowLabel(DateTime.fromISO(changeSlot.start_at).setZone(TZ))}） {formatTime(changeSlot.start_at, changeSlot.end_at)}
              </div>
              <div className="mt-1 text-xs text-[#91A6B0]">{target.store_name || "店舗"}</div>
            </div>
            {changeErr ? <p className="mt-3 text-sm text-[#E7C76B]">{changeErr}</p> : null}
            <button
              type="button"
              disabled={changeBusy}
              onClick={() => void confirmChange()}
              className="mt-4 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922] disabled:opacity-60"
            >
              {changeBusy ? "空き状況を確認しています…" : "予約変更を確定する"}
            </button>
            <button
              type="button"
              disabled={changeBusy}
              onClick={() => setView("change")}
              className="mt-2 flex min-h-12 w-full items-center justify-center rounded-xl border border-[#30454E] text-sm font-semibold disabled:opacity-60"
            >
              戻る
            </button>
          </div>
        ) : null}

        {view === "done" && done ? (
          <div className="pt-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#223742] text-[#48E5B5]">
              <Check size={32} />
            </div>
            <div className="mt-4 text-[11px] font-semibold tracking-[0.16em] text-[#48E5B5]">RESCHEDULE COMPLETE</div>
            <h1 className="mt-2 text-xl font-bold">予約変更が完了しました！</h1>
            <p className="mt-1 text-sm text-[#91A6B0]">次回のご来店をお待ちしております。</p>
            <div className="mt-5 rounded-2xl bg-[#192A35] p-4">
              <div className="text-lg font-bold">{formatDay(done.start_at)}</div>
              <div className="mt-1 text-lg font-bold text-[#48E5B5]" style={{ fontFamily: "Inter, sans-serif" }}>
                {formatTime(done.start_at, done.end_at)}
              </div>
              <div className="mt-1 text-xs text-[#91A6B0]">
                {done.store_name}
                {sessionMinutes(done.start_at, done.end_at) ? ` · ${sessionMinutes(done.start_at, done.end_at)}分` : ""}
              </div>
            </div>
            <a
              href="/member/reservations"
              className="mt-5 flex min-h-12 items-center justify-center rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922]"
            >
              予約一覧へ戻る
            </a>
            <a href="/member" className="mt-3 flex min-h-10 items-center justify-center text-sm font-semibold text-[#91A6B0]">
              ホームへ戻る
            </a>
          </div>
        ) : null}
      </div>

      {cancelTarget ? (
        <div className="fixed inset-0 z-40 flex items-end bg-black/50 px-3 pb-6">
          <div className="mx-auto w-full max-w-md rounded-2xl bg-[#192A35] p-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#3A2A2E] text-[#E7A0A0]">
              <CalendarDays size={22} />
            </div>
            <h2 className="mt-3 text-center text-lg font-bold">予約をキャンセルしますか？</h2>
            <div className="mt-3 rounded-xl bg-[#223742] p-3 text-center">
              <div className="text-sm font-semibold">{formatDay(cancelTarget.start_at)}</div>
              <div className="mt-1 text-base font-bold">{formatTime(cancelTarget.start_at, cancelTarget.end_at)}</div>
              <div className="mt-1 text-xs text-[#91A6B0]">
                {cancelTarget.store_name || "店舗"}
                {sessionMinutes(cancelTarget.start_at, cancelTarget.end_at)
                  ? ` · ${sessionMinutes(cancelTarget.start_at, cancelTarget.end_at)}分`
                  : ""}
              </div>
            </div>
            <p className="mt-3 text-center text-xs text-[#91A6B0]">キャンセル後は予約可能枠に反映されます。</p>
            {cancelErr ? <p className="mt-2 text-center text-sm text-[#E7A0A0]">{cancelErr}</p> : null}
            <button
              type="button"
              disabled={cancelBusy}
              onClick={() => void confirmCancel()}
              className="mt-4 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#E7A0A0] text-sm font-semibold text-[#0E1922] disabled:opacity-60"
            >
              {cancelBusy ? "キャンセルしています…" : "キャンセルを確定する"}
            </button>
            <button
              type="button"
              disabled={cancelBusy}
              onClick={() => setCancelTarget(null)}
              className="mt-2 flex min-h-12 w-full items-center justify-center rounded-xl border border-[#30454E] text-sm font-semibold disabled:opacity-60"
            >
              予約を維持する
            </button>
          </div>
        </div>
      ) : null}

      {view === "list" ? <LabBottomNav active="reservations" phase1Pilot={phase1Pilot} /> : null}
    </div>
  );
}
