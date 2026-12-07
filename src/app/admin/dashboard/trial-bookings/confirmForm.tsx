"use client";

import { useState } from "react";

type Choice = { reservationId: string; rank: number; label: string };
type Trainer = { id: string; label: string };

export function TrialBookingConfirmForm({
  choices,
  trainers,
  contact = "line",
}: {
  choices: Choice[];
  trainers: Trainer[];
  contact?: "line" | "phone";
}) {
  const [reservationId, setReservationId] = useState(choices[0]?.reservationId ?? "");
  const [trainerId, setTrainerId] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const choice = choices.find((item) => item.reservationId === reservationId);
  const trainer = trainers.find((item) => item.id === trainerId);
  const ready = Boolean(choice && trainer);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!choice || !trainer || pending) return;
    const accepted = window.confirm(
      contact === "phone"
        ? `${choice.label} を${trainer.label}で確定します。お客様のメールに公式LINEの案内を送り、トレーナーグループへもLINEを送ります。`
        : `${choice.label} を${trainer.label}で確定して、お客様とトレーナーグループへLINEを送ります。`
    );
    if (!accepted) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/trial-bookings/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reservationId: choice.reservationId, trainerId: trainer.id }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        customerLine?: boolean | null;
        trainerGroup?: boolean;
        contact?: "line" | "phone";
        emailSent?: boolean | null;
      } | null;
      if (!response.ok) {
        setError(body?.error || "確定できませんでした。");
        setPending(false);
        return;
      }
      const missed = [
        body?.contact !== "phone" && body?.customerLine === false ? "お客様のLINE" : "",
        body?.trainerGroup === false ? "トレーナーグループ" : "",
      ].filter(Boolean);
      if (body?.contact === "phone" && missed.length === 0) {
        setDone(true);
        setNotice(
          body.emailSent
            ? "予約は確定しました。公式LINEの案内をメールで送りました。届かない場合はお電話ください。"
            : body.emailSent === false
              ? "予約は確定しました。案内メールは送れませんでした。お電話で公式LINEの追加をご案内ください。"
              : "予約は確定しました。お客様へは電話で連絡してください。"
        );
        setPending(false);
        return;
      }
      if (missed.length > 0) {
        setDone(true);
        setError(`予約は確定しました。${missed.join("と")}には送れませんでした。`);
        setPending(false);
        return;
      }
      window.location.reload();
    } catch {
      setError("確定できませんでした。");
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-3 border-t border-slate-100 pt-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-bold text-slate-700">確定する日時</legend>
        {choices.map((item) => (
          <label key={item.reservationId} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm">
            <span className="flex items-center gap-2 font-bold text-slate-700">
              <input
                type="radio"
                name="trial-choice"
                className="h-4 w-4"
                checked={reservationId === item.reservationId}
                onChange={() => setReservationId(item.reservationId)}
              />
              第{item.rank}希望
            </span>
            <span className="font-bold text-slate-900">{item.label}</span>
          </label>
        ))}
      </fieldset>
      <label className="block text-sm font-bold text-slate-700">
        担当
        <select
          value={trainerId}
          onChange={(event) => setTrainerId(event.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-base font-bold text-slate-900"
          required
        >
          <option value="">担当を選ぶ</option>
          {trainers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      {trainers.length === 0 ? <p className="text-sm font-bold text-red-800">担当トレーナーを読み込めませんでした。</p> : null}
      {notice ? <p className="text-sm font-bold text-slate-800">{notice}</p> : null}
      {error ? <p className="text-sm font-bold text-red-800">{error}</p> : null}
      <button
        type="submit"
        disabled={!ready || pending || done}
        className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white disabled:bg-slate-300"
      >
        {pending ? "送信しています" : contact === "phone" ? "確定する" : "確定してLINEを送る"}
      </button>
    </form>
  );
}
