import { createHmac, timingSafeEqual } from "crypto";
import { YEAR_REVIEW_KIND } from "@/lib/yearReview2027";

const DEFAULT_TTL_MS = 90 * 24 * 60 * 60 * 1000;

function signingSecret(): string | null {
  const s =
    process.env.GOAL_HEARING_SIGN_SECRET?.trim() ||
    process.env.PRE_SESSION_SURVEY_SIGN_SECRET?.trim() ||
    process.env.SESSION_SURVEY_SIGN_SECRET?.trim() ||
    process.env.TRAINER_GATE_SECRET?.trim() ||
    "";
  return s || null;
}

export type YearReviewSignedPayload = {
  kind: typeof YEAR_REVIEW_KIND;
  member_id: string;
  invite_id?: string | null;
  exp: number;
};

function canonical(p: YearReviewSignedPayload): string {
  return [YEAR_REVIEW_KIND, p.member_id, p.invite_id ?? "", String(p.exp)].join("|");
}

export function signYearReviewPayload(
  payload: Omit<YearReviewSignedPayload, "exp" | "kind"> & { exp?: number }
): { s: string; sig: string } | null {
  const secret = signingSecret();
  if (!secret) return null;
  const full: YearReviewSignedPayload = {
    kind: YEAR_REVIEW_KIND,
    member_id: payload.member_id,
    invite_id: payload.invite_id ?? null,
    exp: payload.exp ?? Date.now() + DEFAULT_TTL_MS,
  };
  const s = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = createHmac("sha256", secret).update(canonical(full)).digest("base64url");
  return { s, sig };
}

export function verifyYearReviewSigned(s: string, sig: string): YearReviewSignedPayload | null {
  const secret = signingSecret();
  if (!secret || !s || !sig) return null;
  try {
    const payload = JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as YearReviewSignedPayload;
    if (payload?.kind !== YEAR_REVIEW_KIND || !payload.member_id) return null;
    if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
    const expected = createHmac("sha256", secret).update(canonical(payload)).digest("base64url");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function yearReviewPageUrl(
  appUrl: string,
  params: Omit<YearReviewSignedPayload, "exp" | "kind">
): string {
  const signed = signYearReviewPayload(params);
  const base = appUrl.replace(/\/$/, "");
  if (!signed) return `${base}/year-review`;
  return `${base}/year-review?s=${encodeURIComponent(signed.s)}&sig=${encodeURIComponent(signed.sig)}`;
}
