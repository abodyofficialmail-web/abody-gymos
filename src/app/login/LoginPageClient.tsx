"use client";

import { GymShell } from "@/components/gym/GymShell";
import { useEffect, useState } from "react";

async function apiPost<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as any)?.error ?? "ログインに失敗しました");
  return json as T;
}

export default function LoginPageClient({
  searchParams,
  lab = false,
}: {
  searchParams?: { from?: string; reason?: string; next?: string };
  lab?: boolean;
}) {
  const [memberCode, setMemberCode] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams?.reason) setErr(decodeURIComponent(searchParams.reason));
  }, [searchParams?.reason]);

  if (lab) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0E1922] px-4 text-white">
        <div className="w-full max-w-md rounded-2xl bg-[#192A35] p-5">
          <div className="text-[12px] font-semibold tracking-[0.22em] text-[#48E5B5]">ABODY LAB</div>
          <h1 className="mt-2 text-xl font-bold">ログイン</h1>
          <p className="mt-1 text-sm text-[#91A6B0]">昨日よりも、理想の自分へ。</p>
          {searchParams?.from === "line" ? (
            <p className="mt-3 text-sm text-[#E7C76B]">LINE自動ログインに失敗しました。会員番号ログインをお試しください。</p>
          ) : null}
          {err ? <p className="mt-3 text-sm text-[#E7C76B]">{err}</p> : null}
          <label className="mt-4 block text-xs text-[#91A6B0]">
            会員番号
            <input
              value={memberCode}
              onChange={(e) => setMemberCode(e.target.value.toUpperCase())}
              placeholder="SAK004"
              className="mt-1 w-full rounded-xl border border-[#30454E] bg-[#0E1922] px-3 py-2 text-sm text-white"
              autoCapitalize="characters"
            />
          </label>
          <label className="mt-3 block text-xs text-[#91A6B0]">
            メールアドレス
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="example@gmail.com"
              inputMode="email"
              className="mt-1 w-full rounded-xl border border-[#30454E] bg-[#0E1922] px-3 py-2 text-sm text-white"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                await apiPost("/api/member/login", { member_code: memberCode, email });
                const next = searchParams?.next;
                window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/member";
              } catch (e: any) {
                setErr(String(e?.message ?? "ログインに失敗しました"));
              } finally {
                setBusy(false);
              }
            }}
            className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922] disabled:opacity-60"
          >
            {busy ? "ログイン中…" : "ログイン"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <GymShell title="ログイン" nav={[]}>
      <div className="space-y-4">
        {searchParams?.from === "line" ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            LINE自動ログインに失敗しました。会員番号ログインをお試しください。
          </div>
        ) : null}
        {err ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{err}</div> : null}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="text-sm font-bold text-slate-900">会員番号ログイン</div>
          <div className="grid gap-2">
            <div>
              <div className="text-xs font-semibold text-slate-700">会員番号</div>
              <input
                value={memberCode}
                onChange={(e) => setMemberCode(e.target.value.toUpperCase())}
                placeholder="EBI001"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                autoCapitalize="characters"
              />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-700">メールアドレス</div>
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@gmail.com"
                inputMode="email"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setErr(null);
              try {
                await apiPost("/api/member/login", { member_code: memberCode, email });
                const next = searchParams?.next;
                window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/member";
              } catch (e: any) {
                setErr(String(e?.message ?? "ログインに失敗しました"));
              } finally {
                setBusy(false);
              }
            }}
            className="inline-flex w-full items-center justify-center rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {busy ? "ログイン中…" : "ログイン"}
          </button>
        </section>
      </div>
    </GymShell>
  );
}

