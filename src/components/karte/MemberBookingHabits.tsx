"use client";

import { useEffect, useState } from "react";
import {
  BOOKING_HABIT_MONTHS,
  bookingHabitMonthKeys,
  sameDayRateTone,
  summarizeMemberBookingHabits,
  type MemberBookingHabits,
} from "@/lib/memberBookingHabits";

type ReservationRow = {
  start_at: string;
  status?: string | null;
  notes?: string | null;
  updated_at?: string | null;
};

const RATE_CLASS = {
  none: "text-slate-400",
  low: "text-emerald-700",
  mid: "text-amber-700",
  high: "text-rose-700",
} as const;

export function MemberBookingHabits({ memberId }: { memberId: string }) {
  const [summary, setSummary] = useState<MemberBookingHabits | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setSummary(null);
    const keys = bookingHabitMonthKeys();
    void (async () => {
      const lists = await Promise.all(
        keys.map(async (key) => {
          try {
            const res = await fetch(
              `/api/booking-v2/reservations?member_id=${encodeURIComponent(memberId)}&month=${encodeURIComponent(key)}&include_cancelled=1`,
              { cache: "no-store" }
            );
            const json = (await res.json().catch(() => ({}))) as { reservations?: ReservationRow[] };
            if (!res.ok) return [];
            return json.reservations ?? [];
          } catch {
            return [];
          }
        })
      );
      if (cancelled) return;
      setSummary(summarizeMemberBookingHabits(lists.flat()));
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  const tone = sameDayRateTone(summary?.sameDayRate ?? null);
  const top = summary?.slots[0]?.count ?? 0;

  return (
    <div className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3 sm:grid-cols-2">
      <div>
        <div className="text-[11px] font-semibold text-slate-500">当日キャンセル率（直近{BOOKING_HABIT_MONTHS}ヶ月）</div>
        <div className={`mt-1 text-2xl font-bold leading-none ${RATE_CLASS[tone]}`}>
          {!ready || !summary ? "…" : summary.sameDayRate == null ? "—" : `${summary.sameDayRate}%`}
        </div>
        <div className="mt-1 text-[11px] text-slate-500">
          {!ready || !summary
            ? "集計しています"
            : summary.settled === 0
              ? "まだ終わった予約がありません"
              : `当日キャンセル ${summary.sameDay}件 / 対象 ${summary.settled}件`}
        </div>
      </div>
      <div>
        <div className="text-[11px] font-semibold text-slate-500">よく予約する時間</div>
        {!ready || !summary ? <div className="mt-2 text-xs text-slate-500">集計しています</div> : null}
        {ready && summary && summary.slots.length === 0 ? (
          <div className="mt-2 text-xs text-slate-500">予約がありません</div>
        ) : null}
        {ready && summary ? (
          <div className="mt-2 space-y-1.5">
            {summary.slots.map((slot) => (
              <div key={slot.time} className="grid grid-cols-[3.25rem_1fr_auto] items-center gap-2 text-xs">
                <div className="font-bold text-slate-900">{slot.time}</div>
                <div className="h-2 overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full bg-sky-500"
                    style={{ width: `${top > 0 ? Math.max(8, Math.round((slot.count / top) * 100)) : 0}%` }}
                  />
                </div>
                <div className="font-semibold text-slate-600">{slot.count}回</div>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
