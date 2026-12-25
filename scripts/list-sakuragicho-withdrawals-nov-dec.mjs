/**
 * 桜木町店の2026年11月〜12月の退会者を一覧する。読み取り専用。
 * 氏名などの個人情報は公開ログに出さず暗号化する。
 * node scripts/list-sakuragicho-withdrawals-nov-dec.mjs
 */
import { createCipheriv, publicEncrypt, randomBytes, constants } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const STORE_NAME = "桜木町";
const PERIOD_START = "2026-11-01";
const PERIOD_END_EXCLUSIVE = "2027-01-01";

const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAizdlTKLnxE1+OScnZDUZ
bbI4MZU3ZbB54SRIftWBn3I4MpGUz6QUO45WjBmkPgTiObXfESNlRxb4dLVNSRyB
P8nJie20D242OVJSmyJpbMUT8Xf96/IxnyGyESTS+of8yrpEAi0El1r3Mh8zEfOl
XjDex/8Ty3Psd7mRBGrH2kc/B+sSTGrftJj5bm7ap2aXp9w6JXu5ar0O1ZHG5OKW
jaVTKVNJPkCk+LjUNRVIockbzF90wDmz8ejc0EllXLvRIympIxl3UflKSw2sqwYG
9hWJfYwOj52hNwIjSoSMbZB2YOI+pbMKMmhHSvZ9SP3WKKtaSf9QKEpvhVUj2pbd
PQIDAQAB
-----END PUBLIC KEY-----`;

const PLAN_LABEL = {
  unlimited_30: "30分受け放題",
  session_60: "60分受け放題",
  monthly_4: "月4回プラン",
  monthly_8: "月8回プラン",
  monthly_10: "月10回プラン",
  monthly_20: "月20回プラン",
  ticket: "回数券プラン",
  this_month_10: "今月10コマプラン",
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

function withdrawnAtYmd(member) {
  return tokyoYmd(member.withdrawn_at);
}

function isWithdrawalCandidate(member) {
  const status = membershipStatus(member);
  if (status === "hiatus") return false;
  return status === "withdrawn" || Boolean(withdrawnAtYmd(member));
}

function inPeriod(ymd) {
  return Boolean(ymd) && ymd >= PERIOD_START && ymd < PERIOD_END_EXCLUSIVE;
}

function monthKey(ymd) {
  if (ymd.startsWith("2026-11")) return "2026-11";
  if (ymd.startsWith("2026-12")) return "2026-12";
  return "";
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
  return Buffer.from(
    JSON.stringify({
      alg: "RSA-OAEP-SHA256+AES-256-GCM",
      key: encryptedKey.toString("base64"),
      iv: iv.toString("base64"),
      tag: tag.toString("base64"),
      data: data.toString("base64"),
    }),
  )
    .toString("hex")
    .replace(/.{1,64}/g, "$&\n");
}

async function fetchMembers(supabase) {
  const selects = [
    "id, member_code, name, display_name, store_id, is_active, membership_status, membership_plan, plan, withdrawn_at, withdrawn_trainer_id",
    "id, member_code, name, display_name, store_id, is_active, membership_status, membership_plan, withdrawn_at, withdrawn_trainer_id",
    "id, member_code, name, display_name, store_id, is_active, membership_status, withdrawn_at, withdrawn_trainer_id",
    "id, member_code, name, display_name, store_id, is_active, membership_status, withdrawn_at",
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

function toListedRow(member, trainerNameById) {
  const withdrawnOn = withdrawnAtYmd(member);
  const trainerId = String(member.withdrawn_trainer_id ?? "").trim();
  return {
    withdrawnOn,
    memberCode: String(member.member_code ?? "").trim().toUpperCase(),
    name: String(member.display_name || member.name || "").trim() || "—",
    withdrawnTrainer: trainerId ? trainerNameById.get(trainerId) || "担当不明" : "未設定",
    plan: planLabel(member.membership_plan || member.plan),
    membershipStatus: membershipStatus(member),
    isTest: isTestMember(member),
  };
}

function sortRows(a, b) {
  return a.withdrawnOn.localeCompare(b.withdrawnOn) || a.memberCode.localeCompare(b.memberCode);
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("DB未接続");
    process.exit(1);
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const [membersResult, storesResult, trainersResult] = await Promise.all([
    fetchMembers(supabase),
    fetchAllChecked(supabase, "stores", "id, name", undefined, "stores"),
    fetchAllChecked(supabase, "trainers", "id, display_name", undefined, "trainers"),
  ]);

  const storeIds = new Set(
    storesResult.rows.filter((store) => store.name === STORE_NAME).map((store) => store.id),
  );
  if (storeIds.size === 0) throw new Error("店舗が見つかりません");

  const trainerNameById = new Map(
    trainersResult.rows.map((trainer) => [trainer.id, String(trainer.display_name ?? "").trim() || "担当不明"]),
  );

  const listed = [];
  const testListed = [];
  const undated = [];
  const undatedTest = [];
  let storeWithdrawnTotal = 0;
  let storeHiatusTotal = 0;

  for (const member of membersResult.rows) {
    if (!storeIds.has(member.store_id)) continue;
    const status = membershipStatus(member);
    if (status === "hiatus") storeHiatusTotal += 1;
    if (!isWithdrawalCandidate(member)) continue;
    storeWithdrawnTotal += 1;

    const withdrawnOn = withdrawnAtYmd(member);
    const row = toListedRow(member, trainerNameById);
    if (!withdrawnOn) {
      if (row.isTest) undatedTest.push(row);
      else undated.push(row);
      continue;
    }
    if (!inPeriod(withdrawnOn)) continue;
    if (row.isTest) testListed.push(row);
    else listed.push(row);
  }

  listed.sort(sortRows);
  testListed.sort(sortRows);

  const byMonth = { "2026-11": 0, "2026-12": 0 };
  for (const row of listed) {
    const month = monthKey(row.withdrawnOn);
    if (month) byMonth[month] += 1;
  }

  const payload = {
    criteria: {
      store: STORE_NAME,
      include:
        "所属店舗が桜木町で、membership_status=withdrawn、または withdrawn_at が入っている会員。休会は含めない。",
      period: "withdrawn_at が 2026-11-01 以上 2027-01-01 未満（日本時間の日付）。",
      undated: "退会条件に合うが withdrawn_at が空の会員は、11〜12月と断定せず件数のみ。",
      test: "名前に「テスト」を含む会員は本一覧から外し、別記する。",
      asOf: tokyoNowLabel(),
    },
    fetched: {
      members: { count: membersResult.count, fetched: membersResult.fetched },
      stores: { count: storesResult.count, fetched: storesResult.fetched },
      trainers: { count: trainersResult.count, fetched: trainersResult.fetched },
    },
    summary: {
      november: byMonth["2026-11"],
      december: byMonth["2026-12"],
      total: listed.length,
      undatedWithdrawn: undated.length,
      undatedTest: undatedTest.length,
      testInPeriod: testListed.length,
      storeWithdrawnTotal,
      storeHiatusTotal,
    },
    members: listed,
    testMembers: testListed,
  };

  console.log(
    JSON.stringify({
      store: STORE_NAME,
      periodStart: PERIOD_START,
      periodEndExclusive: PERIOD_END_EXCLUSIVE,
      november: byMonth["2026-11"],
      december: byMonth["2026-12"],
      total: listed.length,
      undatedWithdrawn: undated.length,
      undatedTest: undatedTest.length,
      testInPeriod: testListed.length,
      storeWithdrawnTotal,
      storeHiatusTotal,
      membersCount: membersResult.count,
      membersFetched: membersResult.fetched,
      storesCount: storesResult.count,
      storesFetched: storesResult.fetched,
      trainersCount: trainersResult.count,
      trainersFetched: trainersResult.fetched,
      asOf: tokyoNowLabel(),
      wroteToDatabase: false,
    }),
  );
  console.log("ENCRYPTED_WITHDRAWAL_LIST_BEGIN");
  process.stdout.write(encryptPayload(payload));
  console.log("ENCRYPTED_WITHDRAWAL_LIST_END");
}

main().catch((error) => {
  console.error(String(error?.message ?? error));
  process.exit(1);
});
