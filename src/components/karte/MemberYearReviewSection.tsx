"use client";

import { DateTime } from "luxon";
import { useEffect, useState } from "react";

const TZ = "Asia/Tokyo";

type YearReviewView = {
  id: string;
  created_at: string;
  content: string;
  photo_url: string | null;
};

export function MemberYearReviewSection({ memberId }: { memberId: string }) {
  const [view, setView] = useState<YearReviewView | null | undefined>(undefined);
  const [lightbox, setLightbox] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/admin/members/${encodeURIComponent(memberId)}/year-review`, {
          cache: "no-store",
        });
        const json = (await res.json().catch(() => ({}))) as { response?: YearReviewView | null };
        if (!cancelled) setView(res.ok ? json.response ?? null : null);
      } catch {
        if (!cancelled) setView(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [memberId]);

  if (!view) return null;

  const answered = DateTime.fromISO(view.created_at, { zone: TZ });
  const when = answered.isValid ? answered.toFormat("yyyy/M/d HH:mm") : "";

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-teal-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-sm font-bold text-slate-900">2027年の目標アンケート</div>
        {when ? <div className="text-xs text-slate-500">{when}</div> : null}
      </div>
      <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{view.content}</div>
      {view.photo_url ? (
        <button type="button" onClick={() => setLightbox(view.photo_url)} className="block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={view.photo_url} alt="2027年の目標イメージ" className="max-h-64 rounded-xl border border-slate-200" />
        </button>
      ) : null}
      {lightbox ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(null)}
          role="dialog"
          aria-modal="true"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={lightbox} alt="目標イメージ拡大" className="max-h-full max-w-full rounded-lg object-contain" />
        </div>
      ) : null}
    </section>
  );
}
