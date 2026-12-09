"use client";

import { DateTime } from "luxon";
import { useMemo, useState } from "react";

const TZ = "Asia/Tokyo";
const RANKS = ["第1希望", "第2希望", "第3希望"] as const;
const KINDS = [
  { value: "training", label: "トレーニング" },
  { value: "stretch", label: "ストレッチ" },
  { value: "both", label: "トレーニングとストレッチ" },
] as const;

const OFFER_KINDS = [
  {
    value: "coupon",
    title: "クーポンを利用して予約する",
    detail: "パーソナルストレッチ30分　1,100円（通常4,400円）",
    note: "12月29日（火）までのご来店",
  },
  {
    value: "personal",
    title: "パーソナルの無料体験のみ予約する",
    detail: "カウンセリング込み60分　0円",
    note: "",
  },
] as const;
type Choice = { date: string; time: string };

function times() {
  const list: string[] = [];
  for (let hour = 8; hour <= 21; hour += 1) {
    list.push(`${String(hour).padStart(2, "0")}:00`);
    if (hour < 21) list.push(`${String(hour).padStart(2, "0")}:30`);
  }
  return list;
}

const TIME_OPTIONS = times();

function emptyChoices(): Choice[] {
  return [
    { date: "", time: "" },
    { date: "", time: "" },
    { date: "", time: "" },
  ];
}

function formatChoice(choice: Choice) {
  const dt = DateTime.fromFormat(`${choice.date} ${choice.time}`, "yyyy-MM-dd HH:mm", { zone: TZ });
  if (!dt.isValid) return "";
  return dt.setLocale("ja").toFormat("M/d（ccc） HH:mm");
}

function kindLabel(kind: string) {
  return (
    KINDS.find((item) => item.value === kind)?.label ??
    OFFER_KINDS.find((item) => item.value === kind)?.title ??
    ""
  );
}

export function BookingForm(props: {
  userId: string;
  encoded: string;
  sig: string;
  channelKey: string;
  storeName: string;
  contact?: "line" | "phone";
  storeSlug?: string;
  offer?: "coupon";
}) {
  const byPhone = props.contact === "phone";
  const couponOffer = props.offer === "coupon" && !byPhone;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [kind, setKind] = useState(couponOffer ? "" : "training");
  const [choices, setChoices] = useState<Choice[]>(emptyChoices);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string[]>([]);
  const [lineUrl, setLineUrl] = useState("");
  const dates = useMemo(() => {
    const start = DateTime.now().setZone(TZ).startOf("day");
    return Array.from({ length: 21 }, (_, index) => {
      const day = start.plus({ days: index });
      return { value: day.toISODate() ?? "", label: day.setLocale("ja").toFormat("M/d（ccc）") };
    }).filter((item) => item.value);
  }, []);

  function update(index: number, patch: Partial<Choice>) {
    setChoices((current) => current.map((choice, i) => (i === index ? { ...choice, ...patch } : choice)));
  }

  function scheduleError() {
    if (choices.some((choice) => !choice.date || !choice.time)) {
      return "第1希望から第3希望まで、日付と時間を選んでください。";
    }
    const keys = choices.map((choice) => `${choice.date} ${choice.time}`);
    if (new Set(keys).size !== keys.length) return "同じ日時は1つにしてください。";
    const now = DateTime.now().setZone(TZ);
    const past = choices.some((choice) => {
      const dt = DateTime.fromFormat(`${choice.date} ${choice.time}`, "yyyy-MM-dd HH:mm", { zone: TZ });
      return !dt.isValid || dt < now;
    });
    if (past) return "過ぎた日時は選べません。";
    return "";
  }

  function goInfo() {
    const issue = scheduleError() || (couponOffer && !kind ? "予約の種類を選んでください。" : "");
    setError(issue);
    if (issue) return;
    setStep(2);
  }

  async function submit() {
    setError("");
    const trimmed = name.trim();
    if (!trimmed) {
      setError("お名前を入力してください。");
      return;
    }
    const phoneDigits = phone.replace(/[^\d]/g, "");
    if (byPhone ? phoneDigits.length < 10 || phoneDigits.length > 13 : phone.trim() && (phoneDigits.length < 10 || phoneDigits.length > 13)) {
      setError(byPhone ? "電話番号を入力してください。" : "電話番号を確認してください。");
      return;
    }
    if (byPhone && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("メールアドレスを入力してください。");
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/trial-booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          byPhone
            ? { from: "ig", store: props.storeSlug, name: trimmed, phone: phone.trim(), email: email.trim(), kind, choices }
            : { u: props.userId, s: props.encoded, sig: props.sig, ch: props.channelKey, name: trimmed, phone: phone.trim(), kind, choices }
        ),
      });
      const body = (await res.json().catch(() => null)) as { error?: string; choices?: string[]; lineUrl?: string } | null;
      if (!res.ok) {
        setError(body?.error || "送信できませんでした。もう一度押してください。");
        setSending(false);
        return;
      }
      setLineUrl(body?.lineUrl ?? "");
      setDone(body?.choices ?? choices.map(formatChoice));
      setStep(3);
    } catch {
      setError("送信できませんでした。もう一度押してください。");
      setSending(false);
    }
  }

  return (
    <main className="tb">
      <style>{css}</style>
      <div className="tb-sheet">
        {props.storeName === "上野" ? (
          <img className="tb-hero" src="/trial-booking/ueno-hero.jpg" alt="Abody 上野店の体験予約フォーム" />
        ) : (
          <header className="tb-banner">
            <p>Abody</p>
            <strong>{props.storeName}店 無料体験予約</strong>
          </header>
        )}
        <Steps current={step} />
        {step === 1 ? (
          <section className="tb-body">
            <p className="tb-step">STEP 1 / 3</p>
            <h1>ご都合の良い日時を第3希望までお選びください</h1>
            <p className="tb-lead">スケジュールを確認し、ご案内させていただきます！</p>
            {couponOffer ? (
              <div className="tb-offer">
                {OFFER_KINDS.map((item) => (
                  <label key={item.value} className={kind === item.value ? "is-on" : ""}>
                    <input type="radio" name="kind" checked={kind === item.value} onChange={() => setKind(item.value)} />
                    <span>
                      <strong>{item.title}</strong>
                      <em>{item.detail}</em>
                      {item.note ? <small>{item.note}</small> : null}
                    </span>
                  </label>
                ))}
              </div>
            ) : (
              <div className="tb-kind">
                <div className="tb-kind-head">
                  <span>体験内容（希望）</span>
                  <strong>料金0円</strong>
                </div>
                <p className="tb-duration">所要時間、カウンセリング込みで60分</p>
                {KINDS.map((item) => (
                  <label key={item.value} className={kind === item.value ? "is-on" : ""}>
                    <input type="radio" name="kind" checked={kind === item.value} onChange={() => setKind(item.value)} />
                    {item.label}
                  </label>
                ))}
              </div>
            )}
            {choices.map((choice, index) => (
              <div className="tb-choice" key={RANKS[index]}>
                <p>{RANKS[index]}</p>
                <label>
                  <CalendarIcon />
                  <select required value={choice.date} onChange={(event) => update(index, { date: event.target.value })}>
                    <option value="">日付を選択</option>
                    {dates.map((date) => (
                      <option key={date.value} value={date.value}>
                        {date.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <ClockIcon />
                  <select required value={choice.time} onChange={(event) => update(index, { time: event.target.value })}>
                    <option value="">時間を選択</option>
                    {TIME_OPTIONS.map((time) => (
                      <option key={time} value={time}>
                        {time}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ))}
            <Features />
            {choices.every((choice) => choice.date && choice.time) && scheduleError() ? <p className="tb-error">{scheduleError()}</p> : null}
            <button type="button" className="tb-next" onClick={goInfo} disabled={Boolean(scheduleError()) || (couponOffer && !kind)}>
              次へ（お客様情報の入力）
              <ArrowIcon />
            </button>
            <p className="tb-note">
              {byPhone ? (
                <>
                  ※ 確定後、メールで店舗の公式LINEをご案内します。
                  <br />
                  リマインドはその公式LINEへお送りします。
                </>
              ) : (
                <>
                  ※ 送信後、スタッフよりLINEにて
                  <br />
                  予約確定のご連絡をいたします。
                </>
              )}
            </p>
          </section>
        ) : null}
        {step === 2 ? (
          <section className="tb-body">
            <p className="tb-step">STEP 2 / 3</p>
            <h1>お客様情報を入力してください</h1>
            <p className="tb-lead">体験内容は{kindLabel(kind)}です。第1希望は{formatChoice(choices[0])}です。</p>
            <label className="tb-text">
              お名前
              <input value={name} onChange={(event) => setName(event.target.value)} maxLength={40} placeholder="山田 花子" />
            </label>
            <label className="tb-text">
              {byPhone ? "電話番号（必須）" : "電話番号"}
              <input value={phone} onChange={(event) => setPhone(event.target.value)} inputMode="tel" maxLength={20} placeholder="09012345678" />
            </label>
            {byPhone ? (
              <label className="tb-text">
                メールアドレス（必須）
                <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" maxLength={80} placeholder="hana@example.com" />
              </label>
            ) : null}
            {error ? <p className="tb-error">{error}</p> : null}
            <button type="button" className="tb-next" onClick={submit} disabled={sending}>
              {sending ? "送信中" : "この内容で送る"}
              <ArrowIcon />
            </button>
            <button type="button" className="tb-back" onClick={() => { setError(""); setStep(1); }} disabled={sending}>
              日時の選択に戻る
            </button>
          </section>
        ) : null}
        {step === 3 ? (
          <section className="tb-body">
            <p className="tb-step">STEP 3 / 3</p>
            <h1>送信完了</h1>
            <p className="tb-lead">
              {byPhone
                ? "ご希望を受け付けました。下のボタンから公式LINEを追加してください。追加すると、メッセージ欄に英数字が入った状態になります。意味が分からなくても、書き換えずにそのまま送信してください。確定後のリマインドは、このLINEに届きます。"
                : "ご希望を受け付けました。スタッフよりLINEにて、予約確定のご連絡をいたします。"}
            </p>
            {byPhone ? <LineSendGuide /> : null}
            {byPhone && lineUrl ? (
              <a className="tb-line" href={lineUrl}>
                公式LINEを追加する
              </a>
            ) : null}
            <ul className="tb-done">
              <li>
                <span>体験内容</span>
                {kindLabel(kind)}
              </li>
              {done.map((label, index) => (
                <li key={label}>
                  <span>{RANKS[index]}</span>
                  {label.replace(/^第[123]希望\s*/, "")}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}

function LineSendGuide() {
  return (
    <figure className="tb-guide">
      <svg viewBox="0 0 340 176" role="img" aria-label="追加するとメッセージ欄に英数字が入ります。書き換えずに、右の緑のボタンで送信してください。">
        <rect width="340" height="176" rx="16" fill="#f7f4f2" />
        <text x="16" y="28" fill="#6d564c" fontSize="13" fontWeight="700">
          追加すると、入力欄はこうなります
        </text>
        <rect x="12" y="44" width="316" height="58" rx="29" fill="#fff" stroke="#e4e4e4" />
        <text x="28" y="79" fill="#222" fontSize="18" fontWeight="800">
          TB-XXXXXXXX
        </text>
        <circle cx="294" cy="73" r="18" fill="#06c755" />
        <path d="M286 73h12M293 67l7 6-7 6" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M294 148v-28" fill="none" stroke="#06c755" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M288 126l6-7 6 7" fill="none" stroke="#06c755" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <text x="16" y="132" fill="#2a211c" fontSize="13" fontWeight="800">
          入っている英数字は、そのまま
        </text>
        <text x="16" y="158" fill="#06c755" fontSize="14" fontWeight="800">
          緑のボタンで送信
        </text>
      </svg>
    </figure>
  );
}

function Steps(props: { current: 1 | 2 | 3 }) {
  const items = ["日時の選択", "お客様情報", "送信完了"];
  return (
    <ol className="tb-steps">
      {items.map((label, index) => (
        <li key={label} className={index + 1 === props.current ? "is-on" : index + 1 < props.current ? "is-done" : ""}>
          <span>{index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

function Features() {
  return (
    <ul className="tb-features">
      <li><DoorIcon />完全個室</li>
      <li><PersonIcon />毎回<br />マンツーマン</li>
      <li><DumbbellIcon />トレーニング<br />対応</li>
      <li><StretchIcon />ストレッチ<br />対応</li>
      <li><ShieldIcon />初心者でも<br />安心</li>
      <li><CalendarIcon />当日キャンセル<br />料なし</li>
    </ul>
  );
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h12M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M8 3v4M16 3v4M4 10h16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 8v5l3 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
function DoorIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 20V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v15" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M14 12h.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function PersonIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M6 19c1.2-3 3.2-4.5 6-4.5S16.8 16 18 19" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function DumbbellIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 9v6M18 9v6M4 10v4M20 10v4M8 12h8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function StretchIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="8" cy="6" r="2" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8 8l2 5-3 6M10 13l5 1 2 6M15 14l3-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function ShieldIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3l7 3v6c0 4.2-2.8 7.2-7 9-4.2-1.8-7-4.8-7-9V6l7-3z" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

const css = `
.tb { min-height: 100vh; background: #fff; color: #2a211c; }
.tb-sheet { max-width: 430px; margin: 0 auto; }
.tb-hero { display: block; width: 100%; height: auto; }
.tb-banner { padding: 28px 20px 22px; background: #9d2433; color: #fff; }
.tb-banner p { margin: 0; font-size: 13px; font-weight: 800; letter-spacing: 0.08em; }
.tb-banner strong { display: block; margin-top: 6px; font-size: 22px; line-height: 1.4; font-weight: 800; }
.tb-steps { display: flex; align-items: flex-start; justify-content: space-between; margin: 0; padding: 8px 28px 0; list-style: none; }
.tb-steps li { position: relative; flex: 1; text-align: center; font-size: 11px; font-weight: 700; color: #b7aea8; line-height: 1.35; }
.tb-steps li span { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; margin: 0 auto 6px; border-radius: 50%; background: #efe7e3; color: #9a8d86; font-size: 13px; }
.tb-steps li.is-on { color: #9d2433; }
.tb-steps li.is-on span, .tb-steps li.is-done span { background: #9d2433; color: #fff; }
.tb-steps li:not(:last-child)::after { content: ""; position: absolute; top: 14px; left: calc(50% + 20px); width: calc(100% - 40px); height: 2px; background: #eadfd9; }
.tb-body { padding: 18px 16px 36px; }
.tb-step { margin: 0; color: #9d2433; font-size: 13px; font-weight: 800; font-style: italic; letter-spacing: 0.04em; }
.tb h1 { margin: 6px 0 0; font-size: 22px; line-height: 1.4; font-weight: 800; }
.tb-lead { margin: 8px 0 0; color: #6d625c; font-size: 13px; line-height: 1.7; }
.tb-kind { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 14px; padding: 8px; border: 1px solid #f0e4df; border-radius: 12px; background: #fff; }
.tb-kind-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex: 0 0 100%; }
.tb-kind-head span { color: #6d625c; font-size: 11px; font-weight: 700; line-height: 1.35; }
.tb-kind-head strong { color: #9d2433; font-size: 13px; font-weight: 800; white-space: nowrap; }
.tb-duration { flex: 0 0 100%; margin: 0 0 2px; color: #6d625c; font-size: 12px; font-weight: 700; line-height: 1.45; }
.tb-kind label { display: flex; flex: 1 1 auto; align-items: center; justify-content: center; gap: 4px; min-height: 36px; padding: 0 8px; border: 1px solid transparent; border-radius: 999px; color: #4d433e; font-size: 12px; font-weight: 700; white-space: nowrap; }
.tb-kind label.is-on { border-color: #9d2433; color: #9d2433; }
.tb-kind input { width: 14px; height: 14px; margin: 0; accent-color: #9d2433; }
.tb-offer { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }
.tb-offer label { display: flex; align-items: flex-start; gap: 8px; padding: 12px; border: 1px solid #f0e4df; border-radius: 12px; background: #fff; }
.tb-offer label.is-on { border-color: #9d2433; background: #fff8f6; }
.tb-offer input { width: 16px; height: 16px; margin: 2px 0 0; accent-color: #9d2433; }
.tb-offer span { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.tb-offer strong { color: #2a211c; font-size: 14px; line-height: 1.45; }
.tb-offer label.is-on strong { color: #9d2433; }
.tb-offer em { color: #6d625c; font-size: 12px; font-style: normal; font-weight: 700; line-height: 1.45; }
.tb-offer small { color: #9a8d86; font-size: 11px; line-height: 1.45; }
.tb-choice { display: flex; align-items: center; gap: 6px; margin-top: 10px; }
.tb-choice p { flex: 0 0 72px; margin: 0; border-radius: 8px; background: #9d2433; color: #fff; text-align: center; font-size: 13px; font-weight: 800; line-height: 40px; }
.tb-choice label { position: relative; flex: 1 1 0; min-width: 0; }
.tb-choice svg { position: absolute; left: 8px; top: 11px; width: 16px; height: 16px; color: #9d2433; pointer-events: none; }
.tb-choice select { display: block; width: 100%; min-width: 0; height: 40px; box-sizing: border-box; border: 1px solid #eadfd9; border-radius: 10px; background: #fff; color: #2a211c; font-size: 16px; padding: 0 8px 0 28px; }
.tb-features { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px 4px; margin: 18px 0 0; padding: 14px 8px; list-style: none; border: 1px solid #f0e4df; border-radius: 14px; background: #fffaf8; }
.tb-features li { text-align: center; color: #6d564c; font-size: 11px; font-weight: 700; line-height: 1.35; }
.tb-features svg { display: block; width: 22px; height: 22px; margin: 0 auto 4px; color: #9d2433; }
.tb-next { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 54px; margin-top: 16px; border: 0; border-radius: 999px; background: #9d2433; color: #fff; font-size: 16px; font-weight: 800; }
.tb-line { display: flex; align-items: center; justify-content: center; width: 100%; min-height: 54px; margin-top: 16px; border-radius: 999px; background: #06c755; color: #fff; font-size: 16px; font-weight: 800; text-decoration: none; box-sizing: border-box; }
.tb-guide { margin: 14px 0 0; }
.tb-guide svg { display: block; width: 100%; height: auto; }
.tb-next:disabled { background: #c7a3a8; }
.tb-next svg { width: 18px; height: 18px; }
.tb-back { display: block; width: 100%; margin-top: 10px; border: 0; background: transparent; color: #8a7b74; font-size: 13px; font-weight: 700; }
.tb-note { margin: 12px 0 0; color: #8a7b74; font-size: 11px; line-height: 1.6; text-align: center; }
.tb-error { margin: 12px 0 0; color: #9d2433; font-size: 13px; font-weight: 700; }
.tb-text { display: block; margin-top: 14px; font-size: 13px; font-weight: 800; }
.tb-text input { display: block; width: 100%; box-sizing: border-box; height: 48px; margin-top: 6px; border: 1px solid #eadfd9; border-radius: 12px; padding: 0 14px; color: #2a211c; font-size: 16px; }
.tb-done { margin: 16px 0 0; padding: 0; list-style: none; }
.tb-done li { display: flex; justify-content: space-between; gap: 12px; margin-top: 8px; padding: 12px 14px; border: 1px solid #f0e4df; border-radius: 12px; font-size: 14px; font-weight: 800; }
.tb-done span { color: #9d2433; font-size: 12px; }
`;
