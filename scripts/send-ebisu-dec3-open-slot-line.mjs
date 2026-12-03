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

const PRODUCTION_API = "https://abody-gymos.vercel.app";

function normalizeName(value) {
  return String(value ?? "").replace(/\s/g, "");
}

function nameMatches(member, expected) {
  const want = normalizeName(expected);
  return normalizeName(member.display_name) === want || normalizeName(member.name) === want;
}

async function callSendApi({ serviceKey, dryRun, codes }) {
  const res = await fetch(`${PRODUCTION_API}/api/admin/send-typhoon-sep21-notice-line`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-service-role-key": serviceKey,
    },
    body: JSON.stringify({
      member_codes: codes,
      text: MESSAGE,
      dry_run: dryRun,
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`API HTTP ${res.status} ${JSON.stringify(json).slice(0, 300)}`);
  }
  return json;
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
  console.log(JSON.stringify({ mode: confirm ? "SEND" : "DRY-RUN", targets: TARGETS.length, messageChars: [...MESSAGE].length }));

  let ready = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const pending = [];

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
    if (await alreadySent(supabase, member.id)) {
      console.log(`SKIP ${target.code} ${target.name}: 送信済み`);
      skipped += 1;
      continue;
    }
    pending.push(target);
  }

  if (failed > 0 || pending.length === 0) {
    console.log(JSON.stringify({ mode: confirm ? "SEND" : "DRY-RUN", ready, sent, skipped, failed, pending: pending.length }));
    if (failed > 0) process.exitCode = 1;
    return;
  }

  const pendingCodes = pending.map((target) => target.code);
  const preview = await callSendApi({ serviceKey: key, dryRun: true, codes: pendingCodes });
  const previewByCode = new Map((preview.results ?? []).map((row) => [String(row.member_code ?? "").toUpperCase(), row]));
  for (const target of pending) {
    const row = previewByCode.get(target.code);
    if (!row?.ok) {
      console.log(`FAIL ${target.code} ${target.name}: ${row?.error ?? "preview_missing"}`);
      failed += 1;
      continue;
    }
    if (normalizeName(row.name) !== normalizeName(target.name)) {
      console.log(`FAIL ${target.code}: APIの氏名が想定と違います (${row.name ?? ""})`);
      failed += 1;
      continue;
    }
    console.log(`READY ${target.code} ${target.name} channel=${row.channel ?? "?"}`);
    ready += 1;
  }

  if (!confirm || failed > 0 || ready !== pending.length) {
    console.log(JSON.stringify({ mode: "DRY-RUN", ready, sent, skipped, failed }));
    if (failed > 0) process.exitCode = 1;
    return;
  }

  const sentResult = await callSendApi({ serviceKey: key, dryRun: false, codes: pendingCodes });
  const sentByCode = new Map((sentResult.results ?? []).map((row) => [String(row.member_code ?? "").toUpperCase(), row]));
  for (const target of pending) {
    const row = sentByCode.get(target.code);
    const member = byCode.get(target.code);
    if (!row?.ok) {
      console.log(`FAIL ${target.code} ${target.name}: ${row?.error ?? "send_missing"}`);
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
    console.log(`SENT ${target.code} ${target.name} channel=${row.channel ?? "?"}`);
    sent += 1;
  }

  console.log(JSON.stringify({ mode: "SEND", ready, sent, skipped, failed }));
  if (failed > 0 || sent !== pending.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
