/**
 * 恵比寿店の在籍会員のうち、2026-12-03 の予約がある人を除き、
 * 2026年11月の来店が10回未満の会員を一覧する。
 *
 * 来店回数は会員カルテの「先月」と同じ（src/lib/attendedVisit.ts の countAttendedVisits）。
 * 開始済みでキャンセルされていない予約を1回とし、予約が消えていても
 * その日のトレーニングカルテがあれば1回足す。同じ日に予約が残っているときはカルテでは足さない。
 *
 * 氏名は公開ログに出さず、MEMBER_LIST_PUBLIC_KEY で暗号化する。
 * node scripts/list-ebisu-nov-low-usage.mjs
 */
import { createCipheriv, publicEncrypt, randomBytes, constants } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const STORE_NAME = "恵比寿";
const MONTH_KEY = "2026-11";
const TODAY = "2026-12-03";
const NOV_START = "2026-11-01T00:00:00+09:00";
const NOV_END = "2026-12-01T00:00:00+09:00";
const TODAY_START = "2026-12-03T00:00:00+09:00";
const TODAY_END = "2026-12-04T00:00:00+09:00";
const LOW_MAX_EXCLUSIVE = 10;
const TRAINING_MARK = "【本日のトレーニング内容】";

const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA02fjxtKxKYkxbeif8vXx
xL7eXyp2KtgTs+w1dqfSqJCbQYV6sAfoNXK+XmZ3EfMR0kIG44u9lH1eE1Ep4ltG
9oQM9YJmY1CK65VcLLQScXMMmXMuRJu1Mu8GbtB4pDl86xMrXUiZLj1FjEqw2ZSB
0zUrvAbYw7dQ3UQW+6G39vXbv+obqj2pXk/DeCscF4udu+oaMjvZPfbFFqcE9nwQ
cusdmK2WKoNtPq84ce++3Y1YaxiXSpdK0s7423erzAwe46ADA/Q6G+cDIQl935y8
RYshBOnrQgF2YU6caG4K4r346ZYVEVtH20Rzg7r8/YDJaGMR/w9IzYFxqiwLaAwp
QwIDAQAB
-----END PUBLIC KEY-----`;

const STATUS_LABEL = {
  active: "入会中",
  hiatus: "休会中",
  withdrawn: "退会",
};

function tokyoYmd(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

function membershipStatus(member) {
  const status = String(member.membership_status ?? "").toLowerCase();
  if (status === "active" || status === "hiatus" || status === "withdrawn") return status;
  return member.is_active === true ? "active" : "withdrawn";
}

function isTestMember(member) {
  const name = `${member.name ?? ""}${member.display_name ?? ""}`.replace(/\s/g, "");
  return /テスト/.test(name);
}

function isConsumedCancel(note) {
  if (String(note.note_kind ?? "") === "consumed_cancel") return true;
  return String(note.content ?? "").includes("【予約消化】");
}

/** countAttendedVisits（2026-11、現在は12月なので11月の予約はすべて開始済み）。 */
function countNovemberVisits(reservations, notes) {
  const monthStart = Date.parse(NOV_START);
  const monthEnd = Date.parse(NOV_END);
  const nowMs = Date.parse(`${TODAY}T23:59:59+09:00`);
  const datesWithReservation = new Set();
  let count = 0;
  for (const row of reservations) {
    if (String(row.status ?? "confirmed").trim().toLowerCase() === "cancelled") continue;
    const startMs = Date.parse(row.start_at);
    if (!Number.isFinite(startMs) || startMs < monthStart || startMs >= monthEnd) continue;
    if (startMs > nowMs) continue;
    count += 1;
    const ymd = tokyoYmd(row.start_at);
    if (ymd) datesWithReservation.add(ymd);
  }
  const noteDates = new Set();
  for (const note of notes) {
    if (isConsumedCancel(note)) continue;
    if (!String(note.content ?? "").includes(TRAINING_MARK)) continue;
    const ymd = String(note.date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd) || !ymd.startsWith(`${MONTH_KEY}-`)) continue;
    if (ymd > TODAY) continue;
    noteDates.add(ymd);
  }
  let addedFromNotes = 0;
  for (const ymd of noteDates) {
    if (!datesWithReservation.has(ymd)) {
      count += 1;
      addedFromNotes += 1;
    }
  }
  return { count, reservationCount: count - addedFromNotes, addedFromNotes };
}

function encryptPayload(payload) {
  const aesKey = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey, iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const encryptedKey = publicEncrypt(
    { key: PUBLIC_KEY, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
    aesKey,
  );
  const packed = Buffer.from(
    JSON.stringify({
      alg: "RSA-OAEP-SHA256+AES-256-GCM",
      key: encryptedKey.toString("base64"),
      iv: iv.toString("base64"),
      tag: tag.toString("base64"),
      data: data.toString("base64"),
    }),
  ).toString("hex");
  return packed.replace(/.{1,64}/g, "$&\n");
}

function groupBy(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const id = row[key];
    if (!id) continue;
    const list = map.get(id) ?? [];
    list.push(row);
    map.set(id, list);
  }
  return map;
}

async function fetchMembers(supabase) {
  const full =
    "id, member_code, name, display_name, store_id, is_active, membership_status, joined_at, created_at, hiatus_start_at, hiatus_end_at";
  const base = "id, member_code, name, display_name, store_id, is_active, membership_status, joined_at, created_at";
  let lastError = null;
  for (const select of [full, base]) {
    try {
      return await fetchAllChecked(supabase, "members", select, undefined, "members");
    } catch (error) {
      lastError = error;
      const message = String(error?.message ?? error);
      if (!/does not exist|schema cache|Could not find|column/i.test(message)) throw error;
    }
  }
  throw lastError;
}

async function fetchNovemberNotes(supabase) {
  const selects = [
    "member_id, date, note_kind, content",
    "member_id, date, content",
  ];
  let lastError = null;
  for (const select of selects) {
    try {
      return await fetchAllChecked(
        supabase,
        "client_notes",
        select,
        (q) => q.gte("date", `${MONTH_KEY}-01`).lt("date", "2026-12-01").ilike("content", `%${TRAINING_MARK}%`),
        "client_notes.november",
      );
    } catch (error) {
      lastError = error;
      const message = String(error?.message ?? error);
      if (!/does not exist|schema cache|Could not find|column/i.test(message)) throw error;
    }
  }
  throw lastError;
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("DB未接続");
    process.exit(1);
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const [membersResult, storesResult, novemberReservations, todayReservations, novemberNotes] = await Promise.all([
    fetchMembers(supabase),
    fetchAllChecked(supabase, "stores", "id, name", undefined, "stores"),
    fetchAllChecked(
      supabase,
      "reservations",
      "member_id, start_at, status",
      (q) => q.gte("start_at", NOV_START).lt("start_at", NOV_END).neq("status", "cancelled").not("member_id", "is", null),
      "reservations.november",
    ),
    fetchAllChecked(
      supabase,
      "reservations",
      "member_id, start_at, status",
      (q) =>
        q.gte("start_at", TODAY_START).lt("start_at", TODAY_END).neq("status", "cancelled").not("member_id", "is", null),
      "reservations.today",
    ),
    fetchNovemberNotes(supabase),
  ]);

  const storeIds = new Set(storesResult.rows.filter((store) => store.name === STORE_NAME).map((store) => store.id));
  if (storeIds.size === 0) throw new Error("恵比寿店が見つかりません");

  const reservationsByMember = groupBy(novemberReservations.rows, "member_id");
  const notesByMember = groupBy(novemberNotes.rows, "member_id");
  const todayMemberIds = new Set(todayReservations.rows.map((row) => row.member_id).filter(Boolean));

  const listed = [];
  const excludedToday = [];
  const excluded = { withdrawn: 0, test: 0, otherStore: 0, todayBooking: 0, tenOrMore: 0 };

  for (const member of membersResult.rows) {
    if (!storeIds.has(member.store_id)) {
      excluded.otherStore += 1;
      continue;
    }
    const status = membershipStatus(member);
    if (status === "withdrawn") {
      excluded.withdrawn += 1;
      continue;
    }
    if (isTestMember(member)) {
      excluded.test += 1;
      continue;
    }
    const visits = countNovemberVisits(reservationsByMember.get(member.id) ?? [], notesByMember.get(member.id) ?? []);
    if (visits.count >= LOW_MAX_EXCLUSIVE) {
      excluded.tenOrMore += 1;
      continue;
    }
    const row = {
      memberCode: String(member.member_code ?? "").trim().toUpperCase(),
      name: String(member.display_name || member.name || "").trim() || "—",
      status: STATUS_LABEL[status] ?? status,
      joinedOn: tokyoYmd(member.joined_at) || tokyoYmd(member.created_at),
      novemberVisits: visits.count,
      novemberReservations: visits.reservationCount,
      addedFromNotes: visits.addedFromNotes,
      hiatus:
        status === "hiatus"
          ? `${tokyoYmd(member.hiatus_start_at) || "?"}〜${tokyoYmd(member.hiatus_end_at) || "?"}`
          : "",
    };
    if (todayMemberIds.has(member.id)) {
      excluded.todayBooking += 1;
      excludedToday.push(row);
      continue;
    }
    listed.push(row);
  }

  listed.sort((a, b) => a.novemberVisits - b.novemberVisits || a.memberCode.localeCompare(b.memberCode));
  excludedToday.sort((a, b) => a.novemberVisits - b.novemberVisits || a.memberCode.localeCompare(b.memberCode));

  const byCount = {};
  const byStatus = {};
  for (const row of listed) {
    byCount[row.novemberVisits] = (byCount[row.novemberVisits] ?? 0) + 1;
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
  }

  const payload = {
    criteria: {
      store: STORE_NAME,
      month: MONTH_KEY,
      today: TODAY,
      usage: "11月の来店回数。キャンセルされていない開始済み予約を1回とし、その日の予約が残っていないトレーニングカルテを1回足す。10回未満。",
      excludeToday: "2026-12-03（日本時間）にキャンセルされていない予約がある会員は除く。店舗は問わない。",
      membership: "恵比寿所属。退会と、氏名に「テスト」を含む会員は除く。休会中は含む。",
    },
    fetched: {
      members: { count: membersResult.count, fetched: membersResult.fetched },
      novemberReservations: { count: novemberReservations.count, fetched: novemberReservations.fetched },
      todayReservations: { count: todayReservations.count, fetched: todayReservations.fetched },
      novemberNotes: { count: novemberNotes.count, fetched: novemberNotes.fetched },
    },
    summary: {
      listed: listed.length,
      byCount,
      byStatus,
      excluded,
    },
    members: listed,
    excludedToday,
  };

  console.log(
    JSON.stringify({
      store: STORE_NAME,
      month: MONTH_KEY,
      today: TODAY,
      listed: listed.length,
      byCount,
      byStatus,
      excludedToday: excluded.todayBooking,
      excludedTenOrMore: excluded.tenOrMore,
      excludedWithdrawn: excluded.withdrawn,
      excludedTest: excluded.test,
      membersCount: membersResult.count,
      membersFetched: membersResult.fetched,
      novemberReservations: novemberReservations.count,
      todayReservations: todayReservations.count,
      novemberNotes: novemberNotes.count,
    }),
  );
  console.log("ENCRYPTED_MEMBER_LIST_BEGIN");
  process.stdout.write(encryptPayload(payload));
  console.log("ENCRYPTED_MEMBER_LIST_END");
}

main().catch((error) => {
  console.error(String(error?.message ?? error));
  process.exit(1);
});
