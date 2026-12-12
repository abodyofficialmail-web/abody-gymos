import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServiceClient } from "@/lib/supabase/admin";
import type { Database } from "@/types/database";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

const expenseTypeSchema = z.enum(["monthly", "daily"]);
const EXPENSE_SELECT = "id, trainer_id, title, amount, type, receipt_path";
const EXPENSE_SELECT_LEGACY = "id, trainer_id, title, amount, type";
const RECEIPT_BUCKET = "trainer-expense-receipts";

function decodeJpeg(dataBase64: string): Buffer | null {
  const cleaned = dataBase64.replace(/^data:image\/jpeg;base64,/i, "").replace(/\s/g, "");
  const buf = Buffer.from(cleaned, "base64");
  if (buf.length < 100 || buf.length > 1_500_000) return null;
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  return buf;
}

async function withReceiptUrls<T extends { receipt_path?: string | null }>(
  supabase: ReturnType<typeof createSupabaseServiceClient>,
  rows: T[]
) {
  return Promise.all(
    rows.map(async (row) => {
      const path = row.receipt_path?.trim();
      if (!path) return { ...row, receipt_url: null as string | null };
      const signed = await supabase.storage.from(RECEIPT_BUCKET).createSignedUrl(path, 60 * 60);
      return { ...row, receipt_url: signed.data?.signedUrl ?? null };
    })
  );
}

const postSchema = z.object({
  title: z.string().min(1),
  amount: z.number().int().min(0).optional().default(0),
  type: expenseTypeSchema,
  receipt_base64: z.string().min(100),
});

const patchSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).optional(),
  amount: z.number().int().min(0).optional(),
  type: expenseTypeSchema.optional(),
});

const deleteSchema = z.object({
  id: z.string().uuid(),
});

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const supabase = createSupabaseServiceClient();
    const first = await supabase
      .from("trainer_expenses")
      .select(EXPENSE_SELECT)
      .eq("trainer_id", params.id)
      .order("title", { ascending: true });
    if (!first.error) return json({ expenses: await withReceiptUrls(supabase, first.data ?? []) }, 200);
    if (!/receipt_path/i.test(first.error.message)) return json({ error: first.error.message }, 500);

    const fallback = await supabase
      .from("trainer_expenses")
      .select(EXPENSE_SELECT_LEGACY)
      .eq("trainer_id", params.id)
      .order("title", { ascending: true });
    if (fallback.error) return json({ error: fallback.error.message }, 500);
    return json({
      expenses: (fallback.data ?? []).map((row) => ({ ...row, receipt_path: null, receipt_url: null })),
    }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: message }, 500);
  }
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const raw = await req.json().catch(() => null);
    const parsed = postSchema.safeParse(raw);
    if (!parsed.success) return json({ error: "領収書の写真を付けてください" }, 400);

    const jpeg = decodeJpeg(parsed.data.receipt_base64);
    if (!jpeg) return json({ error: "領収書の写真を付けてください" }, 400);

    const id = crypto.randomUUID();
    const receiptPath = `${params.id}/${id}.jpg`;
    const supabase = createSupabaseServiceClient();
    const uploaded = await supabase.storage.from(RECEIPT_BUCKET).upload(receiptPath, jpeg, {
      contentType: "image/jpeg",
      upsert: false,
    });
    if (uploaded.error) {
      const missing = /bucket|not found|schema/i.test(uploaded.error.message);
      return json({ error: missing ? "領収書の保存先がまだありません" : "領収書の保存に失敗しました" }, 500);
    }

    const insert: Database["public"]["Tables"]["trainer_expenses"]["Insert"] = {
      id,
      trainer_id: params.id,
      title: parsed.data.title,
      amount: parsed.data.amount,
      type: parsed.data.type,
      receipt_path: receiptPath,
    };
    const { data, error } = await supabase
      .from("trainer_expenses")
      .insert(insert)
      .select(EXPENSE_SELECT)
      .single();
    if (error) {
      await supabase.storage.from(RECEIPT_BUCKET).remove([receiptPath]);
      return json({ error: /receipt_path/i.test(error.message) ? "領収書の保存先がまだありません" : error.message }, 500);
    }
    const [expense] = await withReceiptUrls(supabase, [data]);
    return json({ expense }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: message }, 500);
  }
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const raw = await req.json().catch(() => null);
    const parsed = patchSchema.safeParse(raw);
    if (!parsed.success) return json({ error: "invalid_body", detail: parsed.error.flatten() }, 400);
    const body = parsed.data;
    const update: Database["public"]["Tables"]["trainer_expenses"]["Update"] = {};
    if (body.title !== undefined) update.title = body.title;
    if (body.amount !== undefined) update.amount = body.amount;
    if (body.type !== undefined) update.type = body.type;
    if (Object.keys(update).length === 0) return json({ error: "no_fields" }, 400);

    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase
      .from("trainer_expenses")
      .update(update)
      .eq("id", body.id)
      .eq("trainer_id", params.id)
      .select(EXPENSE_SELECT)
      .single();
    if (error) return json({ error: error.message }, 500);
    const [expense] = await withReceiptUrls(supabase, [data]);
    return json({ expense }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: message }, 500);
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const raw = await req.json().catch(() => null);
    const parsed = deleteSchema.safeParse(raw);
    if (!parsed.success) return json({ error: "invalid_body", detail: parsed.error.flatten() }, 400);

    const supabase = createSupabaseServiceClient();
    const { error } = await supabase.from("trainer_expenses").delete().eq("id", parsed.data.id).eq("trainer_id", params.id);
    if (error) return json({ error: error.message }, 500);
    return json({ ok: true }, 200);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return json({ error: message }, 500);
  }
}
