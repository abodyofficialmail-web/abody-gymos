/**
 * 27日12:00に送る1月開放LINEの対象件数だけ出す。送信しない。
 *
 *   node scripts/count-january-public-line.mjs
 */
import { createClient } from "@supabase/supabase-js";

const EARLY_CODES = new Set([
  "SAK067", "SHI003", "SHI020", "SHI023", "SHI032", "UEN054", "ZAI001", "UEN034", "UEN038",
  "SAK060", "SHI027", "UEN013", "UEN026", "SHI037", "UEN033", "UEN062", "UEN067", "SHI022",
  "SAK008", "UEN006", "UEN068", "SAK044", "SHI001", "SAK059", "UEN001", "SHI018", "UEN039",
  "SAK062", "SAK066", "SHI028", "SHI033", "EBI009", "EBI004", "ON001", "SAK057", "UEN058",
  "SAK065", "SHI030", "UEN040", "EBI005", "EBI010", "EBI025", "SAK017", "SAK064", "SHI036",
  "UEN051", "EBI006", "SAK070", "SHI024", "UEN002", "UEN049", "SHI005", "EBI008", "SAK018",
  "SAK063", "SHI034", "UEN012", "EBI012", "EBI029", "SAK027", "UEN066",
]);

function isActive(member) {
  const status = String(member.membership_status ?? "").toLowerCase();
  if (status === "active") return true;
  if (status === "hiatus" || status === "withdrawn") return false;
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

async function fetchAll(supabase, table, select, apply) {
  const out = [];
  let from = 0;
  for (;;) {
    let q = supabase.from(table).select(select).range(from, from + 999);
    if (apply) q = apply(q);
    const { data, error } = await q;
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
    from += 1000;
  }
  return out;
}

async function main() {
  if (EARLY_CODES.size !== 61) throw new Error("early list must be 61");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY が未設定です。");
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const members = await fetchAll(
    supabase,
    "members",
    "id, member_code, name, display_name, membership_status, is_active, line_user_id",
  );
  const earlyLine = await fetchAll(supabase, "member_ticket_ledger", "member_id", (q) =>
    q.eq("reason", "january_2027_early_access_line"),
  );
  const earlyLineIds = new Set(earlyLine.map((row) => String(row.member_id ?? "")).filter(Boolean));

  let earlyAccess = 0;
  let inactive = 0;
  let testOrMeal = 0;
  let recipients = 0;
  let withLine = 0;
  let noLine = 0;
  for (const member of members) {
    if (!member.id) continue;
    const code = String(member.member_code ?? "").trim().toUpperCase();
    if (EARLY_CODES.has(code) || earlyLineIds.has(String(member.id))) {
      earlyAccess += 1;
      continue;
    }
    if (!isActive(member)) {
      inactive += 1;
      continue;
    }
    if (isTestName(member.name) || isTestName(member.display_name) || isMealAccount(code)) {
      testOrMeal += 1;
      continue;
    }
    recipients += 1;
    if (member.line_user_id) withLine += 1;
    else noLine += 1;
  }

  console.log(JSON.stringify({
    dryRun: true,
    members: members.length,
    earlyAccess,
    earlyLine: earlyLineIds.size,
    inactive,
    testOrMeal,
    recipients,
    withLine,
    noLine,
  }, null, 2));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
