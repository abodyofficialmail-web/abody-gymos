import crypto from "crypto";

export const SUPPORT_CATEGORIES = [
  "general",
  "reservation",
  "karte",
  "body",
  "meal",
  "payment",
  "other",
] as const;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];
export type SupportPriority = "normal" | "high";

export type SupportAiResult = {
  category: SupportCategory;
  priority: SupportPriority;
  summary: string;
  draft_reply: string;
  confidence: number;
  needs_human_reason: string | null;
};

export function parseSupportAiResult(value: unknown): SupportAiResult | null {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const row = parsed as Record<string, unknown>;
  const category = String(row.category ?? "");
  const priority = String(row.priority ?? "");
  const summary = String(row.summary ?? "").trim();
  const draft = String(row.draft_reply ?? "").trim();
  const confidence = Number(row.confidence);
  if (!(SUPPORT_CATEGORIES as readonly string[]).includes(category)) return null;
  if (priority !== "normal" && priority !== "high") return null;
  if (!summary || summary.length > 1000) return null;
  if (!draft || draft.length > 4000) return null;
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) return null;
  const reason = row.needs_human_reason == null ? null : String(row.needs_human_reason).trim().slice(0, 500) || null;
  return {
    category: category as SupportCategory,
    priority,
    summary,
    draft_reply: draft,
    confidence,
    needs_human_reason: reason,
  };
}

export function supportAiInputHash(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export async function generateSupportAiDraft(params: {
  messages: Array<{ sender_type: string; body: string }>;
  category: string;
  storeName: string | null;
  nextReservationAt: string | null;
  latestKarteSummary: string | null;
  planLabel: string | null;
}): Promise<{ result: SupportAiResult; model: string; inputHash: string } | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  const model =
    process.env.OPENAI_SUPPORT_MODEL?.trim() || process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini";

  const input = {
    category_hint: params.category,
    store_name: params.storeName,
    next_reservation_at: params.nextReservationAt,
    latest_karte_summary: params.latestKarteSummary?.slice(0, 500) ?? null,
    plan_label: params.planLabel,
    messages: params.messages.slice(-12).map((message) => ({
      sender_type: message.sender_type,
      body: message.body.slice(0, 2000),
    })),
  };
  const prompt = [
    "あなたはパーソナルジムのスタッフ支援AIです。会員へ直接送る回答ではなく、スタッフ確認用の分類・要約・返信案を作ってください。",
    "痛み、体調、医療判断、返金、契約トラブル、強い不満はpriorityをhighにし、断定せずスタッフ確認を前提にした慎重な返信案にしてください。",
    "入力にない事実を作らないでください。JSONのみ返してください。",
    `入力: ${JSON.stringify(input)}`,
    '出力形式: {"category":"general|reservation|karte|body|meal|payment|other","priority":"normal|high","summary":"...","draft_reply":"...","confidence":0.0,"needs_human_reason":null}',
  ].join("\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: "スタッフ確認用の下書きだけを作り、JSONのみ返してください。" },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json().catch(() => null)) as any;
    const text = String(json?.choices?.[0]?.message?.content ?? "");
    const result = parseSupportAiResult(text);
    if (!result) return null;
    return { result, model, inputHash: supportAiInputHash(prompt) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
