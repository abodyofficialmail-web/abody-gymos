import { cookies } from "next/headers";
import type { SupabaseClient } from "@supabase/supabase-js";
import { issueTrainerGateToken, isProtectedTrainerName, readSignedTrainerId, trainerGateCookieName, verifyTrainerPassword } from "@/lib/trainerGate";

export const RESERVATION_OPS_COOKIE = "reservation_ops";

export type ReservationOperator = {
  trainerId: string;
};

export async function readReservationOperator(): Promise<ReservationOperator | null> {
  const store = await cookies();
  const ops = readSignedTrainerId(store.get(RESERVATION_OPS_COOKIE)?.value);
  if (ops) return { trainerId: ops };
  const gate = readSignedTrainerId(store.get(trainerGateCookieName())?.value);
  if (gate) return { trainerId: gate };
  return null;
}

export async function setReservationOperatorCookie(trainerId: string) {
  const store = await cookies();
  store.set(RESERVATION_OPS_COOKIE, issueTrainerGateToken(trainerId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function resolveReservationOperatorTrainer(
  supabase: SupabaseClient,
  input: { trainerId?: string | null; password?: string | null }
): Promise<
  | { ok: true; trainerId: string; displayName: string }
  | { ok: false; status: 400 | 401 | 404; error: string; code: string }
> {
  const trainerId = String(input.trainerId ?? "").trim();
  if (!trainerId) {
    return { ok: false, status: 400, error: "担当トレーナーを選択してください", code: "operator_required" };
  }
  const { data } = await supabase
    .from("trainers")
    .select("id, display_name, is_active")
    .eq("id", trainerId)
    .maybeSingle();
  if (!data || data.is_active === false) {
    return { ok: false, status: 404, error: "担当トレーナーが見つかりません", code: "operator_required" };
  }
  const name = String(data.display_name ?? "").trim();
  if (isProtectedTrainerName(name)) {
    const password = String(input.password ?? "");
    if (!password) return { ok: false, status: 401, error: "password_required", code: "password_required" };
    if (!verifyTrainerPassword(name, password)) {
      return { ok: false, status: 401, error: "パスワードが違います", code: "invalid_password" };
    }
  }
  await setReservationOperatorCookie(data.id);
  return { ok: true, trainerId: data.id, displayName: name || "トレーナー" };
}
