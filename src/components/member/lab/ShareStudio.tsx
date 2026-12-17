"use client";

import { formatKg } from "@/lib/memberLabActivity";
import { useEffect, useRef, useState } from "react";

export type ShareKind = "best" | "goal" | "month" | "compare";
export type ShareSize = "story" | "post";

export type ShareDraft = {
  kind: ShareKind;
  exercise?: string;
  firstKg?: number;
  latestKg?: number;
  growthPct?: number | null;
  updated?: boolean;
  visitCount?: number;
  visitGoal?: number | null;
  totalMinutes?: number | null;
  personalBestCount?: number;
  monthLabel?: string;
  topLine?: string | null;
  weightText?: string | null;
  beforeUrl?: string | null;
  afterUrl?: string | null;
  beforeDate?: string | null;
  afterDate?: string | null;
};

const SIZE: Record<ShareSize, { w: number; h: number; label: string }> = {
  story: { w: 1080, h: 1920, label: "ストーリー" },
  post: { w: 1080, h: 1350, label: "投稿" },
};

async function loadImage(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("photo");
  const blob = await res.blob();
  return createImageBitmap(blob);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, lineHeight: number, maxLines: number) {
  let line = "";
  let used = 0;
  for (const ch of text) {
    const next = line + ch;
    if (ctx.measureText(next).width > maxWidth && line) {
      ctx.fillText(line, x, y + used * lineHeight);
      used += 1;
      line = ch;
      if (used >= maxLines - 1) break;
    } else {
      line = next;
    }
  }
  if (used < maxLines) ctx.fillText(line, x, y + used * lineHeight);
}

export function ShareStudio({
  draft,
  memberName,
  memberCode,
  onClose,
}: {
  draft: ShareDraft;
  memberName: string;
  memberCode: string;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<ShareSize>("story");
  const [showName, setShowName] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [showWeight, setShowWeight] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, h } = SIZE[size];
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let cancelled = false;
    (async () => {
      try {
        await document.fonts.load("700 72px Inter");
        await document.fonts.load("700 64px 'Noto Sans JP'");
      } catch {
        // 読み込めないときは端末のフォントで描く
      }
      if (cancelled) return;
      ctx.fillStyle = "#0E1922";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#48E5B5";
      ctx.font = "700 42px Inter, sans-serif";
      ctx.fillText("ABODY LAB", 72, 120);
      ctx.fillStyle = "#91A6B0";
      ctx.font = "500 28px 'Noto Sans JP', sans-serif";
      ctx.fillText("成長を、科学する。", 72, 168);
      let y = 280;
      ctx.fillStyle = "#FFFFFF";
      if (draft.kind === "best") {
        ctx.font = "700 36px 'Noto Sans JP', sans-serif";
        ctx.fillStyle = "#E7C76B";
        ctx.fillText(draft.updated ? "自己ベスト更新" : "初回からの成長", 72, y);
        y += 90;
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "700 64px 'Noto Sans JP', sans-serif";
        wrapText(ctx, draft.exercise ?? "", 72, y, w - 144, 76, 2);
        y += 180;
        ctx.font = "700 140px Inter, sans-serif";
        ctx.fillStyle = "#48E5B5";
        ctx.fillText(draft.latestKg != null ? formatKg(draft.latestKg) : "—", 72, y);
        y += 80;
        ctx.font = "500 36px 'Noto Sans JP', sans-serif";
        ctx.fillStyle = "#91A6B0";
        const from = draft.firstKg != null ? formatKg(draft.firstKg) : "—";
        const pct = draft.growthPct != null && draft.growthPct !== 0 ? `（${draft.growthPct > 0 ? "+" : ""}${draft.growthPct}%）` : "";
        ctx.fillText(`初回 ${from} から ${pct}`, 72, y);
      } else if (draft.kind === "goal") {
        ctx.font = "700 36px 'Noto Sans JP', sans-serif";
        ctx.fillStyle = "#E7C76B";
        ctx.fillText("月間目標達成", 72, y);
        y += 140;
        const rate =
          draft.visitGoal && draft.visitCount != null ? Math.min(100, Math.round((draft.visitCount / draft.visitGoal) * 100)) : null;
        ctx.font = "700 160px Inter, sans-serif";
        ctx.fillStyle = "#48E5B5";
        ctx.fillText(rate != null ? `${rate}%` : "—", 72, y);
        y += 80;
        ctx.font = "500 40px 'Noto Sans JP', sans-serif";
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText(`${draft.monthLabel ?? "今月"}  ${draft.visitCount ?? 0}/${draft.visitGoal ?? "—"}回`, 72, y);
      } else if (draft.kind === "month") {
        ctx.font = "700 36px 'Noto Sans JP', sans-serif";
        ctx.fillStyle = "#64B8DB";
        ctx.fillText(`${draft.monthLabel ?? "今月"}のトレーニング`, 72, y);
        y += 120;
        const lines = [
          `来店 ${draft.visitCount ?? 0}回`,
          draft.totalMinutes != null ? `トレーニング ${draft.totalMinutes}分` : null,
          `自己ベスト更新 ${draft.personalBestCount ?? 0}種目`,
          draft.topLine ?? null,
          showWeight ? draft.weightText ?? null : null,
        ].filter((line): line is string => Boolean(line));
        ctx.font = "700 48px 'Noto Sans JP', sans-serif";
        ctx.fillStyle = "#FFFFFF";
        for (const line of lines) {
          wrapText(ctx, line, 72, y, w - 144, 64, 2);
          y += 110;
        }
      } else {
        ctx.font = "700 36px 'Noto Sans JP', sans-serif";
        ctx.fillStyle = "#48E5B5";
        ctx.fillText("BODY TRANSFORMATION", 72, y);
        y += 70;
        const boxW = (w - 72 * 2 - 24) / 2;
        const boxH = size === "story" ? 980 : 620;
        const photos = showPhoto ? [draft.beforeUrl, draft.afterUrl] : [null, null];
        const labels = [`BEFORE ${draft.beforeDate ?? ""}`, `NOW ${draft.afterDate ?? ""}`];
        for (let i = 0; i < 2; i += 1) {
          const x = 72 + i * (boxW + 24);
          ctx.fillStyle = "#192A35";
          ctx.fillRect(x, y, boxW, boxH);
          const url = photos[i];
          if (url) {
            try {
              const bitmap = await loadImage(url);
              if (cancelled) return;
              const scale = Math.max(boxW / bitmap.width, boxH / bitmap.height);
              const dw = bitmap.width * scale;
              const dh = bitmap.height * scale;
              ctx.save();
              ctx.beginPath();
              ctx.rect(x, y, boxW, boxH);
              ctx.clip();
              ctx.drawImage(bitmap, x + (boxW - dw) / 2, y + (boxH - dh) / 2, dw, dh);
              ctx.restore();
            } catch {
              ctx.fillStyle = "#91A6B0";
              ctx.font = "500 28px 'Noto Sans JP', sans-serif";
              ctx.fillText("写真を読み込めませんでした", x + 24, y + boxH / 2);
            }
          } else {
            ctx.fillStyle = "#91A6B0";
            ctx.font = "500 28px 'Noto Sans JP', sans-serif";
            ctx.fillText(showPhoto ? "写真なし" : "写真は非公開", x + 24, y + boxH / 2);
          }
          ctx.fillStyle = "#FFFFFF";
          ctx.font = "700 28px 'Noto Sans JP', sans-serif";
          ctx.fillText(labels[i] ?? "", x, y + boxH + 48);
        }
      }
      if (!cancelled && (showName || showCode)) {
        ctx.fillStyle = "#91A6B0";
        ctx.font = "500 28px 'Noto Sans JP', sans-serif";
        const who = [showName ? memberName : "", showCode ? memberCode : ""].filter(Boolean).join("  ");
        if (who) ctx.fillText(who, 72, h - 80);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [draft, memberCode, memberName, showCode, showName, showPhoto, showWeight, size]);

  const save = async (share: boolean) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setMessage(null);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) {
      setMessage("画像を作れませんでした");
      return;
    }
    const file = new File([blob], `abody-lab-${draft.kind}.png`, { type: "image/png" });
    if (share && navigator.share && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: "ABODY LAB" });
        return;
      } catch {
        return;
      }
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = file.name;
    link.click();
    URL.revokeObjectURL(link.href);
    if (share) setMessage("この端末では共有メニューを開けないため、画像を保存しました");
  };

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-[#0E1922]/95 px-4 py-5">
      <div className="mx-auto w-full max-w-md space-y-4 pb-10">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white">シェア画像</h2>
          <button type="button" onClick={onClose} className="text-sm text-[#91A6B0]">
            閉じる
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(SIZE) as ShareSize[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setSize(key)}
              className={`min-h-10 rounded-xl text-sm font-semibold ${size === key ? "bg-[#48E5B5] text-[#0E1922]" : "bg-[#192A35] text-[#91A6B0]"}`}
            >
              {SIZE[key].label}
            </button>
          ))}
        </div>
        <canvas ref={canvasRef} className="w-full rounded-2xl bg-[#0E1922]" />
        <div className="space-y-2 rounded-2xl bg-[#192A35] p-4 text-sm text-white">
          <p className="text-[11px] leading-relaxed text-[#91A6B0]">氏名、会員番号、体重、身体写真は、選ぶまで画像に入りません。</p>
          <Toggle label="氏名を入れる" checked={showName} onChange={setShowName} />
          <Toggle label="会員番号を入れる" checked={showCode} onChange={setShowCode} />
          {draft.kind === "month" ? <Toggle label="体重の変化を入れる" checked={showWeight} onChange={setShowWeight} /> : null}
          {draft.kind === "compare" ? <Toggle label="身体写真を入れる" checked={showPhoto} onChange={setShowPhoto} /> : null}
        </div>
        {message ? <p className="text-xs text-[#E7C76B]">{message}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => void save(false)} className="min-h-11 rounded-xl bg-[#48E5B5] text-sm font-semibold text-[#0E1922]">
            保存する
          </button>
          <button type="button" onClick={() => void save(true)} className="min-h-11 rounded-xl border border-[#30454E] text-sm font-semibold text-white">
            共有する
          </button>
        </div>
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}
