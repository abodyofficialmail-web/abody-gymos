import { createClient } from "@supabase/supabase-js";
import { getAppUrl } from "@/lib/constants";
import { trialLineChannelByKey } from "@/lib/lineTrialChannel";
import {
  applyMultiSubmit,
  decodeSurveyState,
  encodeSurveyState,
  verifySurveyLink,
  type LineOutbound,
} from "@/lib/trialLineSurvey";
import type { Database } from "@/types/database";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    u?: string;
    s?: string;
    sig?: string;
    ch?: string;
    values?: string[];
    otherText?: string;
  } | null;
  const userId = String(body?.u ?? "");
  const encoded = String(body?.s ?? "");
  const sig = String(body?.sig ?? "");
  const channel = trialLineChannelByKey(body?.ch);
  const secret = channel?.secret ?? "";
  if (!channel || !verifySurveyLink(userId, encoded, sig, secret)) {
    return Response.json({ error: "無効なリンクです。" }, { status: 400 });
  }
  const state = decodeSurveyState(encoded);
  if (!state) return Response.json({ error: "回答を読み取れませんでした。" }, { status: 400 });
  const result = applyMultiSubmit(state, Array.isArray(body?.values) ? body.values : [], body?.otherText, {
    userId,
    origin: getAppUrl(),
    secret,
    storeName: channel.storeName,
    channelKey: channel.key,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: 400 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    const supabase = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await supabase.from("line_sessions").upsert(
      {
        user_id: userId,
        status: "idle",
        temp_member_id: null,
        temp_member_code: `TRIAL:${encodeSurveyState(result.state)}`,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    );
    if (error) console.error("trial survey save failed", error.message);
  }

  if (!channel.token) return Response.json({ error: "送信の準備ができていません。" }, { status: 500 });
  const pushed = await pushMessages(channel.token, userId, result.messages);
  if (!pushed.ok) return Response.json({ error: "LINEへの送信に失敗しました。" }, { status: 502 });
  return Response.json({ ok: true });
}

async function pushMessages(token: string, to: string, messages: LineOutbound[]) {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, messages }),
  });
  return { ok: res.ok };
}
