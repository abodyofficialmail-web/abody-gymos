import { z } from "zod";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import { readReservationOperator, resolveReservationOperatorTrainer } from "@/lib/reservationOpsSession";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const postSchema = z.object({
  trainer_id: z.string().uuid(),
  password: z.string().optional(),
});

export async function GET() {
  try {
    const operator = await readReservationOperator();
    if (!operator) return json({ operator: null }, 200);
    const supabase = createSupabaseServiceClient();
    const { data } = await supabase
      .from("trainers")
      .select("id, display_name, is_active")
      .eq("id", operator.trainerId)
      .maybeSingle();
    if (!data || data.is_active === false) return json({ operator: null }, 200);
    return json({
      operator: { trainer_id: data.id, display_name: data.display_name ?? "" },
    });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
}

export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => null);
    const parsed = postSchema.safeParse(raw);
    if (!parsed.success) return json({ error: "リクエストが不正です" }, 400);

    const supabase = createSupabaseServiceClient();
    const resolved = await resolveReservationOperatorTrainer(supabase, {
      trainerId: parsed.data.trainer_id,
      password: parsed.data.password,
    });
    if (!resolved.ok) return json({ error: resolved.error, code: resolved.code }, resolved.status);
    return json({ ok: true, operator: { trainer_id: resolved.trainerId, display_name: resolved.displayName } }, 200);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
}
