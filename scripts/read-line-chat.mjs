/**
 * 保存済みの公式LINEを、会員番号か名前で読む。
 *
 *   node scripts/read-line-chat.mjs --member=EBI002
 *   node scripts/read-line-chat.mjs --name=中田
 *
 * 写真は tmp/line-chat/ に落とす。届いた分だけが対象で、保存開始より前のトークは出てこない。
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "tmp", "line-chat");

function arg(name) {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3).trim() : "";
}

function loadEnv() {
  const keys = ["SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"];
  for (const name of [
    ".env.local",
    ".env.production.local",
    ".env.vercel.production",
    ".env.prod.query",
    ".env.local.bak-before-vercel-run",
    ".env.local.tmp-off",
  ]) {
    const p = path.join(root, name);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i < 1) continue;
      const k = t.slice(0, i).trim();
      if (!keys.includes(k) || process.env[k]?.trim()) continue;
      let v = t.slice(i + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (v) process.env[k] = v;
    }
  }
}

loadEnv();
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !key) {
  console.error("SUPABASE の接続情報がありません。");
  process.exit(1);
}

const memberCode = arg("member");
const nameQuery = arg("name");
if (!memberCode && !nameQuery) {
  console.error("会員番号か名前を指定してください。例: --member=EBI002");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

let query = supabase.from("members").select("id, member_code, name, line_user_id, line_channel_key");
if (memberCode) query = query.eq("member_code", memberCode);
else query = query.or(`name.ilike.%${nameQuery}%,display_name.ilike.%${nameQuery}%`);
const { data: members, error: memberError } = await query.limit(20);
if (memberError) {
  console.error(memberError.message);
  process.exit(1);
}
const linked = (members ?? []).filter((m) => m.line_user_id);
if (linked.length === 0) {
  console.error("LINE連携のある会員が見つかりません。");
  process.exit(1);
}
if (!memberCode && linked.length > 1) {
  console.error(linked.map((m) => `${m.member_code} ${m.name}`).join("\n"));
  console.error("複数いるので --member= で指定してください。");
  process.exit(1);
}

const member = linked[0];

async function rowsFromStorage() {
  const rows = [];
  for (let offset = 0; ; offset += 100) {
    const listed = await supabase.storage.from("line-chat-media").list(member.line_user_id, {
      limit: 100,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (listed.error) throw new Error(listed.error.message);
    const files = (listed.data ?? []).filter((item) => item.name.endsWith(".json"));
    for (const item of files) {
      const downloaded = await supabase.storage.from("line-chat-media").download(`${member.line_user_id}/${item.name}`);
      if (downloaded.error || !downloaded.data) continue;
      const row = JSON.parse(await downloaded.data.text());
      row.id = item.name.replace(/\.json$/, "");
      rows.push(row);
    }
    if ((listed.data ?? []).length < 100) break;
  }
  rows.sort((a, b) => String(a.sent_at).localeCompare(String(b.sent_at)));
  return rows;
}

let rows = [];
try {
  const fetched = await fetchAllChecked(
    supabase,
    "line_chat_messages",
    "id, direction, message_type, body, media_path, sent_at",
    (q) => q.eq("line_user_id", member.line_user_id).order("sent_at", { ascending: true }),
    "line_chat_messages"
  );
  rows = fetched.rows;
} catch (e) {
  const message = e instanceof Error ? e.message : String(e);
  if (!/line_chat_messages|schema cache|does not exist|PGRST205/i.test(message)) {
    console.error(message);
    process.exit(1);
  }
}
if (rows.length === 0) {
  try {
    rows = await rowsFromStorage();
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exit(1);
  }
}

console.log(`${member.member_code} ${member.name ?? ""}`.trim());
if (rows.length === 0) {
  console.log("保存されたやり取りはまだありません。");
  process.exit(0);
}

fs.mkdirSync(outDir, { recursive: true });
for (const row of rows) {
  const at = DateTime.fromISO(row.sent_at).setZone("Asia/Tokyo").toFormat("yyyy-LL-dd HH:mm");
  const who = row.direction === "out" ? "送信" : "受信";
  let media = "";
  if (row.media_path) {
    const ext = path.extname(row.media_path) || ".jpg";
    const dest = path.join(outDir, `${row.id}${ext}`);
    const downloaded = await supabase.storage.from("line-chat-media").download(row.media_path);
    if (!downloaded.error && downloaded.data) {
      fs.writeFileSync(dest, Buffer.from(await downloaded.data.arrayBuffer()));
      media = ` 写真 ${dest}`;
    } else {
      media = " 写真の取得に失敗";
    }
  }
  const body = row.body ? `\n${row.body}` : "";
  console.log(`\n${at} ${who} ${row.message_type}${media}${body}`);
}
