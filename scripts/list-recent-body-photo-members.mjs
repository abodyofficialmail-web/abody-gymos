/**
 * 日本時間 2026-11-01〜2026-12-17 に体型写真を更新した会員
 *
 * 対象: member_body_photo_sets のうち、画像が1枚以上あり、
 *       次のいずれかを満たすセット
 *       - updated_at または created_at が期間内（記録の更新）
 *       - photo_date が期間内（撮影日）
 *
 * このリポジトリは公開されている。氏名・会員番号は標準出力に出さず、
 * 件数だけを平文にし、一覧本体は公開鍵で暗号化する。
 *
 * node scripts/list-recent-body-photo-members.mjs
 */
import { createCipheriv, publicEncrypt, randomBytes, constants } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAs1q0ojXLqlJuMEukm0B5
SRxsIVcgx1LTxaadQTtIxD+Cj8f8zN/Hh+4hdB+flUznUuJZ7gqlNivS9NuUq9O1
lauyFwFxc41soMdwvr9qn05ef3Q+vKpdxuwAl2bGOuptHAqT2gR1zEPF0geaP7ky
Itn4vQh3ynkyYfF9Sdp+tg1ADP3EacdMPCNFzIh8aZL68lArK7sS+6tzZYd8gXwr
sniBUth3TLLGbc9amJXGbuy7l+aOsxAwXXxDVeyNzT0LQVsT/6IJ7S9aQuUF03OY
hnUo93CzmX4tE/okVkydq2WnTf7X0E00YdZwVZz9mOGgHRBH4GtPAyd3I0IpME/G
LwIDAQAB
-----END PUBLIC KEY-----`;

const WINDOW_FROM_YMD = "2026-11-01";
const WINDOW_TO_YMD = "2026-12-17";
const WINDOW_FROM_ISO = "2026-11-01T00:00:00+09:00";
const WINDOW_TO_EXCLUSIVE_ISO = "2026-12-18T00:00:00+09:00";
const WINDOW_FROM = new Date(WINDOW_FROM_ISO);
const WINDOW_TO_EXCLUSIVE = new Date(WINDOW_TO_EXCLUSIVE_ISO);

const ANGLES = [
  ["front_path", "正面"],
  ["back_path", "背面"],
  ["side_left_path", "左横"],
  ["side_right_path", "右横"],
];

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

const STORE_ORDER = ["恵比寿", "上野", "桜木町", "新宿", "福岡"];

function inWriteWindow(iso) {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= WINDOW_FROM.getTime() && t < WINDOW_TO_EXCLUSIVE.getTime();
}

function inPhotoDateWindow(ymd) {
  return typeof ymd === "string" && ymd >= WINDOW_FROM_YMD && ymd <= WINDOW_TO_YMD;
}

function formatJst(iso) {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

function memberName(m) {
  const display = String(m.display_name ?? "").trim();
  const name = String(m.name ?? "").trim();
  return display || name || "";
}

function statusLabel(m) {
  const ms = String(m.membership_status ?? "").toLowerCase();
  if (ms === "hiatus") return "休会中";
  if (ms === "withdrawn") return "退会";
  if (ms === "active") return "入会中";
  if (m.is_active === true) return "入会中";
  if (m.is_active === false) return "非アクティブ";
  return "不明";
}

function planLabel(plan) {
  if (!plan) return "未設定";
  return PLAN_LABEL[plan] ?? String(plan);
}

function storeRank(name) {
  const i = STORE_ORDER.indexOf(name);
  return i === -1 ? STORE_ORDER.length : i;
}

function isTestMember(member) {
  if (!member) return false;
  const name = `${member.name ?? ""}${member.display_name ?? ""}`.replace(/\s/g, "");
  return /テスト/.test(name);
}

/** 未来店・当日キャンセルとして残した予約は来店にしない。 */
function isConsumedCancel(notes) {
  const text = String(notes ?? "");
  return /karte_consumed_cancel=(no_show|same_day)/.test(text) || /same_day_cancel=no_show/.test(text);
}

function rate(numerator, denominator) {
  if (!denominator) return null;
  const ratio = numerator / denominator;
  return {
    numerator,
    denominator,
    ratio,
    percent: Math.round(ratio * 1000) / 10,
    wari: Math.round(ratio * 100) / 10,
  };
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

function angleLabels(row) {
  return ANGLES.filter(([col]) => row[col]).map(([, label]) => label);
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("DB未接続");
    process.exit(1);
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const nowMs = Date.now();
  const [setsResult, membersResult, trainersResult, storesResult, reservationsResult] = await Promise.all([
    fetchAllChecked(
      supabase,
      "member_body_photo_sets",
      "id, member_id, photo_date, front_path, back_path, side_left_path, side_right_path, uploaded_by_trainer_id, note, created_at, updated_at",
      undefined,
      "member_body_photo_sets",
    ),
    fetchAllChecked(
      supabase,
      "members",
      "id, member_code, display_name, name, store_id, is_active, membership_status, membership_plan",
      undefined,
      "members",
    ),
    fetchAllChecked(supabase, "trainers", "id, display_name", undefined, "trainers"),
    fetchAllChecked(supabase, "stores", "id, name", undefined, "stores"),
    fetchAllChecked(
      supabase,
      "reservations",
      "id, member_id, store_id, start_at, status, notes",
      (q) =>
        q
          .gte("start_at", WINDOW_FROM_ISO)
          .lt("start_at", WINDOW_TO_EXCLUSIVE_ISO)
          .neq("status", "cancelled")
          .not("member_id", "is", null),
      "reservations.window",
    ),
  ]);

  const memberById = Object.fromEntries(membersResult.rows.map((m) => [m.id, m]));
  const trainerById = Object.fromEntries(trainersResult.rows.map((t) => [t.id, t.display_name]));
  const storeById = Object.fromEntries(storesResult.rows.map((s) => [s.id, s.name]));

  const setsByMember = new Map();
  for (const row of setsResult.rows) {
    const list = setsByMember.get(row.member_id) ?? [];
    list.push(row);
    setsByMember.set(row.member_id, list);
  }

  const members = [];
  for (const [memberId, allSets] of setsByMember) {
    const matched = [];
    for (const row of allSets) {
      const angles = angleLabels(row);
      if (angles.length === 0) continue;
      const writeIn = inWriteWindow(row.updated_at) || inWriteWindow(row.created_at);
      const dateIn = inPhotoDateWindow(row.photo_date);
      if (!writeIn && !dateIn) continue;

      const earlier = allSets.some(
        (other) => other.id !== row.id && other.photo_date && other.photo_date < row.photo_date && angleLabels(other).length > 0,
      );

      let match = "撮影日";
      if (writeIn && dateIn) match = "記録の更新・撮影日";
      else if (writeIn) match = "記録の更新";

      matched.push({
        photoDate: row.photo_date,
        updatedAt: formatJst(row.updated_at),
        createdAt: formatJst(row.created_at),
        angles,
        angleCount: angles.length,
        trainer: trainerById[row.uploaded_by_trainer_id] ?? "",
        note: row.note ? String(row.note).replace(/\s+/g, " ").trim() : "",
        firstPhoto: !earlier,
        match,
        updatedAtIso: row.updated_at,
      });
    }
    if (matched.length === 0) continue;

    matched.sort((a, b) => (a.updatedAtIso < b.updatedAtIso ? 1 : a.updatedAtIso > b.updatedAtIso ? -1 : 0));
    const member = memberById[memberId];
    const store = member ? (storeById[member.store_id] ?? "店舗不明") : "会員不明";
    const latest = matched[0];
    members.push({
      id: memberId,
      memberCode: member?.member_code ?? "",
      name: member ? memberName(member) : "",
      store,
      status: member ? statusLabel(member) : "不明",
      plan: planLabel(member?.membership_plan),
      latestPhotoDate: latest.photoDate,
      latestUpdatedAt: latest.updatedAt,
      setCount: matched.length,
      sets: matched.map(({ updatedAtIso, ...rest }) => rest),
    });
  }

  members.sort((a, b) => {
    const storeDiff = storeRank(a.store) - storeRank(b.store);
    if (storeDiff !== 0) return storeDiff;
    if (a.store !== b.store) return a.store.localeCompare(b.store, "ja");
    if (a.latestUpdatedAt !== b.latestUpdatedAt) return a.latestUpdatedAt < b.latestUpdatedAt ? 1 : -1;
    return a.memberCode.localeCompare(b.memberCode, "ja");
  });

  const byStore = {};
  const byStatus = {};
  for (const m of members) {
    byStore[m.store] = (byStore[m.store] ?? 0) + 1;
    byStatus[m.status] = (byStatus[m.status] ?? 0) + 1;
  }

  const photographedIds = new Set(members.filter((m) => !isTestMember(memberById[m.id])).map((m) => m.id));
  const visitStats = {
    reservationRows: 0,
    notStarted: 0,
    consumedCancel: 0,
    testMembers: 0,
  };
  const visitsByMember = new Map();
  for (const row of reservationsResult.rows) {
    if (isConsumedCancel(row.notes)) {
      visitStats.consumedCancel += 1;
      continue;
    }
    const startMs = new Date(row.start_at).getTime();
    if (!Number.isFinite(startMs) || startMs > nowMs) {
      visitStats.notStarted += 1;
      continue;
    }
    const member = memberById[row.member_id];
    if (isTestMember(member)) {
      visitStats.testMembers += 1;
      continue;
    }
    visitStats.reservationRows += 1;
    const current = visitsByMember.get(row.member_id) ?? { reservations: 0, storeIds: new Set() };
    current.reservations += 1;
    if (row.store_id) current.storeIds.add(row.store_id);
    visitsByMember.set(row.member_id, current);
  }

  const storeBuckets = new Map();
  const ensureBucket = (store) => {
    const found = storeBuckets.get(store);
    if (found) return found;
    const created = { visitors: 0, photographed: 0 };
    storeBuckets.set(store, created);
    return created;
  };
  let photographedVisitors = 0;
  for (const [memberId, visit] of visitsByMember) {
    const member = memberById[memberId];
    const store = member ? (storeById[member.store_id] ?? "店舗不明") : "会員不明";
    const bucket = ensureBucket(store);
    bucket.visitors += 1;
    if (photographedIds.has(memberId)) {
      bucket.photographed += 1;
      photographedVisitors += 1;
    }
    visit.homeStore = store;
  }
  const photographedWithoutVisit = [...photographedIds].filter((id) => !visitsByMember.has(id)).length;
  const byStoreRate = [...storeBuckets.entries()]
    .map(([store, bucket]) => ({ store, ...bucket, ...rate(bucket.photographed, bucket.visitors) }))
    .sort((a, b) => storeRank(a.store) - storeRank(b.store) || a.store.localeCompare(b.store, "ja"));
  const visitRate = rate(photographedVisitors, visitsByMember.size);

  const payload = {
    window: {
      from: WINDOW_FROM_YMD,
      to: WINDOW_TO_YMD,
      timezone: "Asia/Tokyo",
      rule: "画像が1枚以上あり、updated_at/created_at または photo_date が 2026-11-01〜2026-12-17（日本時間）",
    },
    counts: {
      photoSetsTotal: setsResult.count,
      members: members.length,
      sets: members.reduce((n, m) => n + m.setCount, 0),
      byStore,
      byStatus,
    },
    visitRate: {
      rule: "期間内に開始済みの予約。キャンセル・未来店・当日キャンセル・未開始・テスト会員を除き、同一会員は1人。分子はそのうち期間内に体型写真がある人。",
      ...visitRate,
      reservationRows: visitStats.reservationRows,
      uniqueVisitors: visitsByMember.size,
      photographedVisitors,
      photographedWithoutVisit,
      excluded: {
        consumedCancel: visitStats.consumedCancel,
        notStarted: visitStats.notStarted,
        testReservationRows: visitStats.testMembers,
      },
      byStore: byStoreRate,
    },
    fetch: {
      photoSets: { count: setsResult.count, fetched: setsResult.fetched },
      members: { count: membersResult.count, fetched: membersResult.fetched },
      trainers: { count: trainersResult.count, fetched: trainersResult.fetched },
      stores: { count: storesResult.count, fetched: storesResult.fetched },
      reservations: { count: reservationsResult.count, fetched: reservationsResult.fetched },
    },
    members,
  };

  const firstCount = members.filter((m) => m.sets.some((s) => s.firstPhoto)).length;
  console.log(
    JSON.stringify({
      window: `${WINDOW_FROM_YMD}..${WINDOW_TO_YMD}`,
      timezone: "Asia/Tokyo",
      members: members.length,
      sets: payload.counts.sets,
      firstPhotoMembers: firstCount,
      byStore,
      byStatus,
      photoSetsTotal: setsResult.count,
      visitRate: payload.visitRate,
      fetched: payload.fetch,
    }),
  );
  console.log("ENCRYPTED_MEMBER_LIST_BEGIN");
  process.stdout.write(encryptPayload(payload));
  console.log("ENCRYPTED_MEMBER_LIST_END");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
