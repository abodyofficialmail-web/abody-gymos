/**
 * Muse 専用 API（/api/muse/*）の API キー認証。
 *
 * - 読み取り: MUSE_API_KEY_READ または MUSE_API_KEY_WRITE
 * - LINE 送信: MUSE_API_KEY_WRITE のみ。加えて MUSE_LINE_SEND_ENABLED=true が必須
 * - 環境変数が未設定の場合は fail closed（許可しない）
 *
 * キーは Vercel の環境変数と Muse 側の安全な保管庫にだけ置く。
 * リポジトリやチャットに書かないこと。
 */
import { createHash, timingSafeEqual } from "node:crypto";

export type MuseAuthScope = "read" | "write";

type EnvLike = Record<string, string | undefined>;

function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** 長さの違いで早期リターンしない定数時間比較 */
export function timingSafeEqualString(a: string, b: string): boolean {
  if (!a || !b) return false;
  return timingSafeEqual(sha256(a), sha256(b));
}

export function getBearerToken(req: Request): string {
  const auth = req.headers.get("authorization") ?? "";
  return auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
}

function readKey(env: EnvLike): string {
  return env.MUSE_API_KEY_READ?.trim() ?? "";
}

function writeKey(env: EnvLike): string {
  return env.MUSE_API_KEY_WRITE?.trim() ?? "";
}

export function isMuseLineSendEnabled(env: EnvLike = process.env): boolean {
  return (env.MUSE_LINE_SEND_ENABLED?.trim().toLowerCase() ?? "") === "true";
}

export function museCapabilities(env: EnvLike = process.env): {
  read_configured: boolean;
  write_configured: boolean;
  line_send_enabled: boolean;
} {
  return {
    read_configured: Boolean(readKey(env) || writeKey(env)),
    write_configured: Boolean(writeKey(env)),
    line_send_enabled: isMuseLineSendEnabled(env),
  };
}

/** リクエストのキーが持つ権限。無効・未設定なら null */
export function museAuthScope(req: Request, env: EnvLike = process.env): MuseAuthScope | null {
  const token = getBearerToken(req);
  if (!token) return null;
  const wk = writeKey(env);
  if (wk && timingSafeEqualString(token, wk)) return "write";
  const rk = readKey(env);
  if (rk && timingSafeEqualString(token, rk)) return "read";
  return null;
}

export type MuseAuthResult =
  | { ok: true; scope: MuseAuthScope }
  | { ok: false; status: 401 | 403 | 503; error: string };

export function requireMuseAuth(
  req: Request,
  required: MuseAuthScope,
  env: EnvLike = process.env
): MuseAuthResult {
  const caps = museCapabilities(env);
  if (required === "write" && !caps.write_configured) {
    return { ok: false, status: 503, error: "muse_write_key_not_configured" };
  }
  if (required === "read" && !caps.read_configured) {
    return { ok: false, status: 503, error: "muse_api_not_configured" };
  }
  const scope = museAuthScope(req, env);
  if (!scope) return { ok: false, status: 401, error: "unauthorized" };
  if (required === "write" && scope !== "write") {
    return { ok: false, status: 403, error: "write_key_required" };
  }
  return { ok: true, scope };
}
