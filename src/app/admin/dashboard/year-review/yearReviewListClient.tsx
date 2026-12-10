"use client";

import { DateTime } from "luxon";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const TZ = "Asia/Tokyo";
const STORE_ORDER = ["上野", "新宿", "恵比寿", "桜木町", "福岡"];

type Section = { title: string; body: string };

type ResponseRow = {
  id: string;
  member_id: string;
  member_code: string;
  name: string;
  store_name: string;
  created_at: string;
  sections: Section[];
  photo_url: string | null;
};

export function YearReviewListClient() {
  const [rows, setRows] = useState<ResponseRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [store, setStore] = useState("すべて");
  const [lightbox, setLightbox] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/admin/year-review", { cache: "no-store" });
        const json = (await res.json().catch(() => ({}))) as { responses?: ResponseRow[]; error?: string };
        if (!res.ok) throw new Error(json.error ?? "取得に失敗しました");
        if (!cancelled) setRows(json.responses ?? []);
      } catch (e) {
        if (!cancelled) {
          setErr(e instanceof Error ? e.message : "取得に失敗しました");
          setRows([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const stores = useMemo(() => {
    const names = [...new Set((rows ?? []).map((row) => row.store_name).filter(Boolean))];
    names.sort((a, b) => {
      const ai = STORE_ORDER.indexOf(a);
      const bi = STORE_ORDER.indexOf(b);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    });
    return names;
  }, [rows]);

  const visible = (rows ?? []).filter((row) => store === "すべて" || row.store_name === store);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="text-sm font-bold text-slate-900">2027年の目標アンケート</div>
        <div className="mt-1 text-xs text-slate-500">
          {rows === null ? "読み込み中…" : `回答 ${rows.length}人`}
          {store !== "すべて" ? `　／　${store} ${visible.length}人` : ""}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {["すべて", ...stores].map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setStore(name)}
              className={[
                "rounded-full px-3 py-1 text-xs font-semibold",
                store === name ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700",
              ].join(" ")}
            >
              {name}
            </button>
          ))}
        </div>
      </section>

      {err ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{err}</div> : null}
      {rows !== null && visible.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-6 text-sm text-slate-600">
          まだ回答がありません。
        </div>
      ) : null}

      {visible.map((row) => {
        const answered = DateTime.fromISO(row.created_at, { zone: TZ });
        const when = answered.isValid ? answered.toFormat("M/d HH:mm") : "";
        const change = row.sections.find((section) => section.title === "入会してからの変化")?.body ?? "";
        const goal = row.sections.find((section) => section.title === "2027年の目標")?.body.replace(/\n/g, "、") ?? "";
        return (
          <article key={row.id} className="rounded-2xl border border-teal-200 bg-white p-4 shadow-sm space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900">
                  {row.store_name}　{row.name}
                  <span className="ml-2 text-xs font-medium text-slate-500">{row.member_code}</span>
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {change}
                  {goal ? `　／　${goal}` : ""}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-xs text-slate-500">{when}</div>
                <Link href={`/admin/dashboard/members/${row.member_id}`} className="mt-1 inline-block text-xs font-semibold text-teal-800">
                  カルテを開く
                </Link>
              </div>
            </div>
            <div className="space-y-2">
              {row.sections.map((section) => (
                <div key={section.title}>
                  <div className="text-xs font-semibold text-teal-800">{section.title}</div>
                  <div className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{section.body}</div>
                </div>
              ))}
              {row.photo_url ? (
                <button type="button" onClick={() => setLightbox(row.photo_url)} className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={row.photo_url} alt="目標イメージ" className="max-h-56 rounded-xl border border-slate-200" />
                </button>
              ) : null}
            </div>
          </article>
        );
      })}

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
    </div>
  );
}
