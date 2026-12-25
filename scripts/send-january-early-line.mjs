/**
 * 2027年1月の先行予約対象（最終61名）へ、開放案内のLINEを送る。
 * 既定は dry-run。送信済みは再送しない。
 *
 *   node scripts/send-january-early-line.mjs
 *   node scripts/send-january-early-line.mjs --confirm
 */
import { pathToFileURL } from "node:url";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const REASON = "january_2027_early_access_line";
const NOTE = "2026-12-25";

export const JANUARY_EARLY_LINE_CODES = [
  "SAK067",
  "SHI003",
  "SHI020",
  "SHI023",
  "SHI032",
  "UEN054",
  "ZAI001",
  "UEN034",
  "UEN038",
  "SAK060",
  "SHI027",
  "UEN013",
  "UEN026",
  "SHI037",
  "UEN033",
  "UEN062",
  "UEN067",
  "SHI022",
  "SAK008",
  "UEN006",
  "UEN068",
  "SAK044",
  "SHI001",
  "SAK059",
  "UEN001",
  "SHI018",
  "UEN039",
  "SAK062",
  "SAK066",
  "SHI028",
  "SHI033",
  "EBI009",
  "EBI004",
  "ON001",
  "SAK057",
  "UEN058",
  "SAK065",
  "SHI030",
  "UEN040",
  "EBI005",
  "EBI010",
  "EBI025",
  "SAK017",
  "SAK064",
  "SHI036",
  "UEN051",
  "EBI006",
  "SAK070",
  "SHI024",
  "UEN002",
  "UEN049",
  "SHI005",
  "EBI008",
  "SAK018",
  "SAK063",
  "SHI034",
  "UEN012",
  "EBI012",
  "EBI029",
  "SAK027",
  "UEN066",
];

export const JANUARY_EARLY_LINE_MESSAGE = `こんにちは！
パーソナルジムAbodyです😊

今月なかなかご来店できなかった方へ、1月分のご予約を先行開放いたしました！
スケジュールをご確認のうえ、ぜひお早めにご予約ください🤝

また、誠に勝手ながら、1月1日〜1月3日の年始3日間は全店お休みをいただきます。

年末年始は、普段よりもトレーニングの間隔が空いてしまう方も多いかと思います‥
久しぶりのトレーニングでは、いつもと同じ重量や運動量でも身体への負担が大きくなることがあります💦

ですので、年明けのトレーニングは、無理をせず身体の状態を確認しながら、少しずつ感覚を取り戻していきましょう💪

2027年も皆様が理想の身体に近づけるよう、スタッフ一同全力でサポートさせていただきます！
来年もAbodyで一緒に頑張っていきましょう🔥`;

function isActive(member) {
  const status = String(member.membership_status ?? "").toLowerCase();
  if (status === "active") return true;
  if (status === "hiatus" || status === "withdrawn") return false;
  return member.is_active === true;
}

function channelKeyFor(member) {
  const explicit = String(member.line_channel_key ?? "");
  if (["default", "ueno", "sakuragicho", "shinjuku", "fukuoka"].includes(explicit)) return explicit;
  const code = String(member.member_code ?? "").trim().toUpperCase();
  if (code.startsWith("SAK")) return "sakuragicho";
  if (code.startsWith("UEN")) return "ueno";
  if (code.startsWith("SHI") || code.startsWith("SHJ")) return "shinjuku";
  if (code.startsWith("FUK")) return "fukuoka";
  if (code.startsWith("EBI") || code.startsWith("ON") || code.startsWith("ZAI")) return "default";
  return null;
}

function tokenFor(key) {
  const env = {
    default: process.env.LINE_CHANNEL_ACCESS_TOKEN,
    ueno: process.env.LINE_CHANNEL_ACCESS_TOKEN_UENO,
    sakuragicho: process.env.LINE_CHANNEL_ACCESS_TOKEN_SAKURAGICHO,
    shinjuku: process.env.LINE_CHANNEL_ACCESS_TOKEN_SHINJUKU,
    fukuoka: process.env.LINE_CHANNEL_ACCESS_TOKEN_FUKUOKA,
  };
  const token = String(env[key] ?? "").trim();
  return token || null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pushText(token, to, text) {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, messages: [{ type: "text", text }] }),
  });
  const body = await res.text().catch(() => "");
  return { ok: res.ok, status: res.status, body: body.slice(0, 300) };
}

export async function sendJanuaryEarlyLine(supabase, { dryRun }) {
  if (JANUARY_EARLY_LINE_CODES.length !== 61 || new Set(JANUARY_EARLY_LINE_CODES).size !== 61) {
    throw new Error("final list must be 61 unique codes");
  }

  const { data: members, error } = await supabase
    .from("members")
    .select("id, member_code, name, display_name, membership_status, is_active, line_user_id, line_channel_key")
    .in("member_code", JANUARY_EARLY_LINE_CODES);
  if (error) throw error;

  const byCode = new Map();
  for (const member of members ?? []) {
    const code = String(member.member_code ?? "").trim().toUpperCase();
    if (code) byCode.set(code, member);
  }

  const ids = [...byCode.values()].map((m) => m.id).filter(Boolean);
  const sentIds = new Set();
  if (ids.length) {
    const prior = await supabase.from("member_ticket_ledger").select("member_id").eq("reason", REASON).in("member_id", ids);
    if (prior.error) throw prior.error;
    for (const row of prior.data ?? []) if (row.member_id) sentIds.add(String(row.member_id));
  }

  const rows = [];
  for (const code of JANUARY_EARLY_LINE_CODES) {
    const member = byCode.get(code);
    if (!member) {
      rows.push({ memberCode: code, status: "not_found" });
      continue;
    }
    const name = String(member.display_name || member.name || "");
    if (!isActive(member)) {
      rows.push({ memberCode: code, name, status: String(member.membership_status || "inactive") });
      continue;
    }
    if (sentIds.has(String(member.id))) {
      rows.push({ memberCode: code, name, status: "already_sent" });
      continue;
    }
    if (!member.line_user_id) {
      rows.push({ memberCode: code, name, status: "no_line" });
      continue;
    }
    const key = channelKeyFor(member);
    const token = key ? tokenFor(key) : null;
    if (!dryRun && !token) {
      rows.push({ memberCode: code, name, status: "no_token", channel: key });
      continue;
    }
    rows.push({
      memberCode: code,
      name,
      status: dryRun ? "ready" : "pending",
      channel: key,
      memberId: member.id,
      lineUserId: member.line_user_id,
      token,
    });
  }

  const summary = {
    ok: true,
    dryRun,
    targets: JANUARY_EARLY_LINE_CODES.length,
    ready: rows.filter((r) => r.status === "ready" || r.status === "pending").length,
    sent: 0,
    alreadySent: rows.filter((r) => r.status === "already_sent").length,
    skipped: rows.filter((r) => !["ready", "pending", "sent"].includes(r.status)).map((r) => ({
      memberCode: r.memberCode,
      name: r.name ?? null,
      status: r.status,
    })),
    recipients: rows
      .filter((r) => r.status === "ready" || r.status === "pending" || r.status === "sent")
      .map((r) => ({ memberCode: r.memberCode, name: r.name, channel: r.channel })),
    failed: [],
  };

  if (dryRun) return summary;

  for (const row of rows) {
    if (row.status !== "pending") continue;
    const fresh = await supabase
      .from("member_ticket_ledger")
      .select("id")
      .eq("member_id", row.memberId)
      .eq("reason", REASON)
      .limit(1);
    if (fresh.error) {
      summary.failed.push({ memberCode: row.memberCode, error: "ledger_read_failed" });
      continue;
    }
    if ((fresh.data ?? []).length > 0) continue;
    const pushed = await pushText(row.token, row.lineUserId, JANUARY_EARLY_LINE_MESSAGE);
    if (!pushed.ok) {
      summary.failed.push({ memberCode: row.memberCode, error: `line_${pushed.status}` });
      continue;
    }
    const ledger = await supabase.from("member_ticket_ledger").insert({
      member_id: row.memberId,
      delta: 0,
      reason: REASON,
      note: NOTE,
    });
    if (ledger.error) {
      summary.failed.push({ memberCode: row.memberCode, error: "sent_but_log_failed" });
      continue;
    }
    summary.sent += 1;
    await sleep(120);
  }
  summary.ok = summary.failed.length === 0;
  summary.ready = summary.recipients.length;
  return summary;
}

async function main() {
  const dryRun = !process.argv.includes("--confirm");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY が未設定です。");
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const result = await sendJanuaryEarlyLine(supabase, { dryRun });
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exitCode = 1;
}

const invokedDirectly = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
