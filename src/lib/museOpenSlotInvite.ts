/**
 * Muse 空き枠案内（POST /api/muse/open-slot-invites）の純粋ヘルパー。
 * DB / LINE 送信には触れないので単体テストできる。
 */
import { z } from "zod";

const slotStartSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):(00|30)$/, "時刻は HH:00 または HH:30 形式です");

export const openSlotInviteBodySchema = z
  .object({
    store_name: z.string().trim().min(1).max(50).optional(),
    store_id: z.string().uuid().optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "date は YYYY-MM-DD 形式です")
      .optional(),
    low_booking_max: z.number().int().min(0).max(31).optional().default(4),
    member_codes: z.array(z.string().trim().min(1).max(64)).max(200).optional(),
    exclude_member_codes: z.array(z.string().trim().min(1).max(64)).max(200).optional(),
    /** カードに載せる開始時刻を明示指定する（省略時はその日の空き枠すべて） */
    slot_starts: z.array(slotStartSchema).min(1).max(24).optional(),
    /** カードに表示する枠ごとのラベル（例: { "16:00": "ピラティスかストレッチ" }） */
    slot_labels: z
      .record(slotStartSchema, z.string().trim().min(1).max(30))
      .optional(),
    /**
     * 招待した会員だけが予約できる追加シフト。
     * dry_run ではシフトを作らず、送信時に booking_visibility=invite で作成・更新する。
     * 通常の予約画面には出ないため、案内した会員だけがカードから予約できる。
     */
    invite_shift: z
      .object({
        trainer_name: z.string().trim().min(1).max(50),
        start: slotStartSchema,
        end: slotStartSchema,
      })
      .optional(),
    intro: z.string().trim().min(1).max(2000).optional(),
    dry_run: z.boolean().optional().default(true),
    idempotency_key: z
      .string()
      .trim()
      .min(8)
      .max(128)
      .regex(/^[A-Za-z0-9._:-]+$/, "idempotency_key に使える文字は英数字と . _ : - です")
      .optional(),
    limit: z.number().int().min(1).max(100).optional().default(50),
  })
  .refine((x) => Boolean(x.store_name || x.store_id), {
    message: "store_name または store_id が必要です",
  })
  .refine((x) => x.dry_run || Boolean(x.idempotency_key), {
    message: "送信時（dry_run=false）は idempotency_key が必須です",
  })
  .refine((x) => !x.invite_shift || x.invite_shift.start < x.invite_shift.end, {
    message: "invite_shift.end は start より後である必要があります",
  })
  .refine(
    (x) =>
      !x.invite_shift ||
      !x.slot_starts ||
      x.slot_starts.every((s) => s >= x.invite_shift!.start && s < x.invite_shift!.end),
    { message: "slot_starts は invite_shift の時間内である必要があります" }
  )
  .refine(
    (x) =>
      !x.slot_labels ||
      !x.slot_starts ||
      Object.keys(x.slot_labels).every((s) => x.slot_starts!.includes(s)),
    { message: "slot_labels の時刻は slot_starts に含まれる必要があります" }
  );

export type OpenSlotInviteBody = z.infer<typeof openSlotInviteBodySchema>;

export function normalizeMemberCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function normalizeMemberCodes(raw: string[] | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw ?? []) {
    const code = normalizeMemberCode(item);
    if (!code || seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  return out;
}

function slotStartToMinutes(start: string): number {
  const [h, m] = start.split(":").map(Number);
  return h * 60 + m;
}

/** 開始時刻リストを重複なし・昇順にそろえる */
export function normalizeSlotStarts(raw: string[] | undefined): string[] {
  return [...new Set(raw ?? [])].sort();
}

/** start〜end を30分刻みの開始時刻リストにする（end 自体は含まない） */
export function expandSlotStarts(start: string, end: string): string[] {
  const out: string[] = [];
  for (let m = slotStartToMinutes(start); m + 30 <= slotStartToMinutes(end); m += 30) {
    out.push(
      `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
    );
  }
  return out;
}

/** date が今日（JST）〜14日先の範囲か。today は YYYY-MM-DD */
export function validateInviteDate(
  date: string,
  today: string
): { ok: true } | { ok: false; error: string } {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) {
    return { ok: false, error: "date が実在する日付ではありません" };
  }
  if (date < today) return { ok: false, error: "過去の日付には案内できません" };
  const diffDays =
    (d.getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86400000;
  if (diffDays > 14) return { ok: false, error: "案内できるのは14日先までです" };
  return { ok: true };
}

export type LowBookingCandidate = {
  memberCode: string;
  name: string;
  count: number;
  hasLine: boolean;
};

export type SkippedRecipient = {
  member_code: string;
  name: string | null;
  count: number | null;
  reason: string;
};

const automaticExclusions = new Map([
  ["YUT001", "trainer_account"],
  ["EBI020", "test_account"],
]);

export function inviteExclusionReason(
  memberCode: string,
  excluded: ReadonlySet<string>,
  mode: "automatic" | "explicit"
): string | null {
  const code = normalizeMemberCode(memberCode);
  if (excluded.has(code)) return "excluded";
  return mode === "automatic" ? automaticExclusions.get(code) ?? null : null;
}

/**
 * 低来店リストから送信対象を選ぶ。candidates は count 昇順前提。
 * 自動除外するアカウントを除き、しきい値超えは skipped に入れず件数だけ返す（人数が多くなりすぎるため）。
 */
export function selectLowBookingRecipients(
  candidates: LowBookingCandidate[],
  opts: { lowBookingMax: number; excludeCodes: string[]; limit: number }
): {
  recipients: LowBookingCandidate[];
  skipped: SkippedRecipient[];
  overThresholdCount: number;
} {
  const excluded = new Set(opts.excludeCodes.map(normalizeMemberCode));
  const recipients: LowBookingCandidate[] = [];
  const skipped: SkippedRecipient[] = [];
  let overThresholdCount = 0;
  for (const c of candidates) {
    const reason = inviteExclusionReason(c.memberCode, excluded, "automatic");
    if (c.count > opts.lowBookingMax) {
      overThresholdCount += 1;
      if (!automaticExclusions.has(normalizeMemberCode(c.memberCode))) continue;
    }
    if (reason) {
      skipped.push({ member_code: c.memberCode, name: c.name, count: c.count, reason });
      continue;
    }
    if (!c.hasLine) {
      skipped.push({ member_code: c.memberCode, name: c.name, count: c.count, reason: "no_line" });
      continue;
    }
    if (recipients.length >= opts.limit) {
      skipped.push({ member_code: c.memberCode, name: c.name, count: c.count, reason: "over_limit" });
      continue;
    }
    recipients.push(c);
  }
  return { recipients, skipped, overThresholdCount };
}

export type IntroParams = {
  storeName: string;
  dateLabel: string;
  /** "14:30" 形式の開始時刻リスト */
  slotStarts: string[];
  isToday: boolean;
};

/** 既定の案内文（柔らかいトーン）。時刻は実際の空き枠から生成する。 */
export function defaultOpenSlotIntro(params: IntroParams): string {
  const times = params.slotStarts.join("と");
  const dayWord = params.isToday ? "本日" : params.dateLabel;
  return [
    "お世話になっております。",
    "Abodyです。",
    "",
    `${dayWord}（${params.dateLabel}）${params.storeName}店に空きがあります。`,
    `${times}です。`,
    params.slotStarts.length === 2 ? "どちらも30分です。" : "いずれも30分です。",
    "",
    "「空き時間に、少し体を動かしたい」という日に、使いやすいです。",
    "",
    "下のカードから予約してください。",
    "",
    "ほかの時間を希望の場合は、希望の時間も入れて返信ください。",
    "",
    "よろしくお願いいたします。",
  ].join("\n");
}

/**
 * カスタム intro のプレースホルダを置換する。
 * {store_name} {date_label} {slots}（"14:30 / 16:30"） {slot_count}
 */
export function renderOpenSlotIntro(
  template: string | undefined,
  params: IntroParams
): string {
  if (!template) return defaultOpenSlotIntro(params);
  return template
    .replaceAll("{store_name}", params.storeName)
    .replaceAll("{date_label}", params.dateLabel)
    .replaceAll("{slots}", params.slotStarts.join(" / "))
    .replaceAll("{slot_count}", String(params.slotStarts.length));
}
