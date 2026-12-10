"use client";

import { useEffect, useState } from "react";
import { YearReviewSummary } from "@/components/karte/YearReviewSummary";

type YearReviewView = {
  id: string;
  created_at: string;
  content: string;
  photo_url: string | null;
};

export function MemberYearReviewSection({ memberId }: { memberId: string }) {
  const [view, setView] = useState<YearReviewView | null | undefined>(undefined);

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

  return <YearReviewSummary content={view.content} createdAt={view.created_at} photoUrl={view.photo_url} />;
}
