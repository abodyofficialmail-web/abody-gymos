/**
 * 上野店で 2026-06-01〜2026-11-30（日本時間）に入会した会員を一覧する。
 * 氏名などの個人情報は公開ログに出さず、MEMBER_LIST_PUBLIC_KEY で暗号化する。
 * node scripts/list-ueno-joiners-2026-06-11.mjs
 */
import { createCipheriv, publicEncrypt, randomBytes, constants } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const STORE_NAME = "上野";
const RANGE_FROM = "2026-06-01";
const RANGE_TO = "2026-11-30";

const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA09/IoVZk0OfDOpLgKwY5
CK/ojVx41f9LhNXVAcjFadk+GqCCrNMBDUpEU/nBoMhsX72qMV0OO5GfHQFd+fuk
tbkHzbKx0q+SmDJIyddWN4XNHhanxdcXPOMuUEIW4Emls5K5XmpDA+PP7ehceLZ3
KQ7imiDv7FTGroEbyEz/vQSv3RYhEli8NNmV3lQum8vXXPPJTk94+Ijf7lPmNkVR
aDprqz4FZT0/Q4QiitSd1nz67ucVQ6Gi1IT7a5V1MZTklRDb/VbJUJbifDVJAmE2
hrt7wFvknF/yxSAvYGlLIM4Pmu8g6HpL/OjwJzE61Veuf6Dz5qpdooJvbF3YB2Hn
fwIDAQAB
-----END PUBLIC KEY-----`;

const STATUS_LABEL = {
  active: "入会中",
  hiatus: "休会中",
  withdrawn: "退会",
};

const PLAN_LABEL = {
  unlimited_30: "30分受け放題",
  session_60: "60分受け放題",
  monthly_4: "月4回",
  monthly_8: "月8回",
  monthly_10: "月10回",
  monthly_20: "月20回",
  ticket: "回数券",
  this_month_10: "今月10コマ",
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

function tokyoNowLabel() {
  return new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

function inRange(ymd) {
  return Boolean(ymd) && ymd >= RANGE_FROM && ymd <= RANGE_TO;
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

function planLabel(plan) {
  const key = String(plan ?? "").trim();
  if (!key) return "未設定";
  return PLAN_LABEL[key] ?? key;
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

async function fetchMembers(supabase) {
  const selects = [
    "id, member_code, name, display_name, store_id, is_active, membership_status, membership_plan, joined_at, created_at, line_user_id, hiatus_start_at, hiatus_end_at, withdrawn_at",
    "id, member_code, name, display_name, store_id, is_active, membership_status, joined_at, created_at, line_user_id, hiatus_start_at, hiatus_end_at, withdrawn_at",
    "id, member_code, name, display_name, store_id, is_active, membership_status, joined_at, created_at, line_user_id",
  ];
  let lastError = null;
  for (const select of selects) {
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

async function fetchEarliestFollows(supabase) {
  try {
    const result = await fetchAllChecked(
      supabase,
      "line_follow_events",
      "line_user_id, followed_at, event_type",
      (q) => q.eq("event_type", "follow"),
      "line_follow_events.follow",
    );
    const earliest = new Map();
    for (const row of result.rows) {
      const userId = String(row.line_user_id ?? "").trim();
      const ymd = tokyoYmd(row.followed_at);
      if (!userId || !ymd) continue;
      const prev = earliest.get(userId);
      if (!prev || ymd < prev) earliest.set(userId, ymd);
    }
    return { map: earliest, count: result.count, fetched: result.fetched, available: true };
  } catch (error) {
    const message = String(error?.message ?? error);
    if (!/does not exist|schema cache|Could not find|column|relation/i.test(message)) throw error;
    return { map: new Map(), count: 0, fetched: 0, available: false };
  }
}

function joinInfo(member, followByLineUser) {
  const joined = tokyoYmd(member.joined_at);
  if (joined) return { ymd: joined, source: "入会日" };
  const lineUserId = String(member.line_user_id ?? "").trim();
  const line = lineUserId ? followByLineUser.get(lineUserId) ?? "" : "";
  if (line) return { ymd: line, source: "LINE連携日" };
  const created = tokyoYmd(member.created_at);
  if (created) return { ymd: created, source: "会員登録日" };
  return { ymd: "", source: "未登録" };
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("DB未接続");
    process.exit(1);
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const [membersResult, storesResult, follows] = await Promise.all([
    fetchMembers(supabase),
    fetchAllChecked(supabase, "stores", "id, name", undefined, "stores"),
    fetchEarliestFollows(supabase),
  ]);

  const storeIds = new Set(
    storesResult.rows.filter((store) => store.name === STORE_NAME).map((store) => store.id),
  );
  if (storeIds.size === 0) throw new Error("店舗が見つかりません");

  const listed = [];
  const excluded = { test: 0, otherStore: 0, outOfRange: 0, missingDate: 0 };

  for (const member of membersResult.rows) {
    if (!storeIds.has(member.store_id)) {
      excluded.otherStore += 1;
      continue;
    }
    if (isTestMember(member)) {
      excluded.test += 1;
      continue;
    }
    const join = joinInfo(member, follows.map);
    if (!join.ymd) {
      excluded.missingDate += 1;
      continue;
    }
    if (!inRange(join.ymd)) {
      excluded.outOfRange += 1;
      continue;
    }
    const status = membershipStatus(member);
    listed.push({
      memberCode: String(member.member_code ?? "").trim().toUpperCase(),
      name: String(member.display_name || member.name || "").trim() || "—",
      joinedOn: join.ymd,
      joinDateSource: join.source,
      status: STATUS_LABEL[status] ?? status,
      plan: planLabel(member.membership_plan),
      hiatus:
        status === "hiatus"
          ? `${tokyoYmd(member.hiatus_start_at) || "?"}〜${tokyoYmd(member.hiatus_end_at) || "?"}`
          : "",
      withdrawnOn: status === "withdrawn" ? tokyoYmd(member.withdrawn_at) : "",
    });
  }

  listed.sort((a, b) => a.joinedOn.localeCompare(b.joinedOn) || a.memberCode.localeCompare(b.memberCode));

  const byStatus = {};
  const byMonth = {};
  const byJoinSource = {};
  for (const row of listed) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    const month = row.joinedOn.slice(0, 7);
    byMonth[month] = (byMonth[month] ?? 0) + 1;
    byJoinSource[row.joinDateSource] = (byJoinSource[row.joinDateSource] ?? 0) + 1;
  }

  const payload = {
    criteria: {
      store: STORE_NAME,
      range: `${RANGE_FROM}..${RANGE_TO}`,
      joinDate:
        "joined_at を優先。未登録のときは最初の LINE 友だち追加日、それもなければ created_at の日本時間の日付。期間はその日付が 2026-06-01 以上 2026-11-30 以下。",
      exclude: "氏名に「テスト」を含む会員。退会・休会は期間内入会なら含む。",
      asOf: tokyoNowLabel(),
    },
    fetched: {
      members: { count: membersResult.count, fetched: membersResult.fetched },
      stores: { count: storesResult.count, fetched: storesResult.fetched },
      lineFollows: { count: follows.count, fetched: follows.fetched, available: follows.available },
    },
    summary: {
      listed: listed.length,
      byStatus,
      byMonth,
      byJoinSource,
      excluded,
    },
    members: listed,
  };

  console.log(
    JSON.stringify({
      store: STORE_NAME,
      range: `${RANGE_FROM}..${RANGE_TO}`,
      listed: listed.length,
      byStatus,
      byMonth,
      byJoinSource,
      excludedTest: excluded.test,
      excludedOutOfRange: excluded.outOfRange,
      excludedMissingDate: excluded.missingDate,
      membersFetched: membersResult.fetched,
      membersCount: membersResult.count,
      lineFollowsAvailable: follows.available,
      asOf: tokyoNowLabel(),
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
