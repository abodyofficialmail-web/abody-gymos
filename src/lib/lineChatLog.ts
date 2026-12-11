import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const LINE_CHAT_BUCKET = "line-chat-media";

type LineChatMessage = {
  id?: string;
  type?: string;
  text?: string;
  fileName?: string;
};

export type InboundLineEvent = {
  timestamp?: number;
  source?: { type?: string; userId?: string };
  message?: LineChatMessage;
};

type ChatRow = {
  channel_key: string;
  line_user_id: string;
  direction: "in" | "out";
  message_type: string;
  body: string | null;
  line_message_id: string | null;
  media_path: string | null;
  sent_at: string;
};

export function lineChatBody(message: LineChatMessage | undefined): string | null {
  const type = message?.type ?? "";
  if (type === "text") {
    const text = message?.text?.trim() ?? "";
    return text || null;
  }
  if (type === "file") {
    const name = message?.fileName?.trim() ?? "";
    return name || "[ファイル]";
  }
  if (type === "sticker") return "[スタンプ]";
  if (type === "video") return "[動画]";
  if (type === "audio") return "[音声]";
  if (type === "location") return "[位置情報]";
  return null;
}

function serviceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function sentAtIso(timestampMs: number | undefined): string {
  if (timestampMs && Number.isFinite(timestampMs)) return new Date(timestampMs).toISOString();
  return new Date().toISOString();
}

function chatObjectName(row: ChatRow): string {
  const stamp = row.sent_at.replace(/[:.]/g, "-");
  const id = (row.line_message_id || "out").replace(/[^\w.-]/g, "");
  return `${row.line_user_id}/${stamp}-${row.direction}-${id}.json`;
}

async function insertChatRow(supabase: SupabaseClient, row: ChatRow): Promise<void> {
  const client = supabase as SupabaseClient<any>;
  const { error } = await client.from("line_chat_messages").insert(row);
  if (error) {
    const code = (error as { code?: string }).code ?? "";
    if (code !== "23505") console.error("[lineChatLog] insert failed", error.message);
  }
  const uploaded = await client.storage.from(LINE_CHAT_BUCKET).upload(chatObjectName(row), JSON.stringify(row), {
    contentType: "application/json",
    upsert: true,
  });
  if (uploaded.error) console.error("[lineChatLog] json save failed", uploaded.error.message);
}

async function storeLineImage(params: {
  supabase: SupabaseClient;
  token: string;
  channelKey: string;
  lineUserId: string;
  messageId: string;
}): Promise<string | null> {
  const res = await fetch(`https://api-data.line.me/v2/bot/message/${params.messageId}/content`, {
    headers: { Authorization: `Bearer ${params.token}` },
  });
  if (!res.ok) {
    console.error("[lineChatLog] image fetch failed", res.status);
    return null;
  }
  const contentType = (res.headers.get("content-type") ?? "image/jpeg").split(";")[0].trim().toLowerCase();
  const ext =
    contentType === "image/png" ? "png" : contentType === "image/webp" ? "webp" : contentType === "image/gif" ? "gif" : "jpg";
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 10 * 1024 * 1024) return null;
  const path = `${params.channelKey}/${params.lineUserId}/${params.messageId}.${ext}`;
  const uploaded = await params.supabase.storage.from(LINE_CHAT_BUCKET).upload(path, bytes, {
    contentType,
    upsert: true,
  });
  if (uploaded.error) {
    console.error("[lineChatLog] image upload failed", uploaded.error.message);
    return null;
  }
  return path;
}

/** 会員・体験の1対1受信。失敗してもWebhookの応答は続けられる。 */
export async function saveInboundLineChat(params: {
  supabase?: SupabaseClient | null;
  token: string;
  channelKey: string;
  event: InboundLineEvent;
}): Promise<void> {
  const userId = params.event.source?.userId?.trim() ?? "";
  const message = params.event.message;
  if (!userId || !message?.type) return;
  if (params.event.source?.type === "group" || params.event.source?.type === "room") return;
  const supabase = params.supabase ?? serviceClient();
  if (!supabase) return;

  let mediaPath: string | null = null;
  const messageId = message.id?.trim() || null;
  if (message.type === "image" && messageId) {
    try {
      mediaPath = await storeLineImage({
        supabase,
        token: params.token,
        channelKey: params.channelKey,
        lineUserId: userId,
        messageId,
      });
    } catch (e) {
      console.error("[lineChatLog] image save error", e);
    }
  }

  await insertChatRow(supabase, {
    channel_key: params.channelKey,
    line_user_id: userId,
    direction: "in",
    message_type: message.type,
    body: lineChatBody(message),
    line_message_id: messageId,
    media_path: mediaPath,
    sent_at: sentAtIso(params.event.timestamp),
  });
}

/** こちらから送った本文。送信成否とは別に、失敗しても投げない。 */
export async function saveOutboundLineChat(params: {
  channelKey: string | null;
  lineUserId: string;
  text: string;
}): Promise<void> {
  const lineUserId = params.lineUserId.trim();
  const text = params.text.trim();
  if (!lineUserId || !text) return;
  const supabase = serviceClient();
  if (!supabase) return;
  await insertChatRow(supabase, {
    channel_key: params.channelKey ?? "",
    line_user_id: lineUserId,
    direction: "out",
    message_type: "text",
    body: text,
    line_message_id: null,
    media_path: null,
    sent_at: new Date().toISOString(),
  });
}
