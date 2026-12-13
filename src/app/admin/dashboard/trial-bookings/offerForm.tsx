"use client";

import { useMemo, useState } from "react";
import { buildTrialOfferDraft, type ProposalChoiceStatus, type ProposalSlot } from "@/lib/trialOfferProposal";

type OfferPayload = {
  name: string;
  storeName: string;
  slots: ProposalSlot[];
  selected: string[];
  text: string;
  altText: string;
  error?: string;
};

export function TrialBookingOfferButton({ reservationId }: { reservationId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [slots, setSlots] = useState<ProposalSlot[]>([]);
  const [choices, setChoices] = useState<ProposalChoiceStatus[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [altText, setAltText] = useState("");
  const [edited, setEdited] = useState(false);

  const selectedSlots = useMemo(
    () => slots.filter((slot) => slot.open && picked.includes(slot.startAt)),
    [slots, picked]
  );

  const draft = useMemo(() => {
    if (!name) return null;
    return buildTrialOfferDraft({ name, storeName, choices, slots: selectedSlots });
  }, [name, storeName, choices, selectedSlots]);

  const message = edited ? text : draft?.text || text;

  async function load() {
    setOpen(true);
    setLoading(true);
    setError("");
    setSent(false);
    try {
      const response = await fetch(`/api/admin/trial-bookings/offer?reservationId=${encodeURIComponent(reservationId)}`, {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as (OfferPayload & { choices?: ProposalChoiceStatus[] }) | null;
      if (!response.ok || !body) {
        setError(body?.error || "提案を読み込めませんでした。");
        setLoading(false);
        return;
      }
      setName(body.name);
      setStoreName(body.storeName);
      setSlots(body.slots);
      setChoices(body.choices ?? []);
      setPicked(body.selected);
      setText(body.text);
      setAltText(body.altText);
      setEdited(false);
      setLoading(false);
    } catch {
      setError("提案を読み込めませんでした。");
      setLoading(false);
    }
  }

  function toggle(startAt: string) {
    setPicked((current) => {
      if (current.includes(startAt)) return current.filter((item) => item !== startAt);
      if (current.length >= 10) return current;
      return [...current, startAt];
    });
  }

  async function send() {
    if (pending || selectedSlots.length === 0) return;
    const accepted = window.confirm(`${name}さんへ、予約カードを${selectedSlots.length}枚送ります。`);
    if (!accepted) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/trial-bookings/offer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reservationId,
          text: message,
          altText: draft?.altText || altText,
          slots: selectedSlots.map((slot) => slot.startAt),
        }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error || "送れませんでした。");
        setPending(false);
        return;
      }
      setSent(true);
      setPending(false);
    } catch {
      setError("送れませんでした。");
      setPending(false);
    }
  }

  return (
    <div className="mt-4 border-t border-slate-100 pt-4">
      {open ? null : (
        <button
          type="button"
          onClick={load}
          className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-900"
        >
          日程調整を提案
        </button>
      )}
      {open ? (
        <div className="space-y-3">
          <p className="text-sm font-bold text-slate-800">希望日の60分を選んで、体験LINEへカードを送ります。最大10枚です。</p>
          {loading ? <p className="text-sm text-slate-600">空きを確認しています。</p> : null}
          {!loading && slots.length === 0 ? (
            <p className="text-sm font-bold text-slate-700">希望日に、案内できる出勤がありません。</p>
          ) : null}
          <div className="max-h-80 space-y-2 overflow-y-auto">
            {slots.map((slot) => (
              <label
                key={slot.startAt}
                className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm ${slot.open ? "bg-slate-50" : "bg-slate-100 text-slate-400"}`}
              >
                <span className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    disabled={!slot.open || (!picked.includes(slot.startAt) && picked.length >= 10)}
                    checked={picked.includes(slot.startAt)}
                    onChange={() => toggle(slot.startAt)}
                  />
                  {slot.dateLabel} {slot.timeLabel}
                </span>
                <span className="text-xs font-bold">{slot.open ? "空いています" : "埋まっています"}</span>
              </label>
            ))}
          </div>
          <label className="block text-sm font-bold text-slate-700">
            送る文面
            <textarea
              value={message}
              onChange={(event) => {
                setText(event.target.value);
                setEdited(true);
              }}
              rows={12}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-3 text-sm font-medium leading-6 text-slate-900"
            />
          </label>
          {sent ? <p className="text-sm font-bold text-emerald-800">カードを送りました。相手が確定すると、その時間で予約が入ります。</p> : null}
          {error ? <p className="text-sm font-bold text-red-800">{error}</p> : null}
          <button
            type="button"
            onClick={send}
            disabled={pending || sent || selectedSlots.length === 0}
            className="w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white disabled:bg-slate-300"
          >
            {pending ? "送信しています" : `カードを${selectedSlots.length}枚送る`}
          </button>
        </div>
      ) : null}
    </div>
  );
}
