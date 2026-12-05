"use client";

import { useState } from "react";

type Option = { value: string; label: string };

export function MultiForm(props: {
  userId: string;
  encoded: string;
  sig: string;
  channelKey: string;
  title: string;
  options: Option[];
  allowOther: boolean;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [otherText, setOtherText] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);

  function toggle(value: string) {
    setSelected((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]));
  }

  async function submit() {
    setError("");
    if (selected.length === 0) {
      setError("1つ以上選んでください。");
      return;
    }
    if (props.allowOther && selected.includes("o") && !otherText.trim()) {
      setError("その他の内容を入力してください。");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/trial-survey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          u: props.userId,
          s: props.encoded,
          sig: props.sig,
          ch: props.channelKey,
          values: selected,
          otherText,
        }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setError(body?.error || "送信できませんでした。もう一度押してください。");
        setSending(false);
        return;
      }
      setDone(true);
    } catch {
      setError("送信できませんでした。もう一度押してください。");
      setSending(false);
    }
  }

  if (done) {
    return (
      <main className="mx-auto min-h-screen max-w-md bg-stone-50 px-5 py-10 text-stone-900">
        <p className="text-lg font-bold">受け付けました。</p>
        <p className="mt-3 text-sm leading-relaxed text-stone-600">LINEのトークに戻ると、次の質問が届いています。</p>
      </main>
    );
  }

  return (
    <main className="mx-auto min-h-screen max-w-md bg-stone-50 px-5 py-8 text-stone-900">
      <p className="text-xs font-semibold text-stone-500">複数選べます</p>
      <h1 className="mt-2 text-xl font-bold leading-snug">{props.title}</h1>
      <div className="mt-6 space-y-2">
        {props.options.map((option) => {
          const on = selected.includes(option.value);
          return (
            <label
              key={option.value}
              className={`flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm leading-relaxed ${on ? "border-stone-900 bg-white" : "border-stone-200 bg-white"}`}
            >
              <input
                type="checkbox"
                className="mt-1 h-4 w-4"
                checked={on}
                onChange={() => toggle(option.value)}
              />
              <span>{option.label}</span>
            </label>
          );
        })}
      </div>
      {props.allowOther && selected.includes("o") ? (
        <label className="mt-4 block text-sm">
          <span className="font-semibold">その他の内容</span>
          <input
            value={otherText}
            onChange={(event) => setOtherText(event.target.value)}
            maxLength={40}
            className="mt-2 w-full rounded-xl border border-stone-300 px-3 py-3"
            placeholder="ひとことで"
          />
        </label>
      ) : null}
      {error ? <p className="mt-4 text-sm text-red-700">{error}</p> : null}
      <button
        type="button"
        onClick={submit}
        disabled={sending}
        className="mt-6 w-full rounded-2xl bg-stone-900 px-4 py-3 text-sm font-bold text-white disabled:opacity-60"
      >
        {sending ? "送信中" : "次へ"}
      </button>
    </main>
  );
}
