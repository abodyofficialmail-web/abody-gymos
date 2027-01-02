import { NextResponse } from "next/server";
import { z } from "zod";
import {
  isSupportInboxGateConfigured,
  setSupportInboxCookie,
  verifySupportInboxPassword,
} from "@/lib/support/supportInboxGate";

const schema = z.object({ password: z.string().min(1).max(200) });

export async function POST(req: Request) {
  if (!isSupportInboxGateConfigured()) {
    return NextResponse.json({ error: "support_inbox_gate_not_configured" }, { status: 503 });
  }
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  if (!verifySupportInboxPassword(parsed.data.password)) {
    return NextResponse.json({ error: "invalid_password" }, { status: 401 });
  }
  await setSupportInboxCookie();
  return NextResponse.json({ ok: true });
}
