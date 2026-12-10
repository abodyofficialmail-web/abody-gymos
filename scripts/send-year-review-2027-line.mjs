/**
 * 在籍・休会の会員へ、2027年の目標アンケートをLINEで送る。
 * 退会・テスト・食事アカウント・LINE未連携は送らない。送信済みは再送しない。
 *
 *   node scripts/send-year-review-2027-line.mjs
 *   node scripts/send-year-review-2027-line.mjs --member=EBI020
 *   node scripts/send-year-review-2027-line.mjs --confirm
 */
import { createHmac } from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";
import { createClient } from "@supabase/supabase-js";

const KIND = "year_review_2027";
const LEDGER_REASON = "year_review_2027_line";
const TTL_MS = 90 * 24 * 60 * 60 * 1000;
const DEFAULT_APP_URL = "https://abody-gymos.vercel.app";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

const INTRO = `Abody会員さまアンケート｜2027年の目標と、これからのAbody

こんにちは！Abodyのトレーナー、ともきです😊
いつもAbodyに通っていただき、ありがとうございます！

今年のトレーニングを振り返って、通い始めてから感じた変化や、来年「こうなりたい！」と思っていることをぜひ教えてください。

あわせて、Abodyの「ここが好き」「こうなるともっと通いやすい」という声も聞かせていただけると嬉しいです。来年のトレーニングや店舗づくりに活かしていきます💪

目標がまだ決まっていなくても大丈夫です。気軽にお答えください！`;

function loadEnv() {
  const keys = [
    "LINE_CHANNEL_ACCESS_TOKEN",
    "LINE_CHANNEL_ACCESS_TOKEN_UENO",
    "LINE_CHANNEL_ACCESS_TOKEN_SAKURAGICHO",
    "LINE_CHANNEL_ACCESS_TOKEN_SHINJUKU",
    "LINE_CHANNEL_ACCESS_TOKEN_FUKUOKA",
    "SUPABASE_SERVICE_ROLE_KEY",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_APP_URL",
    "TRAINER_GATE_SECRET",
    "SESSION_SURVEY_SIGN_SECRET",
    "PRE_SESSION_SURVEY_SIGN_SECRET",
    "GOAL_HEARING_SIGN_SECRET",
  ];
  for (const name of [
    ".env.local.bak-before-vercel-run",
    ".env.local.tmp-off",
    ".env.local",
    ".env.production.local",
    ".env.vercel.production",
    ".env.prod.query",
  ]) {
    const p = path.join(root, name);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i < 1) continue;
      const k = t.slice(0, i).trim();
      if (!keys.includes(k)) continue;
      if (process.env[k] && String(process.env[k]).trim()) continue;
      let v = t.slice(i + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (v) process.env[k] = v;
    }
  }
}

function signingSecret() {
  return (
    process.env.GOAL_HEARING_SIGN_SECRET?.trim() ||
    process.env.PRE_SESSION_SURVEY_SIGN_SECRET?.trim() ||
    process.env.SESSION_SURVEY_SIGN_SECRET?.trim() ||
    process.env.TRAINER_GATE_SECRET?.trim() ||
    ""
  );
}

function signPayload({ member_id, invite_id }) {
  const full = { kind: KIND, member_id, invite_id: invite_id ?? null, exp: Date.now() + TTL_MS };
  const canonical = [KIND, full.member_id, full.invite_id ?? "", String(full.exp)].join("|");
  const s = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = createHmac("sha256", signingSecret()).update(canonical).digest("base64url");
  return { s, sig };
}

function surveyUrl(memberId, inviteId) {
  const app = (process.env.NEXT_PUBLIC_APP_URL?.trim() || DEFAULT_APP_URL).replace(/\/$/, "");
  const { s, sig } = signPayload({ member_id: memberId, invite_id: inviteId });
  return `${app}/year-review?s=${encodeURIComponent(s)}&sig=${encodeURIComponent(sig)}`;
}

function messagesFor(url) {
  return [
    { type: "text", text: `${INTRO}\n\n▼アンケートはこちら\n${url}` },
    {
      type: "flex",
      altText: "【2027年の目標アンケート】ご回答をお願いします",
      contents: {
        type: "bubble",
        size: "mega",
        body: {
          type: "box",
          layout: "vertical",
          spacing: "md",
          contents: [
            {
              type: "text",
              text: "2027年の目標と、これからのAbody",
              weight: "bold",
              size: "lg",
              color: "#1e293b",
              wrap: true,
            },
            {
              type: "text",
              text: "今年の変化と、来年こうなりたいことを教えてください。必須は2問です。",
              wrap: true,
              size: "sm",
              color: "#334155",
            },
          ],
        },
        footer: {
          type: "box",
          layout: "vertical",
          contents: [
            {
              type: "button",
              style: "primary",
              color: "#0f766e",
              height: "sm",
              action: { type: "uri", label: "アンケートに答える", uri: url },
            },
          ],
        },
      },
    },
  ];
}

function isRecipient(member) {
  const status = String(member.membership_status ?? "").toLowerCase();
  if (status === "withdrawn") return false;
  if (status === "active" || status === "hiatus") return true;
  return member.is_active === true;
}

function isTestName(name) {
  return /テスト/.test(String(name ?? "").replace(/\s/g, ""));
}

function isMealAccount(memberCode) {
  const code = String(memberCode ?? "")
    .trim()
    .toUpperCase()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
  return /^MPS\d{3}$/.test(code);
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

function parseArgs(argv) {
  const confirm = argv.includes("--confirm");
  const memberArg = argv.find((a) => a.startsWith("--member="));
  const memberCode = memberArg ? memberArg.slice("--member=".length).trim().toUpperCase() : "";
  return { confirm, memberCode };
}

async function pushMessages(token, to, messages) {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ to, messages }),
  });
  const body = await res.text().catch(() => "");
  return { ok: res.ok, status: res.status, body: body.slice(0, 300) };
}

async function main() {
  loadEnv();
  if (!signingSecret()) throw new Error("署名用の秘密鍵が未設定です");
  const { confirm, memberCode } = parseArgs(process.argv.slice(2));
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new Error("Supabase env が不足しています");
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { fetchAllChecked } = await import("./lib/supabaseFetchAll.mjs");

  const members = await fetchAllChecked(
    supabase,
    "members",
    "id, member_code, name, display_name, membership_status, is_active, line_user_id, line_channel_key, store_id",
    memberCode ? (q) => q.eq("member_code", memberCode) : undefined,
    "members.year-review-2027"
  );
  const prior = await fetchAllChecked(
    supabase,
    "member_ticket_ledger",
    "member_id",
    (q) => q.eq("reason", LEDGER_REASON),
    "ledger.year-review-2027"
  );
  const sentIds = new Set(prior.rows.map((row) => String(row.member_id ?? "")));

  const summary = {
    ok: true,
    dryRun: !confirm,
    memberCode: memberCode || null,
    recipients: 0,
    alreadySent: 0,
    skipped: 0,
    sent: 0,
    failed: [],
  };

  const targets = [];
  for (const member of members.rows) {
    if (!member?.id) continue;
    if (!isRecipient(member) || isTestName(member.name) || isTestName(member.display_name) || isMealAccount(member.member_code)) {
      summary.skipped += 1;
      continue;
    }
    if (!member.line_user_id) {
      summary.skipped += 1;
      continue;
    }
    if (sentIds.has(String(member.id))) {
      summary.alreadySent += 1;
      continue;
    }
    targets.push(member);
  }
  summary.recipients = targets.length;
  if (!confirm) {
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  for (const member of targets) {
    const memberCodeNow = String(member.member_code ?? "").trim().toUpperCase();
    const channelKey = channelKeyFor(member);
    const token = channelKey ? tokenFor(channelKey) : null;
    if (!token) {
      summary.failed.push({ memberCode: memberCodeNow, error: "no_token" });
      continue;
    }
    const urlForMember = surveyUrl(member.id, null);
    const pushed = await pushMessages(token, member.line_user_id, messagesFor(urlForMember));
    if (!pushed.ok) {
      summary.failed.push({ memberCode: memberCodeNow, error: `line_${pushed.status}` });
      continue;
    }
    const ledger = await supabase.from("member_ticket_ledger").insert({
      member_id: member.id,
      delta: 0,
      reason: LEDGER_REASON,
      note: "2026-12-09",
    });
    if (ledger.error) {
      summary.failed.push({ memberCode: memberCodeNow, error: "sent_but_log_failed" });
      continue;
    }
    summary.sent += 1;
    await sleep(120);
  }
  summary.ok = summary.failed.length === 0;
  console.log(JSON.stringify(summary, null, 2));
  if (!summary.ok) process.exitCode = 1;
}

const invokedDirectly = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
