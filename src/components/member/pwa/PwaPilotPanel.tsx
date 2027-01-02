"use client";

import { useEffect, useState } from "react";
import {
  detectPwaPlatform,
  isLineInAppBrowser,
  isStandalonePwa,
  registerPhase1ServiceWorker,
  subscribePhase1Push,
} from "@/lib/pwa/client";

type Preferences = {
  support_reply_enabled: boolean;
  reservation_enabled: boolean;
  karte_enabled: boolean;
  weight_enabled: boolean;
  meal_enabled: boolean;
  important_enabled: boolean;
  quiet_start: string | null;
  quiet_end: string | null;
  max_per_week: number;
  timezone: string;
};

const toggles: Array<{ key: keyof Preferences; label: string; note?: string }> = [
  { key: "support_reply_enabled", label: "相談への返信" },
  { key: "reservation_enabled", label: "予約", note: "設定のみ保存" },
  { key: "karte_enabled", label: "カルテ", note: "設定のみ保存" },
  { key: "weight_enabled", label: "体重記録", note: "設定のみ保存" },
  { key: "meal_enabled", label: "食事記録", note: "設定のみ保存" },
  { key: "important_enabled", label: "重要なお知らせ" },
];

export function ServiceWorkerRegistration() {
  useEffect(() => {
    void registerPhase1ServiceWorker().catch(() => undefined);
  }, []);
  return null;
}

export function PwaPilotPanel() {
  const [standalone, setStandalone] = useState(false);
  const [platform, setPlatform] = useState("unknown");
  const [lineBrowser, setLineBrowser] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<Event | null>(null);
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pushConfigured = Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim());

  useEffect(() => {
    setStandalone(isStandalonePwa());
    setPlatform(detectPwaPlatform());
    setLineBrowser(isLineInAppBrowser());
    void registerPhase1ServiceWorker().catch(() => undefined);
    void fetch("/api/member/notification-preferences")
      .then(async (res) => {
        if (!res.ok) throw new Error("load failed");
        const data = (await res.json()) as { preferences: Preferences };
        setPreferences(data.preferences);
      })
      .catch(() => setMessage("通知設定を読み込めませんでした。SQL実行前はこの表示になります。"));

    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  async function save(next: Preferences) {
    setPreferences(next);
    setBusy(true);
    try {
      const res = await fetch("/api/member/notification-preferences", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(next),
      });
      if (!res.ok) throw new Error("save failed");
      setMessage("通知設定を保存しました。");
    } catch {
      setMessage("通知設定を保存できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  async function install() {
    const promptEvent = installPrompt as Event & { prompt?: () => Promise<void> };
    if (promptEvent.prompt) await promptEvent.prompt();
  }

  async function enablePush() {
    setBusy(true);
    setMessage("");
    try {
      await subscribePhase1Push();
      setMessage("通知を有効にしました。");
    } catch {
      setMessage(
        pushConfigured
          ? "通知を有効にできませんでした。ホーム画面に追加したアプリから試してください。"
          : "Push通知はまだ設定されていません。"
      );
    } finally {
      setBusy(false);
    }
  }

  async function testPush() {
    setBusy(true);
    try {
      const res = await fetch("/api/member/push/test", { method: "POST" });
      if (!res.ok) throw new Error("test failed");
      const data = (await res.json()) as { status: string; sent: number };
      setMessage(data.sent > 0 ? "テスト通知を送信しました。" : "送信先がまだ登録されていません。");
    } catch {
      setMessage("テスト通知を送信できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-white/10 bg-white/[0.04] p-4 text-white">
      <h2 className="text-base font-bold">ABODY LABアプリと通知</h2>
      <p className="mt-1 text-xs leading-5 text-white/60">
        テストアカウント専用です。予約・相談・記録をホーム画面から開けるようにします。
      </p>

      {!standalone ? (
        <div className="mt-4 rounded-2xl bg-black/25 p-3 text-sm leading-6">
          {lineBrowser ? (
            <p>LINEの中では追加できない場合があります。右上のメニューからブラウザで開いてください。</p>
          ) : platform === "ios" ? (
            <p>Safariの共有ボタンから「ホーム画面に追加」を選んでください。</p>
          ) : installPrompt ? (
            <button
              type="button"
              onClick={() => void install()}
              className="rounded-full bg-emerald-300 px-4 py-2 font-bold text-slate-950"
            >
              ホーム画面に追加
            </button>
          ) : (
            <p>ブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」を選んでください。</p>
          )}
        </div>
      ) : (
        <p className="mt-3 text-sm text-emerald-200">ホーム画面アプリとして開いています。</p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || !pushConfigured}
          onClick={() => void enablePush()}
          className="rounded-full bg-emerald-300 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40"
        >
          通知を有効にする
        </button>
        <button
          type="button"
          disabled={busy || !pushConfigured}
          onClick={() => void testPush()}
          className="rounded-full border border-white/20 px-4 py-2 text-sm font-bold disabled:opacity-40"
        >
          テスト通知
        </button>
      </div>
      {!pushConfigured ? <p className="mt-2 text-xs text-amber-200">Push通知の鍵が未設定です。</p> : null}

      {preferences ? (
        <div className="mt-5 space-y-3">
          {toggles.map((toggle) => (
            <label key={toggle.key} className="flex items-center justify-between gap-3 text-sm">
              <span>
                {toggle.label}
                {toggle.note ? <span className="ml-2 text-xs text-white/45">{toggle.note}</span> : null}
              </span>
              <input
                type="checkbox"
                checked={Boolean(preferences[toggle.key])}
                disabled={busy}
                onChange={(event) =>
                  void save({ ...preferences, [toggle.key]: event.target.checked } as Preferences)
                }
                className="h-5 w-5 accent-emerald-300"
              />
            </label>
          ))}
          <div className="grid grid-cols-2 gap-3 pt-1 text-sm">
            <label>
              <span className="mb-1 block text-xs text-white/55">静かな時間の開始</span>
              <input
                type="time"
                value={preferences.quiet_start ?? ""}
                onChange={(event) =>
                  setPreferences({ ...preferences, quiet_start: event.target.value || null })
                }
                className="w-full rounded-xl bg-black/30 px-3 py-2"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs text-white/55">終了</span>
              <input
                type="time"
                value={preferences.quiet_end ?? ""}
                onChange={(event) =>
                  setPreferences({ ...preferences, quiet_end: event.target.value || null })
                }
                className="w-full rounded-xl bg-black/30 px-3 py-2"
              />
            </label>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block text-xs text-white/55">1週間の上限</span>
            <input
              type="number"
              min={0}
              max={50}
              value={preferences.max_per_week}
              onChange={(event) =>
                setPreferences({ ...preferences, max_per_week: Number(event.target.value) })
              }
              className="w-28 rounded-xl bg-black/30 px-3 py-2"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save(preferences)}
            className="rounded-full border border-white/20 px-4 py-2 text-sm font-bold disabled:opacity-40"
          >
            静かな時間と上限を保存
          </button>
        </div>
      ) : null}
      {message ? <p className="mt-3 text-xs leading-5 text-white/70">{message}</p> : null}
    </section>
  );
}
