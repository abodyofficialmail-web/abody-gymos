"use client";

import { MealLineDeliveryPlan } from "@/components/member/MealLineDeliveryPlan";
import { useEffect, useState } from "react";

type MemberSettings = {
  member: {
    reservation_reminder_line_enabled?: boolean;
    weight_reminder_line_enabled?: boolean;
    weight_log_enabled?: boolean;
    meal_personal_enabled?: boolean;
  };
  meal_personal_pass?: {
    active: boolean;
    subscribe_url?: string | null;
    price_label?: string;
  };
  trainer_visibility_pass?: {
    active: boolean;
    subscribe_url?: string | null;
    price_label?: string;
  };
};

async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : "{}",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string })?.error ?? "更新に失敗しました");
  return json as T;
}

function LineSwitch({
  checked,
  disabled,
  onToggle,
  lab,
}: {
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
  lab?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className={[
        "relative mt-0.5 h-8 w-14 shrink-0 rounded-full transition-colors disabled:opacity-60",
        lab ? (checked ? "bg-[#48E5B5]" : "bg-[#30454E]") : checked ? "bg-slate-900" : "bg-slate-300",
      ].join(" ")}
    >
      <span
        className={[
          "absolute top-1 h-6 w-6 rounded-full shadow transition-transform",
          lab ? "bg-[#0E1922]" : "bg-white",
          checked ? "left-7" : "left-1",
        ].join(" ")}
      />
      <span className="sr-only">{checked ? "ON" : "OFF"}</span>
    </button>
  );
}

export function MemberSettingsPanel({
  tone = "default",
  onReminderChange,
}: {
  tone?: "default" | "lab";
  onReminderChange?: (next: { reservation?: boolean; weight?: boolean }) => void;
}) {
  const lab = tone === "lab";
  const [data, setData] = useState<MemberSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [reminderErr, setReminderErr] = useState<string | null>(null);
  const [weightReminderBusy, setWeightReminderBusy] = useState(false);
  const [weightReminderErr, setWeightReminderErr] = useState<string | null>(null);

  const reminderEnabled = data?.member?.reservation_reminder_line_enabled !== false;
  const weightReminderEnabled = data?.member?.weight_reminder_line_enabled !== false;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErr(null);
    fetch("/api/member/me", { cache: "no-store" })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401) {
          window.location.href = "/login";
          return;
        }
        const json = (await res.json().catch(() => ({}))) as MemberSettings & { error?: string };
        if (!res.ok) throw new Error(json.error ?? "取得に失敗しました");
        setData(json);
      })
      .catch((e: unknown) => {
        if (!cancelled) setErr(String((e as Error)?.message ?? "取得に失敗しました"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const card = lab
    ? "space-y-4 rounded-2xl bg-[#192A35] p-4"
    : "space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
  const title = lab ? "text-sm font-bold text-white" : "text-sm font-bold text-slate-900";
  const heading = lab ? "text-sm font-semibold text-white" : "text-sm font-semibold text-slate-900";
  const body = lab ? "text-xs leading-relaxed text-[#91A6B0]" : "text-xs leading-relaxed text-slate-600";
  const muted = lab ? "text-xs leading-relaxed text-[#91A6B0]" : "text-xs leading-relaxed text-slate-500";
  const status = lab ? "text-xs font-semibold text-white" : "text-xs font-semibold text-slate-700";
  const prose = lab ? "text-sm leading-relaxed text-[#91A6B0]" : "text-sm text-slate-700";
  const link = lab ? "font-semibold text-[#48E5B5]" : "font-semibold underline";
  const errorBox = lab
    ? "rounded-xl bg-[#223742] px-3 py-2 text-xs text-[#E7C76B]"
    : "rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800";
  const primaryBtn = lab
    ? "inline-flex items-center justify-center rounded-xl bg-[#48E5B5] px-4 py-2 text-sm font-semibold text-[#0E1922]"
    : "inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white";
  const secondaryBtn = lab
    ? "inline-flex items-center justify-center rounded-xl border border-[#30454E] px-4 py-2 text-sm font-semibold text-white"
    : "inline-flex items-center justify-center rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-800";

  if (loading) {
    return (
      <div className={lab ? "rounded-2xl bg-[#192A35] p-4 text-sm text-[#91A6B0]" : "rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600 shadow-sm"}>
        読み込み中…
      </div>
    );
  }
  if (err || !data) {
    return <div className={lab ? "rounded-xl bg-[#223742] px-4 py-3 text-sm text-[#E7C76B]" : "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"}>{err ?? "設定を読み込めませんでした"}</div>;
  }

  return (
    <div className="space-y-4">
      <section className={card}>
        <div className={title}>LINE配信</div>
        {data.member.meal_personal_enabled ? (
          <p className={muted}>
            食事の案内時刻は
            <a href="/meal-log" className={`mx-1 ${link}`}>
              食事パーソナル
            </a>
            の設定から変更できます。
          </p>
        ) : null}

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className={heading}>予約リマインド</div>
            <p className={body}>
              セッション開始60分前にLINEでお知らせします（セッション前ヒアリングも含みます）。
            </p>
            <p className={muted}>
              OFFにしても、予約の確定・変更・キャンセルやカルテ共有などの通知は届きます。
            </p>
            <div className={status}>
              現在: {reminderEnabled ? "ON（送信する）" : "OFF（送らない）"}
              {reminderBusy ? " …更新中" : ""}
            </div>
          </div>
          <LineSwitch
            lab={lab}
            checked={reminderEnabled}
            disabled={reminderBusy}
            onToggle={() => {
              void (async () => {
                const next = !reminderEnabled;
                setReminderBusy(true);
                setReminderErr(null);
                try {
                  await apiPatch<{ member: { reservation_reminder_line_enabled: boolean } }>("/api/member/me", {
                    reservation_reminder_line_enabled: next,
                  });
                  setData((prev) =>
                    prev ? { ...prev, member: { ...prev.member, reservation_reminder_line_enabled: next } } : prev
                  );
                  onReminderChange?.({ reservation: next });
                } catch (e: unknown) {
                  setReminderErr(String((e as Error)?.message ?? "設定の更新に失敗しました"));
                } finally {
                  setReminderBusy(false);
                }
              })();
            }}
          />
        </div>
        {reminderErr ? <div className={errorBox}>{reminderErr}</div> : null}

        {data.member.weight_log_enabled ? (
          <>
            <div className={lab ? "border-t border-[#30454E]" : "border-t border-slate-100"} />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className={heading}>毎朝の体重・体脂肪</div>
                <p className={body}>
                  毎朝7時に、今日の体重・体脂肪の記録案内をLINEで送ります。
                </p>
                <p className={muted}>OFFにしても、マイページからいつでも記録できます。</p>
                <div className={status}>
                  現在: {weightReminderEnabled ? "ON（送信する）" : "OFF（送らない）"}
                  {weightReminderBusy ? " …更新中" : ""}
                </div>
              </div>
              <LineSwitch
                lab={lab}
                checked={weightReminderEnabled}
                disabled={weightReminderBusy}
                onToggle={() => {
                  void (async () => {
                    const next = !weightReminderEnabled;
                    setWeightReminderBusy(true);
                    setWeightReminderErr(null);
                    try {
                      await apiPatch<{ member: { weight_reminder_line_enabled: boolean } }>("/api/member/me", {
                        weight_reminder_line_enabled: next,
                      });
                      setData((prev) =>
                        prev ? { ...prev, member: { ...prev.member, weight_reminder_line_enabled: next } } : prev
                      );
                      onReminderChange?.({ weight: next });
                    } catch (e: unknown) {
                      setWeightReminderErr(String((e as Error)?.message ?? "設定の更新に失敗しました"));
                    } finally {
                      setWeightReminderBusy(false);
                    }
                  })();
                }}
              />
            </div>
            {weightReminderErr ? <div className={errorBox}>{weightReminderErr}</div> : null}
          </>
        ) : null}
      </section>

      <MealLineDeliveryPlan tone={tone} />

      <section className={card}>
        <div className={title}>食事パーソナル</div>
        {data.member.meal_personal_enabled || data.meal_personal_pass?.active ? (
          <div className={prose}>
            適用中。写真記録・今日の残り・LINE案内が使えます。
            <a href="/meal-log" className={`ml-1 ${link}`}>
              食事パーソナルを開く
            </a>
          </div>
        ) : (
          <>
            <div className={prose}>
              {data.meal_personal_pass?.price_label || "食事パーソナル（月額）"}で、食事の写真記録とアドバイスが使えます。消費カロリーとPFCは申し込み前から確認できます。
            </div>
            {data.meal_personal_pass?.subscribe_url ? (
              <a href={data.meal_personal_pass.subscribe_url} className={primaryBtn}>
                申し込む
              </a>
            ) : (
              <a href="/meal-log" className={secondaryBtn}>
                消費カロリー・PFCを見る
              </a>
            )}
          </>
        )}
      </section>

      <section className={card}>
        <div className={title}>出勤トレーナー表示</div>
        {data.trainer_visibility_pass?.active ? (
          <div className={prose}>
            パス適用中。予約変更の空き時間に、その時間の出勤トレーナー名を表示します。
          </div>
        ) : (
          <>
            <div className={prose}>
              {data.trainer_visibility_pass?.price_label || "月額パス"}で、空き時間ごとに出勤トレーナーを表示できます。
            </div>
            {data.trainer_visibility_pass?.subscribe_url ? (
              <a href={data.trainer_visibility_pass.subscribe_url} className={primaryBtn}>
                申し込む
              </a>
            ) : (
              <a href="/booking" className={secondaryBtn}>
                予約カレンダーから確認
              </a>
            )}
          </>
        )}
      </section>
    </div>
  );
}
