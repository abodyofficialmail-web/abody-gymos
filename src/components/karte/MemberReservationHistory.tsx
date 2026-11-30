"use client";

import { DateTime } from "luxon";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  RESERVATION_MARK_LABEL,
  reservationMark,
  reservationMarkClass,
  type ReservationMark,
} from "@/lib/reservationAppearance";

const TZ = "Asia/Tokyo";
const PAST_MONTHS = 5;
const LEGEND: ReservationMark[] = ["visited", "upcoming", "cancel", "same_day", "no_show"];

type ReservationRow = {
  id: string;
  store_id: string;
  store_name?: string;
  trainer_id: string | null;
  trainer_name?: string;
  start_at: string;
  end_at: string;
  status?: string | null;
  notes?: string | null;
  updated_at?: string | null;
};

function monthTitle(dt: DateTime, now: DateTime) {
  if (dt.hasSame(now, "month")) return "予約履歴（当月）";
  if (dt.year === now.year) return `予約履歴（${dt.toFormat("M月")}）`;
  return `予約履歴（${dt.toFormat("yyyy年M月")}）`;
}

function ReservationMonthList({ rows }: { rows: ReservationRow[] | null }) {
  if (rows === null) return <div className="text-sm text-slate-600">読み込み中…</div>;
  if (rows.length === 0) return <div className="text-sm text-slate-600">予約がありません。</div>;
  const counts = { cancel: 0, same_day: 0, no_show: 0 };
  const marked = rows.map((row) => {
    const mark = reservationMark(row);
    if (mark === "cancel" || mark === "same_day" || mark === "no_show") counts[mark] += 1;
    return { row, mark };
  });
  return (
    <div className="grid gap-2">
      {counts.cancel + counts.same_day + counts.no_show > 0 ? (
        <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {counts.cancel > 0 ? (
            <span className={`rounded-full px-2 py-0.5 ${reservationMarkClass("cancel").badge}`}>キャンセル {counts.cancel}</span>
          ) : null}
          {counts.same_day > 0 ? (
            <span className={`rounded-full px-2 py-0.5 ${reservationMarkClass("same_day").badge}`}>当日キャンセル {counts.same_day}</span>
          ) : null}
          {counts.no_show > 0 ? (
            <span className={`rounded-full px-2 py-0.5 ${reservationMarkClass("no_show").badge}`}>未来店 {counts.no_show}</span>
          ) : null}
        </div>
      ) : null}
      {marked.map(({ row, mark }) => {
        const tone = reservationMarkClass(mark);
        const cancelled = mark === "cancel" || mark === "same_day" || mark === "no_show";
        return (
          <div key={row.id} className={`rounded-xl border px-3 py-2 text-sm ${tone.card}`}>
            <div className="flex items-start justify-between gap-2">
              <div className={`font-semibold ${cancelled ? "text-slate-700 line-through decoration-slate-400" : "text-slate-900"}`}>
                {DateTime.fromISO(row.start_at).setZone(TZ).toFormat("M/d HH:mm")}〜
                {DateTime.fromISO(row.end_at).setZone(TZ).toFormat("HH:mm")}
              </div>
              <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${tone.badge}`}>
                {RESERVATION_MARK_LABEL[mark]}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-600">
              トレーナー: {row.trainer_name || (row.trainer_id ?? "-")} / 店舗: {row.store_name || row.store_id}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function MemberReservationHistory({
  memberId,
  currentMonth,
}: {
  memberId: string;
  currentMonth: string;
}) {
  const now = useMemo(() => DateTime.now().setZone(TZ).startOf("month"), []);
  const anchor = useMemo(() => {
    const parsed = DateTime.fromISO(`${currentMonth}-01`, { zone: TZ });
    return parsed.isValid ? parsed.startOf("month") : now;
  }, [currentMonth, now]);
  const months = useMemo(
    () => Array.from({ length: PAST_MONTHS + 1 }, (_, i) => anchor.minus({ months: i })),
    [anchor]
  );
  const [page, setPage] = useState(0);
  const [byMonth, setByMonth] = useState<Record<string, ReservationRow[]>>({});
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPage(0);
    setByMonth({});
    const el = scrollerRef.current;
    if (el) el.scrollLeft = 0;
    for (const m of months) {
      const key = m.toFormat("yyyy-MM");
      void (async () => {
        try {
          const res = await fetch(
            `/api/booking-v2/reservations?member_id=${encodeURIComponent(memberId)}&month=${encodeURIComponent(key)}&include_cancelled=1`,
            { cache: "no-store" }
          );
          const json = (await res.json().catch(() => ({}))) as { reservations?: ReservationRow[]; error?: string };
          if (!res.ok) throw new Error(json.error ?? "取得に失敗しました");
          if (cancelled) return;
          setByMonth((prev) => ({ ...prev, [key]: json.reservations ?? [] }));
        } catch {
          if (cancelled) return;
          setByMonth((prev) => ({ ...prev, [key]: prev[key] ?? [] }));
        }
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [months, memberId]);

  function rowsFor(dt: DateTime): ReservationRow[] | null {
    return byMonth[dt.toFormat("yyyy-MM")] ?? null;
  }

  function goTo(i: number) {
    const el = scrollerRef.current;
    const next = Math.max(0, Math.min(months.length - 1, i));
    setPage(next);
    if (el) el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
  }

  const visible = months[page] ?? anchor;

  return (
    <section className="min-w-0 space-y-2 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="新しい月"
          disabled={page <= 0}
          onClick={() => goTo(page - 1)}
          className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-30"
        >
          {page > 0 ? `‹ ${months[page - 1].toFormat("M月")}` : "‹"}
        </button>
        <div className="text-center">
          <div className="text-sm font-bold text-slate-900">{monthTitle(visible, now)}</div>
          <div className="text-[11px] font-semibold text-slate-400">左にスライドで先月</div>
        </div>
        <button
          type="button"
          aria-label="先月の予約履歴"
          disabled={page >= months.length - 1}
          onClick={() => goTo(page + 1)}
          className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-30"
        >
          {page < months.length - 1 ? `${months[page + 1].toFormat("M月")} ›` : "›"}
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {LEGEND.map((mark) => (
          <span key={mark} className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${reservationMarkClass(mark).badge}`}>
            {RESERVATION_MARK_LABEL[mark]}
          </span>
        ))}
      </div>
      <div
        ref={scrollerRef}
        onScroll={() => {
          const el = scrollerRef.current;
          if (!el || el.clientWidth <= 0) return;
          setPage(Math.max(0, Math.min(months.length - 1, Math.round(el.scrollLeft / el.clientWidth))));
        }}
        className="flex w-full min-w-0 snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {months.map((m) => (
          <div key={m.toFormat("yyyy-MM")} className="min-w-0 shrink-0 snap-start overflow-hidden" style={{ flex: "0 0 100%" }}>
            <ReservationMonthList rows={rowsFor(m)} />
          </div>
        ))}
      </div>
    </section>
  );
}
