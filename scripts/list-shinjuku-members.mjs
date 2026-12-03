/**
 * 新宿店の在籍会員（退会を除く）と入会日を一覧する。
 * 氏名などの個人情報は公開ログに出さず、MEMBER_LIST_PUBLIC_KEY で暗号化する。
 * node scripts/list-shinjuku-members.mjs
 */
import { createCipheriv, publicEncrypt, randomBytes, constants } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const STORE_NAME = "新宿";

const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxeN/rnBrBPohdQl5Qajt
jUBW5HxwptYy6J08lGfE5Gs9LTmIwhVrk0uPeab38WIO5D6lZ+6ouFyeTy3oqGp1
LjRXC+gkJFarDeZK8FC8HVK9VGMvPgwm/jgZhIdNyCp4BzQgrZu6MpxwEnkfstKW
A7nAzAf8uZPtHA7maixRQpuiaKiICj9GqsrouIrdkFo/5QQ2Jl9lvcHo2l8vCQpf
EKVok/Fqv38a4fH2WGr75OLdCN1OMFJu8nJCFZZbscu+5jAzrlVuyQnZPVK9Er6y
QUx2jb011DvFrRYMGzVC0CmXL3i4AvHfgIRGAr6bi4rqg5LXnlqm/dr0xI0kSqns
vwIDAQAB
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

function joinInfo(member) {
  const joined = tokyoYmd(member.joined_at);
  if (joined) return { ymd: joined, source: "joined_at" };
  const created = tokyoYmd(member.created_at);
  if (created) return { ymd: created, source: "created_at" };
  return { ymd: "", source: "missing" };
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
  ).toString("base64");
  return packed.replace(/.{1,76}/g, "$&\n");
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

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("DB未接続");
    process.exit(1);
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const [membersResult, storesResult] = await Promise.all([
    fetchMembers(supabase),
    fetchAllChecked(supabase, "stores", "id, name", undefined, "stores"),
  ]);

  const shinjukuStoreIds = new Set(
    storesResult.rows.filter((store) => store.name === STORE_NAME).map((store) => store.id),
  );
  if (shinjukuStoreIds.size === 0) {
    throw new Error("店舗が見つかりません");
  }

  const listed = [];
  const excluded = { withdrawn: 0, test: 0, otherStore: 0 };

  for (const member of membersResult.rows) {
    if (!shinjukuStoreIds.has(member.store_id)) {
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
    const join = joinInfo(member);
    listed.push({
      memberCode: String(member.member_code ?? "").trim().toUpperCase(),
      name: String(member.display_name || member.name || "").trim() || "—",
      joinedOn: join.ymd,
      joinDateSource: join.source === "joined_at" ? "入会日" : join.source === "created_at" ? "会員登録日" : "未登録",
      status: STATUS_LABEL[status] ?? status,
      hiatus:
        status === "hiatus"
          ? `${tokyoYmd(member.hiatus_start_at) || "?"}〜${tokyoYmd(member.hiatus_end_at) || "?"}`
          : "",
    });
  }

  listed.sort((a, b) => {
    const left = a.joinedOn || "9999-99-99";
    const right = b.joinedOn || "9999-99-99";
    return left.localeCompare(right) || a.memberCode.localeCompare(b.memberCode);
  });

  const byStatus = {};
  let joinedAtCount = 0;
  let createdAtFallback = 0;
  let missingJoinDate = 0;
  for (const row of listed) {
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    if (row.joinDateSource === "入会日") joinedAtCount += 1;
    else if (row.joinDateSource === "会員登録日") createdAtFallback += 1;
    else missingJoinDate += 1;
  }

  const payload = {
    criteria: {
      store: STORE_NAME,
      exclude: "退会（membership_status=withdrawn、未設定時は is_active=false）。休会中は含む。氏名に「テスト」を含む会員は除く。",
      joinDate: "joined_at を優先。未登録のときは created_at の日本時間の日付を会員登録日として示す。",
      asOf: new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Tokyo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date()),
    },
    fetched: {
      members: { count: membersResult.count, fetched: membersResult.fetched },
      stores: { count: storesResult.count, fetched: storesResult.fetched },
    },
    summary: {
      listed: listed.length,
      byStatus,
      joinedAtCount,
      createdAtFallback,
      missingJoinDate,
      excluded: { withdrawn: excluded.withdrawn, test: excluded.test },
    },
    members: listed,
  };

  console.log(
    JSON.stringify({
      store: STORE_NAME,
      listed: listed.length,
      byStatus,
      joinedAtCount,
      createdAtFallback,
      missingJoinDate,
      excludedWithdrawn: excluded.withdrawn,
      excludedTest: excluded.test,
      membersFetched: membersResult.fetched,
      membersCount: membersResult.count,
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
