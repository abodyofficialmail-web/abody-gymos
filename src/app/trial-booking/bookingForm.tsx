"use client";

import { DateTime } from "luxon";
import { useMemo, useState, type CSSProperties } from "react";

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

const page: CSSProperties = {
  minHeight: "100vh",
  background: "#f4f1ea",
  color: "#1c1915",
};

const wrap: CSSProperties = {
  maxWidth: 480,
  margin: "0 auto",
  padding: "24px 16px 40px",
};

const field: CSSProperties = {
  display: "block",
  width: "100%",
  boxSizing: "border-box",
  minHeight: 52,
  marginTop: 6,
  padding: "0 14px",
  border: "1px solid #d7d0c4",
  borderRadius: 12,
  background: "#fff",
  color: "#1c1915",
  fontSize: 16,
  lineHeight: "52px",
  colorScheme: "light",
};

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
      <main style={page}>
        <div style={wrap}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#8a6430" }}>上野店</p>
          <h1 style={{ margin: "10px 0 0", fontSize: 26, lineHeight: 1.4, fontWeight: 800 }}>候補を受け付けました</h1>
          <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.7, color: "#4a453d" }}>
            この3つの中から、1つ確定してご連絡します。
          </p>
          <ol style={{ listStyle: "none", margin: "20px 0 0", padding: 0 }}>
            {done.map((label, index) => (
              <li
                key={label}
                style={{
                  marginTop: 10,
                  padding: "14px 16px",
                  borderRadius: 14,
                  background: "#fff",
                  border: "1px solid #e4ddd2",
                }}
              >
                <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#8a6430" }}>{RANKS[index]}</span>
                <span style={{ display: "block", marginTop: 4, fontSize: 18, fontWeight: 700 }}>{label}</span>
              </li>
            ))}
          </ol>
        </div>
      </main>
    );
  }

  return (
    <main style={page}>
      <div style={wrap}>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#8a6430" }}>上野店の体験</p>
        <h1 style={{ margin: "10px 0 0", fontSize: 24, lineHeight: 1.45, fontWeight: 800 }}>
          希望の日時を
          <br />
          3つ教えてください
        </h1>
        <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 1.7, color: "#4a453d" }}>
          第1候補から第3候補まで送ってください。空いている日時を、この中から1つ確定します。
        </p>

        <label style={{ display: "block", marginTop: 22, fontSize: 14, fontWeight: 700 }}>
          お名前
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={40}
            placeholder="山田 花子"
            style={field}
          />
        </label>

        {choices.map((choice, index) => (
          <section
            key={RANKS[index]}
            style={{
              marginTop: 16,
              padding: 16,
              borderRadius: 16,
              background: "#fff",
              border: "1px solid #e4ddd2",
            }}
          >
            <p style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>{RANKS[index]}</p>
            <label style={{ display: "block", marginTop: 14, fontSize: 14, fontWeight: 700 }}>
              日付
              <input
                type="date"
                value={choice.date}
                min={minDate}
                onChange={(event) => update(index, { date: event.target.value })}
                style={field}
              />
            </label>
            <label style={{ display: "block", marginTop: 12, fontSize: 14, fontWeight: 700 }}>
              時間
              <select value={choice.time} onChange={(event) => update(index, { time: event.target.value })} style={field}>
                <option value="">選択してください</option>
                {TIME_OPTIONS.map((time) => (
                  <option key={time} value={time}>
                    {time}
                  </option>
                ))}
              </select>
            </label>
          </section>
        ))}

        {error ? <p style={{ margin: "16px 0 0", fontSize: 14, fontWeight: 700, color: "#9b2c2c" }}>{error}</p> : null}
        <button
          type="button"
          onClick={submit}
          disabled={sending}
          style={{
            display: "block",
            width: "100%",
            marginTop: 20,
            minHeight: 54,
            border: 0,
            borderRadius: 14,
            background: sending ? "#8d8680" : "#1c1915",
            color: "#fff",
            fontSize: 16,
            fontWeight: 800,
          }}
        >
          {sending ? "送信中" : "3つの候補を送る"}
        </button>
      </div>
    </main>
  );
}
