/**
 * 2026-12-03 恵比寿の直前空き案内を、指定した10名だけに送る。
 *
 *   node scripts/send-ebisu-dec3-open-slot-line.mjs
 *   node scripts/send-ebisu-dec3-open-slot-line.mjs --confirm
 *
 * --confirm がないときは送らない。送信済み（ledger reason）は再送しない。
 * 会員番号の氏名が想定と違うときは、その人には送らず失敗にする。
 */
import { createClient } from "@supabase/supabase-js";

const LEDGER_REASON = "ebisu_2026_12_03_same_day_open_line";
const LEDGER_NOTE = "2026-12-03 恵比寿 17:30-20:30 空き案内";

const TARGETS = [
  { code: "EBI027", name: "佐藤光司" },
  { code: "EBI031", name: "鈴木大輝" },
  { code: "EBI034", name: "新井大基" },
  { code: "EBI026", name: "平林沙希子" },
  { code: "EBI012", name: "頓田良平" },
  { code: "EBI005", name: "高田千尋" },
  { code: "EBI008", name: "中村誠" },
  { code: "EBI010", name: "宗本龍享" },
  { code: "EBI025", name: "石橋憲武" },
  { code: "EBI029", name: "大塚理世" },
];

const MESSAGE = `こんにちは！
Abody恵比寿店です😊

【本日の空き状況のお知らせ】

本日17:30〜20:30の間に空きがございますので、直前のご予約が可能です！

トレーニングはもちろん、お仕事終わりでお疲れの方はストレッチのみでのご利用も大歓迎です🙌
一緒に身体を動かしたり、ストレッチで疲れをリフレッシュしたりしませんか？

ご予約をご希望の方は、お気軽にご希望のお時間をご連絡くださいませ${String.fromCodePoint(0x1faf1, 0x1f3fb, 0x200d, 0x1faf2, 0x1f3fc)}`;

function tokenForChannelKey(key) {
  if (key === "ueno") return process.env.LINE_CHANNEL_ACCESS_TOKEN_UENO ?? null;
  if (key === "sakuragicho") return process.env.LINE_CHANNEL_ACCESS_TOKEN_SAKURAGICHO ?? null;
  if (key === "shinjuku") return process.env.LINE_CHANNEL_ACCESS_TOKEN_SHINJUKU ?? null;
  if (key === "fukuoka") return process.env.LINE_CHANNEL_ACCESS_TOKEN_FUKUOKA ?? null;
  if (key === "default") return process.env.LINE_CHANNEL_ACCESS_TOKEN ?? null;
  return null;
}

function inferChannelKey(memberCode) {
  const code = String(memberCode ?? "").trim().toUpperCase();
  if (code.startsWith("SAK")) return "sakuragicho";
  if (code.startsWith("UEN")) return "ueno";
  if (code.startsWith("SHI") || code.startsWith("SHJ")) return "shinjuku";
  if (code.startsWith("FUK")) return "fukuoka";
  if (code.startsWith("EBI") || code.startsWith("ON") || code.startsWith("ZAI")) return "default";
  return null;
}

function resolveToken(member) {
  const explicit = String(member.line_channel_key ?? "");
  if (["default", "ueno", "sakuragicho", "shinjuku", "fukuoka"].includes(explicit)) {
    return { channelKey: explicit, token: tokenForChannelKey(explicit) };
  }
  const inferred = inferChannelKey(member.member_code);
  if (inferred) return { channelKey: inferred, token: tokenForChannelKey(inferred) };
  return { channelKey: null, token: null };
}

function normalizeName(value) {
  return String(value ?? "").replace(/\s/g, "");
}

function nameMatches(member, expected) {
  const want = normalizeName(expected);
  return normalizeName(member.display_name) === want || normalizeName(member.name) === want;
}

async function pushLine({ to, text, token }) {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ to, messages: [{ type: "text", text }] }),
  });
  const body = await res.text();
  return { ok: res.ok, status: res.status, body };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function alreadySent(supabase, memberId) {
  const { data, error } = await supabase
    .from("member_ticket_ledger")
    .select("id")
    .eq("member_id", memberId)
    .eq("reason", LEDGER_REASON)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

async function main() {
  const confirm = process.argv.includes("--confirm");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase env missing");

  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const codes = TARGETS.map((target) => target.code);
  const { data: members, error } = await supabase
    .from("members")
    .select("id, member_code, name, display_name, line_user_id, line_channel_key")
    .in("member_code", codes);
  if (error) throw error;

  const byCode = new Map((members ?? []).map((member) => [String(member.member_code).toUpperCase(), member]));
  console.log(JSON.stringify({ mode: confirm ? "SEND" : "DRY-RUN", targets: TARGETS.length, messageChars: MESSAGE.length }));

  let ready = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const target of TARGETS) {
    const member = byCode.get(target.code);
    if (!member) {
      console.log(`FAIL ${target.code}: 会員なし`);
      failed += 1;
      continue;
    }
    const shown = String(member.display_name || member.name || "").trim();
    if (!nameMatches(member, target.name)) {
      console.log(`FAIL ${target.code}: 氏名が想定と違います (${shown})`);
      failed += 1;
      continue;
    }
    if (!member.line_user_id) {
      console.log(`SKIP ${target.code} ${target.name}: LINE未連携`);
      skipped += 1;
      continue;
    }
    const { channelKey, token } = resolveToken(member);
    if (!token) {
      console.log(`SKIP ${target.code} ${target.name}: LINEトークンなし channel=${channelKey ?? "?"}`);
      skipped += 1;
      continue;
    }
    if (await alreadySent(supabase, member.id)) {
      console.log(`SKIP ${target.code} ${target.name}: 送信済み`);
      skipped += 1;
      continue;
    }
    if (!confirm) {
      console.log(`READY ${target.code} ${target.name} channel=${channelKey}`);
      ready += 1;
      continue;
    }
    const result = await pushLine({ to: member.line_user_id, text: MESSAGE, token });
    if (!result.ok) {
      console.log(`FAIL ${target.code} ${target.name} status=${result.status} ${result.body}`);
      failed += 1;
      continue;
    }
    const ledger = await supabase.from("member_ticket_ledger").insert({
      member_id: member.id,
      delta: 0,
      reason: LEDGER_REASON,
      note: LEDGER_NOTE,
    });
    if (ledger.error) {
      console.log(`SENT_LOG_FAILED ${target.code} ${target.name}: ${ledger.error.message}`);
      failed += 1;
      continue;
    }
    console.log(`SENT ${target.code} ${target.name} channel=${channelKey}`);
    sent += 1;
    await sleep(300);
  }

  console.log(JSON.stringify({ mode: confirm ? "SEND" : "DRY-RUN", ready, sent, skipped, failed }));
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
