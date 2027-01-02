"use client";

import { useCallback, useEffect, useState } from "react";

type Thread = {
  id: string;
  status: "waiting_staff" | "waiting_member" | "resolved";
  category: string;
  priority: string;
  subject: string | null;
  assigned_trainer_id: string | null;
  last_message_at: string;
  last_message: string | null;
  unread: boolean;
};
type Message = {
  id: string;
  sender_type: "member" | "staff" | "system";
  sender_label: string | null;
  body: string;
  created_at: string;
};
type Summary = {
  member_code: string;
  store_name: string | null;
  plan_label: string | null;
  next_reservation: { start_at: string; store_name: string | null } | null;
  last_visit_at: string | null;
  latest_karte: { date: string; store_name: string | null; trainer_name: string | null; summary: string } | null;
  trainers: Array<{ id: string; display_name: string }>;
} | null;
type AiRun = {
  id: string;
  status: string;
  category: string | null;
  priority: string | null;
  summary: string | null;
  draft_reply: string | null;
  confidence: number | null;
  staff_rating: number | null;
};

const statusLabel = { waiting_staff: "未対応", waiting_member: "対応中", resolved: "解決済み" };
const filters = [
  ["", "すべて"],
  ["waiting_staff", "未対応"],
  ["waiting_member", "対応中"],
  ["resolved", "解決済み"],
] as const;

function formatDate(value: string | null | undefined) {
  if (!value) return "なし";
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
function elapsed(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes}分前`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}時間前`;
  return `${Math.floor(minutes / 1440)}日前`;
}

export function SupportInboxClient() {
  const [gateState, setGateState] = useState<"loading" | "locked" | "unconfigured" | "open">("loading");
  const [password, setPassword] = useState("");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [summary, setSummary] = useState<Summary>(null);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [aiRuns, setAiRuns] = useState<AiRun[]>([]);
  const [reply, setReply] = useState("");
  const [aiRunId, setAiRunId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadThreads = useCallback(async (nextFilter = filter) => {
    const query = nextFilter ? `?status=${nextFilter}` : "";
    const res = await fetch(`/api/admin/support/threads${query}`, { cache: "no-store" });
    if (res.status === 401) {
      setGateState("locked");
      return;
    }
    if (!res.ok) throw new Error("load");
    const data = (await res.json()) as { threads: Thread[]; summary: Summary };
    setThreads(data.threads);
    setSummary(data.summary);
    setGateState("open");
  }, [filter]);

  useEffect(() => {
    void loadThreads("").catch(() => {
      setGateState("locked");
      setError("受信箱を読み込めませんでした。SQL実行前はこの表示になります。");
    });
  }, [loadThreads]);

  async function unlock() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/support/gate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.status === 503) {
        setGateState("unconfigured");
        return;
      }
      if (!res.ok) throw new Error("gate");
      setPassword("");
      await loadThreads("");
    } catch {
      setError("パスワードが違います。");
    } finally {
      setBusy(false);
    }
  }

  async function openThread(thread: Thread) {
    setSelected(thread);
    setError("");
    const res = await fetch(`/api/admin/support/threads/${thread.id}`, { cache: "no-store" });
    if (!res.ok) {
      setError("相談を読み込めませんでした。");
      return;
    }
    const data = (await res.json()) as {
      thread: Thread;
      messages: Message[];
      ai_runs: AiRun[];
      summary: Summary;
    };
    setSelected({ ...thread, ...data.thread, unread: false });
    setMessages(data.messages);
    setAiRuns(data.ai_runs);
    setSummary(data.summary);
    setThreads((current) => current.map((item) => (item.id === thread.id ? { ...item, unread: false } : item)));
  }

  async function patchThread(patch: Record<string, unknown>) {
    if (!selected) return;
    const res = await fetch(`/api/admin/support/threads/${selected.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) {
      setError("更新できませんでした。");
      return;
    }
    const data = (await res.json()) as { thread: Thread };
    setSelected({ ...selected, ...data.thread });
    await loadThreads();
  }

  async function sendReply() {
    if (!selected || !reply.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/support/threads/${selected.id}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          body: reply.trim(),
          sender_trainer_id: selected.assigned_trainer_id,
          ai_run_id: aiRunId ?? undefined,
        }),
      });
      if (!res.ok) throw new Error("reply");
      const data = (await res.json()) as { message: Message };
      setMessages((current) => [...current, data.message]);
      setSelected({ ...selected, status: "waiting_member" });
      setReply("");
      setAiRunId(null);
      await loadThreads();
    } catch {
      setError("返信を送信できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  async function generateAi() {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/support/threads/${selected.id}/ai-draft`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { ai_run?: AiRun };
      if (data.ai_run) setAiRuns((current) => [data.ai_run!, ...current]);
      if (!res.ok) throw new Error("ai");
      await loadThreads();
    } catch {
      setError("AI案を作れませんでした。AI設定を確認してください。相談返信はそのまま使えます。");
    } finally {
      setBusy(false);
    }
  }

  async function rateAi(run: AiRun, rating: -1 | 1) {
    const res = await fetch(`/api/admin/support/ai-runs/${run.id}/feedback`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ staff_rating: rating, staff_feedback: feedback.trim() || undefined }),
    });
    if (!res.ok) {
      setError("AI評価を保存できませんでした。");
      return;
    }
    setAiRuns((current) => current.map((item) => (item.id === run.id ? { ...item, staff_rating: rating } : item)));
    setFeedback("");
  }

  if (gateState !== "open") {
    return (
      <section className="mx-auto max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">相談受信箱</h2>
        {gateState === "loading" ? <p className="mt-3 text-sm text-slate-600">読み込み中…</p> : null}
        {gateState === "unconfigured" ? (
          <p className="mt-3 text-sm leading-6 text-slate-600">
            受信箱専用パスワードと署名用環境変数が未設定です。設定後に開けます。
          </p>
        ) : null}
        {gateState === "locked" ? (
          <>
            <p className="mt-2 text-sm text-slate-600">テスト期間中はEBI020の相談だけを表示します。</p>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void unlock();
              }}
              placeholder="受信箱パスワード"
              className="mt-4 w-full rounded-xl border border-slate-300 px-3 py-2.5"
            />
            <button
              type="button"
              disabled={busy || !password}
              onClick={() => void unlock()}
              className="mt-3 w-full rounded-full bg-slate-900 py-3 font-bold text-white disabled:opacity-40"
            >
              開く
            </button>
          </>
        ) : null}
        {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
      </section>
    );
  }

  const latestAi = aiRuns[0] ?? null;
  return (
    <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2">
          {filters.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setFilter(value);
                void loadThreads(value);
              }}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
                filter === value ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="mt-4 space-y-2">
          {threads.length === 0 ? <p className="text-sm text-slate-500">相談はありません。</p> : null}
          {threads.map((thread) => (
            <button
              key={thread.id}
              type="button"
              onClick={() => void openThread(thread)}
              className={`w-full rounded-2xl border p-3 text-left ${
                selected?.id === thread.id ? "border-teal-500 bg-teal-50" : "border-slate-200"
              }`}
            >
              <div className="flex justify-between gap-2">
                <span className="font-semibold text-slate-900">{thread.subject || "相談"}</span>
                <span className="shrink-0 text-xs font-semibold text-teal-700">
                  {thread.unread ? "未読 ・ " : ""}{statusLabel[thread.status]}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-sm text-slate-600">{thread.last_message}</p>
              <p className="mt-1 text-xs text-slate-500">
                {thread.category} ・ {thread.priority === "high" ? "優先度高" : "通常"} ・ {elapsed(thread.last_message_at)}
              </p>
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
        {error ? <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
        {summary ? (
          <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">
            <h2 className="font-bold text-slate-900">会員概要</h2>
            <p className="mt-2">
              {summary.member_code} ・ {summary.store_name || "店舗未設定"} ・ {summary.plan_label || "プラン未設定"}
            </p>
            <p>次回予約: {formatDate(summary.next_reservation?.start_at)} {summary.next_reservation?.store_name || ""}</p>
            <p>直近来店: {formatDate(summary.last_visit_at)}</p>
            {summary.latest_karte ? (
              <p className="mt-2 leading-6">
                直近カルテ: {summary.latest_karte.date} ・ {summary.latest_karte.store_name || ""} ・{" "}
                {summary.latest_karte.trainer_name || ""}<br />
                {summary.latest_karte.summary}
              </p>
            ) : (
              <p className="mt-2">直近カルテはありません。</p>
            )}
          </div>
        ) : null}

        {!selected ? <p className="mt-5 text-sm text-slate-500">左から相談を選んでください。</p> : null}
        {selected ? (
          <>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <h2 className="mr-auto text-lg font-bold text-slate-900">{selected.subject || "相談"}</h2>
              <select
                value={selected.assigned_trainer_id ?? ""}
                onChange={(event) => void patchThread({ assigned_trainer_id: event.target.value || null })}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">担当未設定</option>
                {(summary?.trainers ?? []).map((trainer) => (
                  <option key={trainer.id} value={trainer.id}>{trainer.display_name}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void patchThread({ status: selected.status === "resolved" ? "waiting_staff" : "resolved" })}
                className="rounded-full border border-slate-300 px-4 py-2 text-sm font-semibold"
              >
                {selected.status === "resolved" ? "再開する" : "解決済みにする"}
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {messages.map((message) => (
                <div key={message.id} className={message.sender_type === "staff" ? "text-right" : "text-left"}>
                  <div
                    className={`inline-block max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-left text-sm leading-6 ${
                      message.sender_type === "staff" ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-800"
                    }`}
                  >
                    {message.body}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {message.sender_type === "member" ? "会員" : message.sender_label || "Abodyスタッフ"} ・ {formatDate(message.created_at)}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-5 rounded-2xl border border-violet-200 bg-violet-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-bold text-violet-950">AI分類・要約・返信案</h3>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void generateAi()}
                  className="rounded-full bg-violet-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40"
                >
                  AI案を作る
                </button>
              </div>
              {latestAi?.status === "completed" ? (
                <div className="mt-3 text-sm leading-6 text-violet-950">
                  <p>分類: {latestAi.category} ・ 優先度: {latestAi.priority} ・ 確信度: {latestAi.confidence ?? "—"}</p>
                  <p className="mt-1">要約: {latestAi.summary}</p>
                  <p className="mt-2 whitespace-pre-wrap rounded-xl bg-white/70 p-3">{latestAi.draft_reply}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReply(latestAi.draft_reply ?? "");
                        setAiRunId(latestAi.id);
                      }}
                      className="rounded-full bg-violet-700 px-4 py-2 font-semibold text-white"
                    >
                      編集欄へ入れる
                    </button>
                    <button type="button" onClick={() => void rateAi(latestAi, 1)} className="rounded-full border border-violet-300 px-4 py-2">
                      良い{latestAi.staff_rating === 1 ? " ✓" : ""}
                    </button>
                    <button type="button" onClick={() => void rateAi(latestAi, -1)} className="rounded-full border border-violet-300 px-4 py-2">
                      良くない{latestAi.staff_rating === -1 ? " ✓" : ""}
                    </button>
                  </div>
                  <input
                    value={feedback}
                    onChange={(event) => setFeedback(event.target.value)}
                    placeholder="AI案へのコメント（任意、評価ボタンで保存）"
                    className="mt-3 w-full rounded-xl border border-violet-200 bg-white px-3 py-2"
                  />
                </div>
              ) : (
                <p className="mt-2 text-sm text-violet-900">AI案は会員へ直接送られません。スタッフが確認してから返信します。</p>
              )}
            </div>

            <textarea
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              maxLength={4000}
              rows={5}
              placeholder="返信を書いてください"
              className="mt-4 w-full rounded-2xl border border-slate-300 px-3 py-2.5"
            />
            <button
              type="button"
              disabled={busy || !reply.trim()}
              onClick={() => void sendReply()}
              className="mt-2 w-full rounded-full bg-slate-900 py-3 font-bold text-white disabled:opacity-40"
            >
              {busy ? "送信中…" : "返信する"}
            </button>
          </>
        ) : null}
      </section>
    </div>
  );
}
