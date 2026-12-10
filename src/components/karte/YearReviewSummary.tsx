"use client";

import { DateTime } from "luxon";
import { useState } from "react";
import { parseYearReviewKarteContent } from "@/lib/yearReview2027";

const TZ = "Asia/Tokyo";

export function YearReviewSummary({
  content,
  createdAt,
  photoUrl,
}: {
  content: string;
  createdAt?: string | null;
  photoUrl?: string | null;
}) {
  const [lightbox, setLightbox] = useState<string | null>(null);
  const { sections } = parseYearReviewKarteContent(content);
  const answered = createdAt ? DateTime.fromISO(createdAt, { zone: TZ }) : null;
  const when = answered?.isValid ? answered.toFormat("yyyy/M/d HH:mm") : "";

  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border border-teal-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <div className="text-sm font-bold text-slate-900">2027年の目標</div>
        {when ? <div className="text-xs text-slate-500">{when}</div> : null}
      </div>
      {sections.length === 0 ? (
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{content}</div>
      ) : (
        <div className="space-y-3">
          {sections.map((section) => {
            const showPhoto = section.title === "目標イメージ写真" && Boolean(photoUrl);
            const body = showPhoto && section.body === "あり" ? "" : section.body;
            return (
              <div key={section.title}>
                <div className="text-xs font-semibold text-teal-800">{section.title}</div>
                {body ? <div className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{body}</div> : null}
                {showPhoto ? (
                  <button type="button" onClick={() => setLightbox(photoUrl ?? null)} className="mt-2 block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photoUrl ?? ""} alt="2027年の目標イメージ" className="max-h-64 rounded-xl border border-slate-200" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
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
