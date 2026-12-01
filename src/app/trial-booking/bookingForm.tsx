"use client";

import { DateTime } from "luxon";
import { useEffect, useState } from "react";

type Slot = { start_at: string; end_at: string };
type DateCount = { date: string; count: number };

const TZ = "Asia/Tokyo";

function monthKey(dt: DateTime) {
  return dt.toFormat("yyyy-MM");
}

function formatDay(ymd: string) {
  const dt = DateTime.fromISO(ymd, { zone: TZ });
  const dow = ["月", "火", "水", "木", "金", "土", "日"][dt.weekday - 1];
  return `${dt.toFormat("M/d")}（${dow}）`;
}

function formatTime(iso: string) {
  return DateTime.fromISO(iso).setZone(TZ).toFormat("HH:mm");
}

export function BookingForm(props: { userId: string; encoded: string; sig: string; storeId: string }) {
  const [name, setName] = useState("");
  const [month, setMonth] = useState(() => DateTime.now().setZone(TZ).startOf("month"));
  const [dates, setDates] = useState<DateCount[]>([]);
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [loadingDates, setLoadingDates] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const thisMonth = DateTime.now().setZone(TZ).startOf("month");
  const lastMonth = thisMonth.plus({ months: 1 });

  useEffect(() => {
    let cancelled = false;
    setLoadingDates(true);
    setError("");
    const qs = new URLSearchParams({ store_id: props.storeId, month: monthKey(month) });
    fetch(`/api/booking-v2/available-dates?${qs}`)
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { dates?: DateCount[]; error?: string } | null;
        if (!res.ok) throw new Error(body?.error || "空き日を読み込めませんでした。");
        if (!cancelled) setDates((body?.dates ?? []).filter((item) => item.count > 0));
      })
      .catch((e: Error) => {
        if (!cancelled) setError(e.message);
      })
      .finally(() => {
        if (!cancelled) setLoadingDates(false);
      });
    return () => {
      cancelled = true;
    };
  }, [month, props.storeId]);

  async function chooseDate(ymd: string) {
    setDate(ymd);
    setSlot(null);
    setSlots([]);
    setLoadingSlots(true);
    setError("");
    try {
      const qs = new URLSearchParams({ store_id: props.storeId, date: ymd });
      const res = await fetch(`/api/booking-v2/available-slots?${qs}`);
      const body = (await res.json().catch(() => null)) as Slot[] | { error?: string } | null;
      if (!res.ok || !Array.isArray(body)) {
        setError(!Array.isArray(body) && body?.error ? body.error : "空き時間を読み込めませんでした。");
        return;
      }
      setSlots(body);
    } catch {
      setError("空き時間を読み込めませんでした。");
    } finally {
      setLoadingSlots(false);
    }
  }

  async function submit() {
    setError("");
    if (!name.trim()) {
      setError("お名前を入力してください。");
      return;
    }
    if (!slot) {
      setError("日時を選んでください。");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/trial-booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          u: props.userId,
          s: props.encoded,
          sig: props.sig,
          name,
          start_at: slot.start_at,
          end_at: slot.end_at,
        }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string; when?: string } | null;
      if (!res.ok) {
        setError(body?.error || "予約できませんでした。もう一度押してください。");
        setSending(false);
        return;
      }
      setDone(body?.when ?? "");
    } catch {
      setError("予約できませんでした。もう一度押してください。");
      setSending(false);
    }
  }

  if (done) {
    return (
      <main className="mx-auto min-h-screen max-w-md bg-stone-50 px-5 py-10 text-stone-900">
        <p className="text-lg font-bold">予約を受け付けました。</p>
        <p className="mt-3 text-sm leading-relaxed text-stone-600">上野店 {done}</p>
        <p className="mt-2 text-sm leading-relaxed text-stone-600">LINEのトークにも受付のメッセージを送りました。</p>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-md bg-stone-50 px-5 py-8 text-stone-900">
      <p className="text-xs font-semibold text-stone-500">上野店</p>
      <h1 className="mt-2 text-xl font-bold">体験の予約</h1>
      <label className="mt-6 block text-sm">
        <span className="font-semibold">お名前</span>
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={40}
          className="mt-2 w-full rounded-xl border border-stone-300 px-3 py-3"
          placeholder="山田 花子"
        />
      </label>
      <div className="mt-6 flex items-center justify-between">
        <button
          type="button"
          className="text-sm font-semibold disabled:opacity-30"
          disabled={month <= thisMonth}
          onClick={() => setMonth(thisMonth)}
        >
          今月
        </button>
        <p className="text-sm font-bold">{month.toFormat("yyyy年M月")}</p>
        <button
          type="button"
          className="text-sm font-semibold disabled:opacity-30"
          disabled={month >= lastMonth}
          onClick={() => setMonth(lastMonth)}
        >
          来月
        </button>
      </div>
      {loadingDates ? <p className="mt-4 text-sm text-stone-500">空きを確認しています。</p> : null}
      {!loadingDates && dates.length === 0 ? <p className="mt-4 text-sm text-stone-500">この月の空きはありません。</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {dates.map((item) => (
          <button
            key={item.date}
            type="button"
            onClick={() => chooseDate(item.date)}
            className={`rounded-full border px-3 py-2 text-sm ${date === item.date ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white"}`}
          >
            {formatDay(item.date)}
          </button>
        ))}
      </div>
      {loadingSlots ? <p className="mt-4 text-sm text-stone-500">時間を確認しています。</p> : null}
      {date && !loadingSlots ? (
        <div className="mt-4 grid grid-cols-3 gap-2">
          {slots.map((item) => {
            const on = slot?.start_at === item.start_at;
            return (
              <button
                key={item.start_at}
                type="button"
                onClick={() => setSlot(item)}
                className={`rounded-xl border px-2 py-3 text-sm font-semibold ${on ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white"}`}
              >
                {formatTime(item.start_at)}
              </button>
            );
          })}
        </div>
      ) : null}
      {date && !loadingSlots && slots.length === 0 ? <p className="mt-4 text-sm text-stone-500">この日の空きはありません。</p> : null}
      {error ? <p className="mt-4 text-sm text-red-700">{error}</p> : null}
      <button
        type="button"
        onClick={submit}
        disabled={sending}
        className="mt-6 w-full rounded-2xl bg-stone-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
      >
        {sending ? "送信中" : "この日時で予約する"}
      </button>
    </main>
  );
}
