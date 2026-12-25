"use client";

import Link from "next/link";
import { DateTime } from "luxon";
import { useEffect, useState } from "react";
import { isMemberLabPreview } from "@/lib/memberLabPreview";
import { LabBottomNav } from "@/components/member/lab/LabBottomNav";

const TZ = "Asia/Tokyo";

function formatDate(ymd: string) {
  const dt = DateTime.fromISO(ymd, { zone: TZ });
  const dow = ["日", "月", "火", "水", "木", "金", "土"][dt.weekday % 7];
  return `${dt.toFormat("yyyy/M/d")}（${dow}）`;
}

function formatTimeRange(startAtUtc: string, endAtUtc: string) {
  const s = DateTime.fromISO(startAtUtc).setZone(TZ);
  const e = DateTime.fromISO(endAtUtc).setZone(TZ);
  return `${s.toFormat("HH:mm")}〜${e.toFormat("HH:mm")}`;
}

export default function BookingCompleteClient({
  searchParams,
  initialLab = false,
}: {
  searchParams: {
    storeName?: string;
    date?: string;
    startAt?: string;
    endAt?: string;
    memberName?: string;
    memberId?: string;
    reservationId?: string;
    sessionType?: string;
    lab?: string;
  };
  initialLab?: boolean;
}) {
  const storeName = searchParams.storeName ?? "-";
  const date = searchParams.date ?? "";
  const startAt = searchParams.startAt ?? "";
  const endAt = searchParams.endAt ?? "";
  const memberName = searchParams.memberName ?? "-";
  const memberId = searchParams.memberId ?? "-";
  const sessionType = searchParams.sessionType ?? "store";
  const sessionTypeLabel = sessionType === "online" ? "オンライン" : "店舗";
  const qs = new URLSearchParams();
  if (searchParams.memberId) qs.set("memberId", searchParams.memberId);

  const [labSkin, setLabSkin] = useState(initialLab || searchParams.lab === "1");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/member/me", { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled || !res.ok) return;
        setLabSkin(isMemberLabPreview(json?.member?.member_code));
      })
      .catch(() => {
        // ログイン確認に失敗しても、予約完了の表示は残す
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!labSkin) return;
    const previous = document.body.style.background;
    document.body.style.background = "#0E1922";
    return () => {
      document.body.style.background = previous;
    };
  }, [labSkin]);

  if (labSkin) {
    return (
      <main
        className="mx-auto min-h-screen w-full max-w-md px-4 pb-28 pt-8 text-white"
        style={{ fontFamily: '"Noto Sans JP", "Hiragino Sans", sans-serif' }}
      >
        <div className="text-center">
          <div className="text-[11px] font-semibold tracking-[0.16em] text-[#48E5B5]">ABODY LAB</div>
          <h1 className="mt-2 text-xl font-bold">予約が完了しました</h1>
          <p className="mt-1 text-sm text-[#91A6B0]">予約内容をご確認ください。</p>
        </div>
        <section className="mt-5 space-y-3 rounded-2xl bg-[#192A35] p-4">
          <div>
            <div className="text-xs text-[#91A6B0]">店舗</div>
            <div className="text-base font-semibold">{storeName}</div>
          </div>
          <div>
            <div className="text-xs text-[#91A6B0]">セッション</div>
            <div className="text-base font-semibold">{sessionTypeLabel}</div>
          </div>
          <div>
            <div className="text-xs text-[#91A6B0]">日付</div>
            <div className="text-base font-semibold">{date ? formatDate(date) : "-"}</div>
          </div>
          <div>
            <div className="text-xs text-[#91A6B0]">時間</div>
            <div className="text-base font-semibold text-[#48E5B5]">{startAt && endAt ? formatTimeRange(startAt, endAt) : "-"}</div>
          </div>
        </section>
        <div className="mt-5 grid gap-3">
          <a
            href="/member/reservations"
            className="flex min-h-12 items-center justify-center rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922]"
          >
            予約一覧へ戻る
          </a>
          <a href="/member" className="flex min-h-10 items-center justify-center text-sm font-semibold text-[#91A6B0]">
            ホームへ戻る
          </a>
        </div>
        <LabBottomNav active="reservations" />
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[520px] px-5 py-6 space-y-6">
      <header className="space-y-2">
        <div className="text-sm text-ink-500">ABODY</div>
        <h1 className="text-2xl font-semibold tracking-tight">予約が完了しました</h1>
        <p className="text-ink-700 leading-relaxed">予約内容をご確認ください。</p>
      </header>

      <section className="rounded-2xl border border-line shadow-card p-5 space-y-4">
        <div className="space-y-1">
          <div className="text-xs text-ink-500">店舗</div>
          <div className="text-base font-medium">{storeName}</div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-ink-500">セッション種別</div>
          <div className="text-base font-medium">{sessionTypeLabel}</div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-ink-500">日付</div>
          <div className="text-base font-medium">{date ? formatDate(date) : "-"}</div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-ink-500">時間</div>
          <div className="text-base font-medium">{startAt && endAt ? formatTimeRange(startAt, endAt) : "-"}</div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-ink-500">会員（メールアドレス）</div>
          <div className="text-base font-medium">
            {memberName}（{memberId}）
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-white p-5 space-y-2">
        <div className="text-sm font-medium">今後のご案内</div>
        <div className="text-sm text-ink-700 leading-relaxed">今後はLINEからも予約できるよう準備中です。</div>
        {searchParams.reservationId ? <div className="text-xs text-ink-500">予約ID: {searchParams.reservationId}</div> : null}
      </section>

      <div className="grid gap-3">
        <Link
          href={qs.toString() ? `/booking?${qs.toString()}` : "/booking"}
          className="inline-flex w-full items-center justify-center rounded-xl bg-brand-600 px-4 py-3 text-white font-semibold hover:bg-brand-700 active:bg-brand-700"
        >
          続けて予約する
        </Link>
        <Link
          href="/booking"
          className="inline-flex w-full items-center justify-center rounded-xl border border-line bg-white px-4 py-3 text-ink-900 font-semibold hover:bg-[#F9FAFB]"
        >
          別の日時を予約する
        </Link>
      </div>
    </main>
  );
}
