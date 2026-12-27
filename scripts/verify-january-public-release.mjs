/**
 * 27日の1月予約開放とLINE配信の結果だけ読む。送信もシフト更新もしない。
 *
 *   node scripts/verify-january-public-release.mjs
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
const TOKYO = ["恵比寿", "上野", "新宿", "桜木町"];
const PUBLIC_SNIPPET = "2027年1月分の予約がスタートいたしました";
const SINCE = "2026-12-27T03:00:00.000Z";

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
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY が未設定です。");
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const stores = await fetchAll(supabase, "stores", "id, name", (q) => q.in("name", TOKYO));
  const storeIds = stores.map((s) => s.id);
  const shifts = await fetchAll(
    supabase,
    "trainer_shifts",
    "id, store_id, status, shift_date",
    (q) => q.in("store_id", storeIds).gte("shift_date", "2027-01-01").lte("shift_date", "2027-01-31"),
  );
  const shiftStatus = {};
  for (const row of shifts) {
    const status = String(row.status ?? "unknown");
    shiftStatus[status] = (shiftStatus[status] ?? 0) + 1;
  }

  const reservations = await fetchAll(
    supabase,
    "reservations",
    "id, status, created_at, store_id",
    (q) =>
      q
        .in("store_id", storeIds)
        .gte("start_at", "2027-01-01T00:00:00+09:00")
        .lt("start_at", "2027-02-01T00:00:00+09:00")
        .neq("status", "cancelled"),
  );

  const publicLedger = await fetchAll(
    supabase,
    "member_ticket_ledger",
    "member_id, created_at, note",
    (q) => q.eq("reason", "january_2027_public_release_line"),
  );
  const earlyLedger = await fetchAll(
    supabase,
    "member_ticket_ledger",
    "member_id",
    (q) => q.eq("reason", "january_2027_early_access_line"),
  );

  const members = await fetchAll(
    supabase,
    "members",
    "id, member_code, name, display_name, membership_status, is_active, line_user_id",
  );
  const byId = new Map(members.map((m) => [String(m.id), m]));
  const publicIds = new Set(publicLedger.map((r) => String(r.member_id ?? "")).filter(Boolean));
  let publicOnEarly = 0;
  const publicCodes = [];
  for (const id of publicIds) {
    const member = byId.get(id);
    const code = String(member?.member_code ?? "").trim().toUpperCase();
    publicCodes.push(code || id);
    if (EARLY_CODES.has(code)) publicOnEarly += 1;
  }

  let chatCount = null;
  let chatError = null;
  let chatEarliest = null;
  let chatLatest = null;
  try {
    const chats = await fetchAll(
      supabase,
      "line_chat_messages",
      "id, sent_at, direction, body",
      (q) => q.eq("direction", "out").gte("sent_at", SINCE).ilike("body", `%${PUBLIC_SNIPPET}%`),
    );
    chatCount = chats.length;
    const times = chats.map((c) => c.sent_at).filter(Boolean).sort();
    chatEarliest = times[0] ?? null;
    chatLatest = times[times.length - 1] ?? null;
  } catch (e) {
    chatError = e instanceof Error ? e.message : String(e);
  }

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

  const missed = [];
  const noLine = [];
  for (const member of members) {
    const code = String(member.member_code ?? "").trim().toUpperCase();
    if (!member.id || EARLY_CODES.has(code)) continue;
    if (!isActive(member)) continue;
    if (isTestName(member.name) || isTestName(member.display_name) || isMealAccount(code)) continue;
    const name = String(member.display_name || member.name || "");
    if (!member.line_user_id) {
      noLine.push({ code, name });
      continue;
    }
    if (!publicIds.has(String(member.id))) missed.push({ code, name });
  }

  const created = publicLedger.map((r) => r.created_at).filter(Boolean).sort();
  console.log(JSON.stringify({
    missed,
    noLine,
    stores: stores.map((s) => s.name).sort(),
    januaryTokyoShifts: shifts.length,
    shiftStatus,
    januaryTokyoReservations: reservations.length,
    publicLineLedger: publicLedger.length,
    publicLineUniqueMembers: publicIds.size,
    publicLineOnEarlyMembers: publicOnEarly,
    earlyLineLedger: earlyLedger.length,
    publicLineFirst: created[0] ?? null,
    publicLineLast: created[created.length - 1] ?? null,
    chatCount,
    chatEarliest,
    chatLatest,
    chatError,
  }, null, 2));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
