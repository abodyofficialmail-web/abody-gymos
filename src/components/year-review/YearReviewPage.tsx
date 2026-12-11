"use client";

import { useEffect, useMemo, useState } from "react";
import { compressImageFile } from "@/lib/compressImageFile";
import {
  YEAR_REVIEW_ACCENT,
  YEAR_REVIEW_INTRO,
  YEAR_REVIEW_Q1,
  YEAR_REVIEW_Q10,
  YEAR_REVIEW_Q2,
  YEAR_REVIEW_Q3,
  YEAR_REVIEW_Q5,
  YEAR_REVIEW_Q8,
  YEAR_REVIEW_Q8_MAX,
  YEAR_REVIEW_Q9,
  YEAR_REVIEW_Q9_EXCLUSIVE,
  YEAR_REVIEW_THANKS,
  YEAR_REVIEW_TITLE,
  toggleYearReviewChoice,
  validateYearReviewAnswers,
  yearReviewShowsChangeDetail,
  type YearReviewChoice,
} from "@/lib/yearReview2027";

type Signed = { s: string; sig: string };
type SurveyMeta = {
  member_code: string;
  member_name: string;
  store_name: string;
  already_responded: boolean;
};

function captureSigned(): Signed | null {
  if (typeof window === "undefined") return null;
  const read = (search: string) => {
    const q = search.startsWith("?") ? search.slice(1) : search;
    const p = new URLSearchParams(q);
    const s = p.get("s")?.trim() ?? "";
    const sig = p.get("sig")?.trim() ?? "";
    return s && sig ? { s, sig } : null;
  };
  const direct = read(window.location.search);
  if (direct) return direct;
  const state = new URLSearchParams(window.location.search).get("liff.state");
  if (state) {
    try {
      const decoded = decodeURIComponent(state);
      const found = read(decoded.startsWith("?") ? decoded : `?${decoded}`);
      if (found) return found;
    } catch {
      /* ignore */
    }
  }
  return null;
}

function ChoiceList({
  options,
  values,
  onToggle,
  single,
}: {
  options: readonly YearReviewChoice[];
  values: string[];
  onToggle: (id: string) => void;
  single?: boolean;
}) {
  return (
    <div className="space-y-2">
      {options.map((opt) => {
        const active = values.includes(opt.id);
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onToggle(opt.id)}
            className={[
              "w-full rounded-2xl border px-4 py-3 text-left text-sm leading-relaxed",
              active
                ? single
                  ? "border-teal-800 bg-teal-800 text-white"
                  : "border-teal-700 bg-teal-50 text-teal-950"
                : "border-slate-200 bg-white text-slate-800",
            ].join(" ")}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function Question({
  n,
  title,
  hint,
  required,
  children,
}: {
  n: string;
  title: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <div className="text-xs font-semibold text-teal-800">{n}</div>
        <h2 className="mt-1 text-base font-bold leading-relaxed text-slate-900">
          {title}
          {required ? <span className="ml-2 text-xs font-semibold text-rose-600">必須</span> : null}
        </h2>
        {hint ? <p className="mt-1 text-xs leading-relaxed text-slate-500">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function OtherField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      maxLength={200}
      rows={2}
      className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-800"
    />
  );
}

export default function YearReviewPage() {
  const [signed, setSigned] = useState<Signed | null>(null);
  const [meta, setMeta] = useState<SurveyMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [q1, setQ1] = useState("");
  const [q2, setQ2] = useState<string[]>([]);
  const [q2Other, setQ2Other] = useState("");
  const [q3, setQ3] = useState<string[]>([]);
  const [q3Other, setQ3Other] = useState("");
  const [q4, setQ4] = useState("");
  const [q5, setQ5] = useState<string[]>([]);
  const [q5Other, setQ5Other] = useState("");
  const [photoPath, setPhotoPath] = useState("");
  const [photoPreview, setPhotoPreview] = useState("");
  const [q7, setQ7] = useState("");
  const [q8, setQ8] = useState<string[]>([]);
  const [q8Other, setQ8Other] = useState("");
  const [q9, setQ9] = useState<string[]>([]);
  const [q9Other, setQ9Other] = useState("");
  const [q10, setQ10] = useState<string[]>([]);
  const [q11, setQ11] = useState("");

  const showQ2 = yearReviewShowsChangeDetail(q1);
  const heading = useMemo(() => YEAR_REVIEW_TITLE, []);
  const ready = validateYearReviewAnswers({
    q1,
    q2,
    q2_other: q2Other,
    q3,
    q3_other: q3Other,
    q4,
    q5,
    q5_other: q5Other,
    q6_photo_path: photoPath,
    q7,
    q8,
    q8_other: q8Other,
    q9,
    q9_other: q9Other,
    q10,
    q11,
  }).ok;

  useEffect(() => {
    const params = captureSigned();
    setSigned(params);
    if (!params) {
      setLoading(false);
      setErr("LINEのメッセージにある「アンケートに答える」から、もう一度開いてください。");
      return;
    }
    void (async () => {
      try {
        const res = await fetch(
          `/api/member/year-review?s=${encodeURIComponent(params.s)}&sig=${encodeURIComponent(params.sig)}`,
          { cache: "no-store" }
        );
        const json = (await res.json().catch(() => ({}))) as { error?: string; survey?: SurveyMeta };
        if (!res.ok || !json.survey) throw new Error(json.error || "読み込みに失敗しました");
        setMeta(json.survey);
        if (json.survey.already_responded) setDone(true);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "読み込みに失敗しました");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function onPhoto(file: File | null) {
    if (!file || !signed) return;
    setErr(null);
    setUploading(true);
    try {
      const compressed = await compressImageFile(file);
      const fd = new FormData();
      fd.set("s", signed.s);
      fd.set("sig", signed.sig);
      fd.set("file", compressed);
      const res = await fetch("/api/member/year-review/photos", { method: "POST", body: fd });
      const json = (await res.json().catch(() => ({}))) as { error?: string; path?: string };
      if (!res.ok || !json.path) throw new Error(json.error || "写真のアップロードに失敗しました");
      setPhotoPath(json.path);
      setPhotoPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(compressed);
      });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "写真のアップロードに失敗しました");
    } finally {
      setUploading(false);
    }
  }

  async function submit() {
    if (!signed || submitting) return;
    setErr(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/member/year-review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          s: signed.s,
          sig: signed.sig,
          answers: {
            q1,
            q2,
            q2_other: q2Other,
            q3,
            q3_other: q3Other,
            q4,
            q5,
            q5_other: q5Other,
            q6_photo_path: photoPath,
            q7,
            q8,
            q8_other: q8Other,
            q9,
            q9_other: q9Other,
            q10,
            q11,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "送信に失敗しました");
      setDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "送信に失敗しました");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="mx-auto max-w-lg p-6 text-sm text-slate-600">読み込み中…</div>;
  }

  if (done) {
    return (
      <div className="mx-auto max-w-lg p-6">
        <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{YEAR_REVIEW_THANKS}</div>
      </div>
    );
  }

  if (!meta) {
    return (
      <div className="mx-auto max-w-lg space-y-3 p-6">
        <h1 className="text-xl font-bold leading-snug text-slate-900">{heading}</h1>
        <p className="text-sm text-red-600">{err ?? "読み込みに失敗しました"}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-8 px-5 pb-28 pt-6">
      <header className="space-y-3">
        <p className="text-xs font-semibold" style={{ color: YEAR_REVIEW_ACCENT }}>
          {meta.member_name || meta.member_code}
          {meta.store_name ? `（${meta.store_name}）` : ""}
        </p>
        <h1 className="text-xl font-bold leading-snug text-slate-900">{heading}</h1>
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{YEAR_REVIEW_INTRO}</p>
        <p className="text-xs text-slate-500">全問必須です。目標のイメージ写真も1枚アップしてください。</p>
      </header>

      {err ? <div className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</div> : null}

      <div className="space-y-2">
        <h2 className="text-sm font-bold text-slate-900">入会してからの変化</h2>
      </div>

      <Question n="Q1" title="Abodyに通い始めてから、身体や生活に変化を感じていますか？" required>
        <ChoiceList
          options={YEAR_REVIEW_Q1}
          values={q1 ? [q1] : []}
          single
          onToggle={(id) => {
            setQ1(id);
            if (!yearReviewShowsChangeDetail(id)) {
              setQ2([]);
              setQ2Other("");
            }
          }}
        />
      </Question>

      {showQ2 ? (
        <Question n="Q2" title="どんな変化を感じましたか？" hint="あてはまるものをすべて選べます。" required>
          <ChoiceList options={YEAR_REVIEW_Q2} values={q2} onToggle={(id) => setQ2((cur) => toggleYearReviewChoice(cur, id))} />
          {q2.includes("other") ? (
            <OtherField value={q2Other} onChange={setQ2Other} placeholder="感じた変化を教えてください" />
          ) : null}
        </Question>
      ) : null}

      <div className="space-y-2 border-t border-slate-100 pt-6">
        <h2 className="text-sm font-bold text-slate-900">2027年の目標</h2>
      </div>

      <Question n="Q3" title="2027年は、どんなことを目標にしたいですか？" hint="あてはまるものをすべて選べます。" required>
        <ChoiceList options={YEAR_REVIEW_Q3} values={q3} onToggle={(id) => setQ3((cur) => toggleYearReviewChoice(cur, id))} />
        {q3.includes("other") ? (
          <OtherField value={q3Other} onChange={setQ3Other} placeholder="目標を教えてください" />
        ) : null}
      </Question>

      <Question
        n="Q4"
        title="具体的に「こうなりたい！」と思うことを教えてください。"
        hint="例「春までに週2回通えるようになりたい」「お気に入りのデニムをまた履きたい」「10kmの大会を完走したい」"
        required
      >
        <textarea
          value={q4}
          onChange={(e) => setQ4(e.target.value)}
          maxLength={2000}
          rows={4}
          className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-800"
        />
      </Question>

      <Question n="Q5" title="目標に向けて、トレーナーにどんなサポートをしてもらえると嬉しいですか？" hint="あてはまるものをすべて選べます。" required>
        <ChoiceList options={YEAR_REVIEW_Q5} values={q5} onToggle={(id) => setQ5((cur) => toggleYearReviewChoice(cur, id))} />
        {q5.includes("other") ? (
          <OtherField value={q5Other} onChange={setQ5Other} placeholder="希望するサポートを教えてください" />
        ) : null}
      </Question>

      <Question
        n="Q6"
        title="2027年に「こうなりたい！」と思うイメージがあれば、写真を1枚アップしてください📷"
        hint="「この頃の自分に戻りたい」と思う昔の写真、目指したい姿勢や体型、着られるようになりたい服、挑戦したいスポーツなど、目標がイメージできる写真を1枚送ってください。顔が写っていなくても大丈夫です。"
        required
      >
        <label className="block rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-4 text-sm text-slate-700">
          <input
            type="file"
            accept="image/*"
            className="block w-full text-sm"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              e.target.value = "";
              void onPhoto(file);
            }}
          />
          <span className="mt-2 block text-xs text-slate-500">{uploading ? "アップロード中…" : "1枚まで"}</span>
        </label>
        {photoPreview ? (
          <div className="space-y-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoPreview} alt="選んだ目標イメージ" className="max-h-72 w-full rounded-2xl object-contain" />
            <button
              type="button"
              className="text-sm text-slate-500 underline"
              onClick={() => {
                setPhotoPath("");
                setPhotoPreview((prev) => {
                  if (prev) URL.revokeObjectURL(prev);
                  return "";
                });
                setQ7("");
              }}
            >
              写真を外す
            </button>
          </div>
        ) : null}
      </Question>

      <Question
        n="Q7"
        title="写真のどんなところを目標にしたいですか？"
        hint="例「この頃みたいにデニムをすっきり履きたい」「この写真のように、肩の力を抜いて背筋を伸ばしたい」"
        required
      >
        <textarea
          value={q7}
          onChange={(e) => setQ7(e.target.value)}
          maxLength={2000}
          rows={3}
          className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-800"
        />
      </Question>

      <div className="space-y-2 border-t border-slate-100 pt-6">
        <h2 className="text-sm font-bold text-slate-900">Abodyのいいところ・改善してほしいところ</h2>
      </div>

      <Question
        n="Q8"
        title="Abodyに通っていて「ここがいいな」「これからも続けてほしいな」と感じるところはどこですか？"
        hint="1つ以上、最大3つまで選べます。"
        required
      >
        <ChoiceList
          options={YEAR_REVIEW_Q8}
          values={q8}
          onToggle={(id) => setQ8((cur) => toggleYearReviewChoice(cur, id, { max: YEAR_REVIEW_Q8_MAX }))}
        />
        {q8.length >= YEAR_REVIEW_Q8_MAX ? <p className="text-xs text-slate-500">3つまで選べます。</p> : null}
        {q8.includes("other") ? (
          <OtherField value={q8Other} onChange={setQ8Other} placeholder="続けてほしいところを教えてください" />
        ) : null}
      </Question>

      <Question n="Q9" title="「こうなるともっと通いやすい」と思うところはありますか？" hint="あてはまるものをすべて選べます。「今のところ特にない」も選べます。" required>
        <ChoiceList
          options={YEAR_REVIEW_Q9}
          values={q9}
          onToggle={(id) => setQ9((cur) => toggleYearReviewChoice(cur, id, { exclusive: YEAR_REVIEW_Q9_EXCLUSIVE }))}
        />
        {q9.includes("other") ? (
          <OtherField value={q9Other} onChange={setQ9Other} placeholder="通いやすくなる点を教えてください" />
        ) : null}
      </Question>

      <Question
        n="Q10"
        title="普段、Abodyに通いやすい曜日・時間帯を教えてください。"
        hint="現在の空き状況にかかわらず、ご自身が通いやすい時間帯をすべてお選びください。"
        required
      >
        <ChoiceList options={YEAR_REVIEW_Q10} values={q10} onToggle={(id) => setQ10((cur) => toggleYearReviewChoice(cur, id))} />
      </Question>

      <Question
        n="Q11"
        title="Abodyに通っていて印象に残っていることや、改善してほしいことがあれば教えてください。"
        hint="例「前回のトレーニング内容を覚えてくれていて嬉しかったです」「火曜と木曜の19:30ごろに空き枠が増えると通いやすいです」"
        required
      >
        <textarea
          value={q11}
          onChange={(e) => setQ11(e.target.value)}
          maxLength={2000}
          rows={4}
          className="w-full rounded-2xl border border-slate-200 px-4 py-3 text-sm text-slate-800"
        />
      </Question>

      <div className="fixed inset-x-0 bottom-0 border-t border-slate-200 bg-white/95 p-3 backdrop-blur">
        <div className="mx-auto max-w-lg">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={submitting || uploading || !ready}
            className="w-full rounded-2xl px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
            style={{ backgroundColor: YEAR_REVIEW_ACCENT }}
          >
            {submitting ? "送信中…" : "回答を送る"}
          </button>
        </div>
      </div>
    </div>
  );
}
