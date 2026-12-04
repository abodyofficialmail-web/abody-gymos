import { createSupabaseServiceClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

function brief(error: { code?: string; message?: string } | null, count: number) {
  if (!error) return { ok: true, count };
  return { ok: false, code: error.code ?? "", message: (error.message ?? "").slice(0, 240) };
}

export async function GET() {
  const supabase = createSupabaseServiceClient();
  const userId = "U12859552a2a05a6b92990ebd24dd21d9";
  const plain = await supabase.from("reservations").select("id").limit(1);
  const prior = await supabase.from("reservations").select("id").ilike("notes", `%line=${userId}%`).eq("status", "requested");
  const probe = await supabase.from("reservations").select("id").eq("status", "requested").limit(1);
  const star = await supabase.from("reservations").select("id").ilike("notes", `*line=${userId}*`).limit(1);
  return Response.json({
    plain: brief(plain.error, plain.data?.length ?? 0),
    prior: brief(prior.error, prior.data?.length ?? 0),
    probe: brief(probe.error, probe.data?.length ?? 0),
    star: brief(star.error, star.data?.length ?? 0),
  });
}
