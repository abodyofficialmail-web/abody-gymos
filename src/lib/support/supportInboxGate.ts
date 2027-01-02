import crypto from "crypto";
import { cookies } from "next/headers";

export const SUPPORT_INBOX_COOKIE = "support_inbox_gate";
const SUBJECT = "support-inbox";
const TTL_MS = 12 * 60 * 60 * 1000;

function base64url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function signingSecret(): string | null {
  return process.env.SUPPORT_INBOX_SECRET?.trim() || process.env.TRAINER_GATE_SECRET?.trim() || null;
}

function sign(payload: string, secret: string): string {
  return base64url(crypto.createHmac("sha256", secret).update(payload).digest());
}

export function isSupportInboxGateConfigured(): boolean {
  return Boolean(process.env.SUPPORT_INBOX_PASSWORD?.trim() && signingSecret());
}

export function verifySupportInboxPassword(password: string): boolean {
  const expected = process.env.SUPPORT_INBOX_PASSWORD?.trim();
  if (!expected || !password) return false;
  const a = Buffer.from(password);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function issueSupportInboxToken(): string {
  const secret = signingSecret();
  if (!secret) throw new Error("support inbox signing secret is not configured");
  const payload = `${SUBJECT}.${Date.now() + TTL_MS}`;
  return `${base64url(payload)}.${sign(payload, secret)}`;
}

export async function setSupportInboxCookie(): Promise<void> {
  const store = await cookies();
  store.set(SUPPORT_INBOX_COOKIE, issueSupportInboxToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function hasSupportInboxAccess(): Promise<boolean> {
  if (!isSupportInboxGateConfigured()) return false;
  const secret = signingSecret();
  if (!secret) return false;
  const store = await cookies();
  const token = store.get(SUPPORT_INBOX_COOKIE)?.value;
  if (!token) return false;
  const [payloadB64, signature] = token.split(".");
  if (!payloadB64 || !signature) return false;
  let payload: string;
  try {
    payload = Buffer.from(payloadB64.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
  } catch {
    return false;
  }
  const [subject, expText] = payload.split(".");
  const exp = Number(expText);
  if (subject !== SUBJECT || !Number.isFinite(exp) || Date.now() > exp) return false;
  const expected = sign(payload, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
