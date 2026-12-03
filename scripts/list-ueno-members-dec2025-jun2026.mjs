/**
 * 上野店で 2025-12-01〜2026-06-30 に入会し、退会を除いた会員を一覧する。
 * node --env-file=.env.local scripts/list-ueno-members-dec2025-jun2026.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const STORE_NAME = "上野";
const JOIN_FROM = "2025-12-01";
const JOIN_UNTIL = "2026-06-30";
const TEST_CODES = new Set(["EBI020", "UEN055"]);

const PLAN_LABEL = {
  unlimited_30: "30分受け放題",
  session_60: "60分受け放題",
  monthly_4: "月4回",
  monthly_8: "月8回",
  monthly_10: "月10回",
  monthly_20: "月20回",
  ticket: "回数券",
  this_month_10: "今月10コマ",
  "4": "月4回",
  "8": "月8回",
  unlimited: "通い放題",
};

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
  const code = String(member.member_code ?? "").trim().toUpperCase();
  if (TEST_CODES.has(code)) return true;
  const name = `${member.name ?? ""}${member.display_name ?? ""}`.replace(/\s/g, "");
  return /テスト/.test(name);
}

function planLabel(member) {
  const membershipPlan = String(member.membership_plan ?? "").trim();
  if (membershipPlan && PLAN_LABEL[membershipPlan]) return PLAN_LABEL[membershipPlan];
  const legacy = String(member.plan ?? "").trim();
  if (legacy && PLAN_LABEL[legacy]) return PLAN_LABEL[legacy];
  return membershipPlan || legacy || "未設定";
}

function joinInfo(member) {
  const joined = tokyoYmd(member.joined_at);
  if (joined) return { ymd: joined, source: "joined_at" };
  const created = tokyoYmd(member.created_at);
  if (created) return { ymd: created, source: "created_at" };
  return { ymd: "", source: "missing" };
}

function inJoinWindow(ymd) {
  return Boolean(ymd) && ymd >= JOIN_FROM && ymd <= JOIN_UNTIL;
}

async function fetchMembers(supabase) {
  const full =
    "id, member_code, name, display_name, store_id, is_active, membership_status, joined_at, created_at, hiatus_start_at, hiatus_end_at, enrollment_trainer_id, membership_plan, plan";
  const withoutTrainer =
    "id, member_code, name, display_name, store_id, is_active, membership_status, joined_at, created_at, hiatus_start_at, hiatus_end_at, membership_plan, plan";
  const base =
    "id, member_code, name, display_name, store_id, is_active, membership_status, joined_at, created_at, hiatus_start_at, hiatus_end_at";
  const attempts = [full, withoutTrainer, base];
  let lastError = null;
  for (const select of attempts) {
    try {
      const result = await fetchAllChecked(supabase, "members", select, undefined, "members");
      return result;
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
  const [membersResult, storesResult, trainersResult] = await Promise.all([
    fetchMembers(supabase),
    fetchAllChecked(supabase, "stores", "id, name", undefined, "stores"),
    fetchAllChecked(supabase, "trainers", "id, display_name", undefined, "trainers"),
  ]);

  const storeNameById = Object.fromEntries(storesResult.rows.map((store) => [store.id, store.name]));
  const trainerNameById = Object.fromEntries(
    trainersResult.rows.map((trainer) => [trainer.id, trainer.display_name]),
  );
  const uenoStoreIds = new Set(
    storesResult.rows.filter((store) => store.name === STORE_NAME).map((store) => store.id),
  );
  if (uenoStoreIds.size === 0) {
    throw new Error("店舗「上野」が見つかりません");
  }

  const listed = [];
  const excluded = {
    withdrawn: 0,
    test: 0,
    otherStore: 0,
    outsideWindow: 0,
    missingJoinDate: 0,
  };

  for (const member of membersResult.rows) {
    if (!uenoStoreIds.has(member.store_id)) {
      excluded.otherStore += 1;
      continue;
    }
    const status = membershipStatus(member);
    const join = joinInfo(member);
    if (status === "withdrawn") {
      if (inJoinWindow(join.ymd)) excluded.withdrawn += 1;
      continue;
    }
    if (!join.ymd) {
      excluded.missingJoinDate += 1;
      continue;
    }
    if (!inJoinWindow(join.ymd)) {
      excluded.outsideWindow += 1;
      continue;
    }
    const row = {
      memberCode: String(member.member_code ?? "").trim().toUpperCase(),
      name: String(member.display_name || member.name || "").trim() || "—",
      joinedOn: join.ymd,
      joinDateSource: join.source === "joined_at" ? "入会日" : "会員登録日",
      status: STATUS_LABEL[status] ?? status,
      plan: planLabel(member),
      enrollmentTrainer: member.enrollment_trainer_id
        ? trainerNameById[member.enrollment_trainer_id] ?? "—"
        : "—",
      hiatus:
        status === "hiatus"
          ? `${tokyoYmd(member.hiatus_start_at) || "?"}〜${tokyoYmd(member.hiatus_end_at) || "?"}`
          : "",
    };
    if (isTestMember(member)) {
      excluded.test += 1;
      continue;
    }
    listed.push(row);
  }

  listed.sort((a, b) => a.joinedOn.localeCompare(b.joinedOn) || a.memberCode.localeCompare(b.memberCode));

  const byMonth = {};
  const byStatus = { 入会中: 0, 休会中: 0 };
  for (const row of listed) {
    const month = row.joinedOn.slice(0, 7);
    byMonth[month] = (byMonth[month] ?? 0) + 1;
    byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
  }

  const payload = {
    criteria: {
      store: STORE_NAME,
      joinedFrom: JOIN_FROM,
      joinedUntil: JOIN_UNTIL,
      exclude: "退会（membership_status=withdrawn、未設定時は is_active=false）。休会中は含む。",
      joinDate: "joined_at を優先。未登録のときは created_at の日本時間の日付。",
    },
    fetched: {
      members: { count: membersResult.count, fetched: membersResult.fetched },
      stores: { count: storesResult.count, fetched: storesResult.fetched },
    },
    summary: {
      listed: listed.length,
      byStatus,
      byMonth,
      excludedInUenoWindow: {
        withdrawn: excluded.withdrawn,
        test: excluded.test,
        missingJoinDate: excluded.missingJoinDate,
      },
    },
    members: listed,
  };

  console.log(JSON.stringify(payload, null, 2));
  console.log("\n--- 上野店 2025年12月〜2026年6月入会（退会除く） ---");
  console.log(`該当: ${listed.length}名（入会中 ${byStatus["入会中"] ?? 0} / 休会中 ${byStatus["休会中"] ?? 0}）`);
  console.log(
    `同期間の上野で除外: 退会 ${excluded.withdrawn}名 / テスト ${excluded.test}名 / 入会日なし ${excluded.missingJoinDate}名`,
  );
  console.log("会員番号\t氏名\t入会日\t日付の根拠\t状態\tプラン\t入会担当\t休会期間");
  for (const row of listed) {
    console.log(
      [
        row.memberCode,
        row.name,
        row.joinedOn,
        row.joinDateSource,
        row.status,
        row.plan,
        row.enrollmentTrainer,
        row.hiatus,
      ].join("\t"),
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
