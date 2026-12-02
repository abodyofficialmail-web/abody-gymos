"use client";

import { DateTime } from "luxon";
import { useMemo, useState } from "react";

const TZ = "Asia/Tokyo";
const RANKS = ["第1候補", "第2候補", "第3候補"] as const;

type Choice = { date: string; time: string };

function times() {
  const list: string[] = [];
  for (let hour = 8; hour <= 21; hour += 1) {
    list.push(`${String(hour).padStart(2, "0")}:00`);
    if (hour < 21) list.push(`${String(hour).padStart(2, "0")}:30`);
  }
  return list;
}

const TIME_OPTIONS = times();

function todayYmd() {
  return DateTime.now().setZone(TZ).toISODate() ?? "";
}

function emptyChoices(): Choice[] {
  return [
    { date: "", time: "" },
    { date: "", time: "" },
    { date: "", time: "" },
  ];
}

function formatChoice(choice: Choice) {
  const dt = DateTime.fromFormat(`${choice.date} ${choice.time}`, "yyyy-MM-dd HH:mm", { zone: TZ });
  if (!dt.isValid) return "";
  return dt.setLocale("ja").toFormat("M/d（ccc） HH:mm");
}

export function BookingForm(props: { userId: string; encoded: string; sig: string }) {
  const [name, setName] = useState("");
  const [choices, setChoices] = useState<Choice[]>(emptyChoices);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const minDate = useMemo(() => todayYmd(), []);

  function update(index: number, patch: Partial<Choice>) {
    setChoices((current) => current.map((choice, i) => (i === index ? { ...choice, ...patch } : choice)));
  }

  async function submit() {
    setError("");
    if (!name.trim()) {
      setError("お名前を入力してください。");
      return;
    }
    if (choices.some((choice) => !choice.date || !choice.time)) {
      setError("第1候補から第3候補まで、日付と時間を選んでください。");
      return;
    }
    const keys = choices.map((choice) => `${choice.date} ${choice.time}`);
    if (new Set(keys).size !== keys.length) {
      setError("同じ日時は1つにしてください。");
      return;
    }
    const now = DateTime.now().setZone(TZ);
    const past = choices.some((choice) => {
      const dt = DateTime.fromFormat(`${choice.date} ${choice.time}`, "yyyy-MM-dd HH:mm", { zone: TZ });
      return !dt.isValid || dt < now;
    });
    if (past) {
      setError("過ぎた日時は選べません。");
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
          choices,
        }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string; choices?: string[] } | null;
      if (!res.ok) {
        setError(body?.error || "送信できませんでした。もう一度押してください。");
        setSending(false);
        return;
      }
      setDone(body?.choices ?? choices.map(formatChoice));
    } catch {
      setError("送信できませんでした。もう一度押してください。");
      setSending(false);
    }
  }

  if (done.length > 0) {
    return (
      <main className="min-h-screen bg-abody-ink text-abody-gold-soft">
        <div className="mx-auto max-w-md px-6 py-14">
          <p className="text-[11px] font-semibold tracking-[0.32em] text-abody-gold">UENO</p>
          <h1 className="mt-4 font-serif text-4xl leading-tight">候補を受け付けました。</h1>
          <p className="mt-4 text-sm leading-relaxed text-white/70">この3つの中から、上野店で1つ確定してご連絡します。</p>
          <ol className="mt-8 space-y-3">
            {done.map((label, index) => (
              <li key={label} className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
                <span className="font-serif text-2xl text-abody-gold">{index + 1}</span>
                <span>
                  <span className="block text-[11px] tracking-[0.18em] text-white/45">{RANKS[index]}</span>
                  <span className="mt-1 block text-base">{label}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-abody-ink text-abody-gold-soft">
      <div className="relative h-52 overflow-hidden">
        <img src="/trial-survey-images/when.jpg" alt="" className="h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-abody-ink via-abody-ink/40 to-transparent" />
        <p className="absolute bottom-5 left-6 text-[11px] font-semibold tracking-[0.32em] text-abody-gold">UENO · TRIAL</p>
      </div>
      <div className="mx-auto max-w-md px-6 pb-12">
        <h1 className="font-serif text-4xl leading-tight">
          希望の日時を
          <br />
          3つ教えてください。
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-white/65">第1候補から第3候補まで送ります。空きを見て、その中から1つ確定します。</p>

        <label className="mt-8 block">
          <span className="text-[11px] font-semibold tracking-[0.18em] text-white/45">お名前</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            placeholder="山田 花子"
            className="mt-2 w-full border-0 border-b border-white/20 bg-transparent px-0 py-3 text-lg outline-none placeholder:text-white/25 focus:border-abody-gold"
          />
        </label>

        <div className="mt-8 space-y-4">
          {choices.map((choice, index) => (
            <section key={RANKS[index]} className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
              <div className="flex items-baseline justify-between">
                <p className="font-serif text-3xl text-abody-gold">{index + 1}</p>
                <p className="text-[11px] tracking-[0.2em] text-white/50">{RANKS[index]}</p>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <label className="block text-xs text-white/55">
                  日付
                  <input
                    type="date"
                    value={choice.date}
                    min={minDate}
                    onChange={(event) => update(index, { date: event.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm text-abody-gold-soft [color-scheme:dark]"
                  />
                </label>
                <label className="block text-xs text-white/55">
                  時間
                  <select
                    value={choice.time}
                    onChange={(event) => update(index, { time: event.target.value })}
                    className="mt-1 w-full rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm text-abody-gold-soft [color-scheme:dark]"
                  >
                    <option value="">選択</option>
                    {TIME_OPTIONS.map((time) => (
                      <option key={time} value={time}>
                        {time}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>
          ))}
        </div>

        {error ? <p className="mt-5 text-sm text-[#f0b4a2]">{error}</p> : null}
        <button
          type="button"
          onClick={submit}
          disabled={sending}
          className="mt-6 w-full rounded-full bg-abody-gold px-4 py-4 text-sm font-bold tracking-wide text-abody-ink disabled:opacity-60"
        >
          {sending ? "送信中" : "3つの候補を送る"}
        </button>
      </div>
    </main>
  );
}
