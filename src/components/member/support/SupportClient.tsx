"use client";

import { useCallback, useEffect, useState } from "react";

type Thread = {
  id: string;
  status: "waiting_staff" | "waiting_member" | "resolved";
  category: string;
  subject: string | null;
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

const categories = [
  ["general", "その他・相談"],
  ["reservation", "予約"],
  ["karte", "トレーニング・カルテ"],
  ["body", "身体のこと"],
  ["meal", "食事"],
  ["payment", "料金・プラン"],
  ["other", "その他"],
] as const;
const statusLabel = { waiting_staff: "未対応", waiting_member: "返信あり", resolved: "解決済み" };

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function SupportClient() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [selected, setSelected] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [category, setCategory] = useState("general");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadThreads = useCallback(async () => {
    const res = await fetch("/api/member/support/threads", { cache: "no-store" });
    if (!res.ok) throw new Error("load");
    const data = (await res.json()) as { threads: Thread[] };
    setThreads(data.threads);
    return data.threads;
  }, []);

  const openThread = useCallback(async (thread: Thread) => {
    setSelected(thread);
    setError("");
    const res = await fetch(`/api/member/support/threads/${thread.id}`, { cache: "no-store" });
    if (!res.ok) {
      setError("相談を読み込めませんでした。");
      return;
    }
    const data = (await res.json()) as { thread: Thread; messages: Message[] };
    setSelected({ ...thread, ...data.thread, unread: false });
    setMessages(data.messages);
    await fetch(`/api/member/support/threads/${thread.id}/read`, { method: "POST" }).catch(() => undefined);
    setThreads((current) => current.map((item) => (item.id === thread.id ? { ...item, unread: false } : item)));
  }, []);

  useEffect(() => {
    void loadThreads()
      .then((loaded) => {
        const requested = new URLSearchParams(window.location.search).get("thread");
        const target = loaded.find((thread) => thread.id === requested);
        if (target) void openThread(target);
      })
      .catch(() => setError("相談を読み込めませんでした。SQL実行前はこの表示になります。"));
  }, [loadThreads, openThread]);

  async function createThread() {
    if (!body.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/member/support/threads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          category,
          subject: subject.trim() || undefined,
          body: body.trim(),
          client_message_id: crypto.randomUUID(),
        }),
      });
      if (!res.ok) throw new Error("create");
      const data = (await res.json()) as { thread: Thread; message: Message };
      setBody("");
      setSubject("");
      await loadThreads();
      setSelected({ ...data.thread, last_message: data.message.body, unread: false });
      setMessages([data.message]);
    } catch {
      setError("送信できませんでした。少し待ってからもう一度試してください。");
    } finally {
      setBusy(false);
    }
  }

  async function sendReply() {
    if (!selected || !reply.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/member/support/threads/${selected.id}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ body: reply.trim(), client_message_id: crypto.randomUUID() }),
      });
      if (!res.ok) throw new Error("reply");
      const data = (await res.json()) as { message: Message };
      setMessages((current) => [...current, data.message]);
      setSelected({ ...selected, status: "waiting_staff" });
      setReply("");
      await loadThreads();
    } catch {
      setError("返信を送信できませんでした。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-md px-4 pb-28 pt-5 text-white">
      <div className="text-[11px] font-semibold tracking-[0.18em] text-[#48E5B5]">SUPPORT</div>
      <h1 className="mt-1 text-xl font-bold">相談</h1>
      <p className="mt-1 text-sm text-[#91A6B0]">予約やトレーニングのことをテキストで送れます。</p>
      {error ? <p className="mt-4 rounded-2xl bg-red-500/15 p-3 text-sm text-red-100">{error}</p> : null}

      <section className="mt-5 rounded-3xl bg-[#192A35] p-4">
        <h2 className="font-bold">新しい相談</h2>
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="mt-3 w-full rounded-xl bg-black/30 px-3 py-2.5"
        >
          {categories.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <input
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
          maxLength={120}
          placeholder="件名（任意）"
          className="mt-2 w-full rounded-xl bg-black/30 px-3 py-2.5 placeholder:text-white/35"
        />
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={4000}
          rows={4}
          placeholder="相談内容を書いてください"
          className="mt-2 w-full rounded-xl bg-black/30 px-3 py-2.5 placeholder:text-white/35"
        />
        <button
          type="button"
          disabled={busy || !body.trim()}
          onClick={() => void createThread()}
          className="mt-3 w-full rounded-full bg-[#48E5B5] py-3 font-bold text-[#0E1922] disabled:opacity-40"
        >
          {busy ? "送信中…" : "送信する"}
        </button>
      </section>

      <section className="mt-5 space-y-2">
        <h2 className="font-bold">これまでの相談</h2>
        {threads.length === 0 ? <p className="text-sm text-[#91A6B0]">まだ相談はありません。</p> : null}
        {threads.map((thread) => (
          <button
            key={thread.id}
            type="button"
            onClick={() => void openThread(thread)}
            className={`w-full rounded-2xl p-4 text-left ${selected?.id === thread.id ? "bg-[#223742]" : "bg-[#192A35]"}`}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">{thread.subject || "相談"}</span>
              <span className="shrink-0 text-xs text-[#48E5B5]">
                {thread.unread ? "未読 ・ " : ""}{statusLabel[thread.status]}
              </span>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-[#91A6B0]">{thread.last_message}</p>
            <p className="mt-1 text-xs text-[#91A6B0]">{formatDate(thread.last_message_at)}</p>
          </button>
        ))}
      </section>

      {selected ? (
        <section className="mt-5 rounded-3xl bg-[#192A35] p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">{selected.subject || "相談"}</h2>
            <span className="text-xs text-[#48E5B5]">{statusLabel[selected.status]}</span>
          </div>
          <div className="mt-4 space-y-3">
            {messages.map((message) => (
              <div key={message.id} className={message.sender_type === "member" ? "text-right" : "text-left"}>
                <div
                  className={`inline-block max-w-[88%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-left text-sm leading-6 ${
                    message.sender_type === "member" ? "bg-[#48E5B5] text-[#0E1922]" : "bg-black/30 text-white"
                  }`}
                >
                  {message.body}
                </div>
                <p className="mt-1 text-[11px] text-[#91A6B0]">
                  {message.sender_type === "member" ? "あなた" : message.sender_label || "Abodyスタッフ"} ・ {formatDate(message.created_at)}
                </p>
              </div>
            ))}
          </div>
          <textarea
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            maxLength={4000}
            rows={3}
            placeholder={selected.status === "resolved" ? "返信すると相談を再開します" : "返信を書いてください"}
            className="mt-4 w-full rounded-xl bg-black/30 px-3 py-2.5 placeholder:text-white/35"
          />
          <button
            type="button"
            disabled={busy || !reply.trim()}
            onClick={() => void sendReply()}
            className="mt-2 w-full rounded-full bg-[#48E5B5] py-3 font-bold text-[#0E1922] disabled:opacity-40"
          >
            返信する
          </button>
        </section>
      ) : null}
    </main>
  );
}
