import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import { isTrainingVisitNote } from "@/lib/attendedVisit";

const TZ = "Asia/Tokyo";

export const TRAINING_VISIT_CANCEL_BLOCKED = "来店の記録がある予約はキャンセルできません";

/** その日のトレーニングカルテがある予約は、来店回数から消えないようキャンセルしない。 */
export async function trainingVisitCancelBlock(
  supabase: SupabaseClient,
  memberId: string | null | undefined,
  startAtIso: string
): Promise<string | null> {
  const id = String(memberId ?? "").trim();
  if (!id) return null;
  const ymd = DateTime.fromISO(startAtIso).setZone(TZ).toISODate();
  if (!ymd) return null;
  const first = await supabase.from("client_notes").select("content, note_kind").eq("member_id", id).eq("date", ymd);
  const second =
    first.error && /note_kind|column|schema cache/i.test(String(first.error.message ?? ""))
      ? await supabase.from("client_notes").select("content").eq("member_id", id).eq("date", ymd)
      : first;
  if (second.error) throw new Error(second.error.message);
  const hit = (second.data ?? []).some((note) =>
    isTrainingVisitNote(note as { content?: string | null; note_kind?: string | null })
  );
  return hit ? TRAINING_VISIT_CANCEL_BLOCKED : null;
}
