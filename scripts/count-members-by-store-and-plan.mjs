/**
 * 上野・桜木町・恵比寿・新宿の入会中・休会中の会員数とプラン別人数。
 * 公開ログには件数だけを出す。
 *
 *   node scripts/count-members-by-store-and-plan.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const TARGET_STORE_NAMES = ["上野", "桜木町", "恵比寿", "新宿"];

const PLAN_LABELS = {
  unlimited_30: "30分受け放題",
  session_60: "60分受け放題",
  monthly_4: "月4回プラン",
  monthly_8: "月8回プラン",
  monthly_10: "月10回プラン",
  monthly_20: "月20回プラン",
  ticket: "回数券プラン",
  this_month_10: "今月10コマプラン",
  unset: "未設定",
};

const PLAN_ORDER = [
  "session_60",
  "unlimited_30",
  "monthly_4",
  "monthly_8",
  "monthly_10",
  "monthly_20",
  "ticket",
  "this_month_10",
  "unset",
];

const LEGACY_PLAN_MAP = {
  4: "monthly_4",
  8: "monthly_8",
  unlimited: "session_60",
};

function resolveMembershipStatus(membershipStatus, isActive) {
  const ms = String(membershipStatus ?? "").toLowerCase();
  if (ms === "active" || ms === "hiatus" || ms === "withdrawn") return ms;
  return isActive === true ? "active" : "withdrawn";
}

function resolvePlan(member) {
  const current = String(member.membership_plan ?? "").trim();
  if (current && PLAN_LABELS[current]) return current;
  const legacy = String(member.plan ?? "").trim().toLowerCase();
  if (legacy && LEGACY_PLAN_MAP[legacy]) return LEGACY_PLAN_MAP[legacy];
  return "unset";
}

function matchStoreName(rawName) {
  const name = String(rawName ?? "");
  return TARGET_STORE_NAMES.find((store) => name.includes(store)) ?? null;
}

function emptyPlanCounts() {
  return Object.fromEntries(PLAN_ORDER.map((plan) => [plan, 0]));
}

async function fetchMembers(supabase) {
  try {
    return await fetchAllChecked(
      supabase,
      "members",
      "id, store_id, is_active, membership_status, membership_plan, plan",
      undefined,
      "members",
    );
  } catch (error) {
    const message = String(error?.message ?? error);
    if (!/membership_plan|plan|schema cache|does not exist/i.test(message)) throw error;
    try {
      return await fetchAllChecked(
        supabase,
        "members",
        "id, store_id, is_active, membership_status, membership_plan",
        undefined,
        "members",
      );
    } catch (retryError) {
      const retryMessage = String(retryError?.message ?? retryError);
      if (!/membership_plan|schema cache|does not exist/i.test(retryMessage)) throw retryError;
      return await fetchAllChecked(
        supabase,
        "members",
        "id, store_id, is_active, membership_status, plan",
        undefined,
        "members",
      );
    }
  }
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

  console.log(
    JSON.stringify({
      members: { count: membersResult.count, fetched: membersResult.fetched },
      stores: { count: storesResult.count, fetched: storesResult.fetched },
    }),
  );

  const storeNameById = Object.fromEntries(storesResult.rows.map((s) => [s.id, s.name]));
  const byStore = Object.fromEntries(
    TARGET_STORE_NAMES.map((name) => [
      name,
      { active: 0, hiatus: 0, withdrawn: 0, plans: emptyPlanCounts(), hiatusPlans: emptyPlanCounts() },
    ]),
  );
  const unmatchedStores = {};

  for (const member of membersResult.rows) {
    const status = resolveMembershipStatus(member.membership_status, member.is_active);
    const matched = matchStoreName(storeNameById[member.store_id]);
    if (!matched) {
      const label = storeNameById[member.store_id] ?? "不明";
      unmatchedStores[label] = (unmatchedStores[label] ?? 0) + 1;
      continue;
    }
    byStore[matched][status] += 1;
    if (status === "active") {
      byStore[matched].plans[resolvePlan(member)] += 1;
    } else if (status === "hiatus") {
      byStore[matched].hiatusPlans[resolvePlan(member)] += 1;
    }
  }

  const totals = {
    active: 0,
    hiatus: 0,
    withdrawn: 0,
    plans: emptyPlanCounts(),
    hiatusPlans: emptyPlanCounts(),
  };
  for (const name of TARGET_STORE_NAMES) {
    totals.active += byStore[name].active;
    totals.hiatus += byStore[name].hiatus;
    totals.withdrawn += byStore[name].withdrawn;
    for (const plan of PLAN_ORDER) {
      totals.plans[plan] += byStore[name].plans[plan];
      totals.hiatusPlans[plan] += byStore[name].hiatusPlans[plan];
    }
  }

  const labeledPlans = (counts) =>
    Object.fromEntries(
      PLAN_ORDER.filter((plan) => counts[plan] > 0).map((plan) => [PLAN_LABELS[plan], counts[plan]]),
    );

  const payload = {
    asOf: new Date().toISOString(),
    criteria: {
      memberCount: "入会中と休会中を分けて集計。membership_status 未設定時は is_active で入会中/退会を判定",
      plan: "membership_plan。未設定時は旧 plan 列（4/8/unlimited）を対応付け。入会中と休会中は別集計",
      stores: TARGET_STORE_NAMES,
    },
    stores: Object.fromEntries(
      TARGET_STORE_NAMES.map((name) => [
        name,
        {
          active: byStore[name].active,
          hiatus: byStore[name].hiatus,
          withdrawn: byStore[name].withdrawn,
          plans: labeledPlans(byStore[name].plans),
          hiatusPlans: labeledPlans(byStore[name].hiatusPlans),
        },
      ]),
    ),
    totals: {
      active: totals.active,
      hiatus: totals.hiatus,
      withdrawn: totals.withdrawn,
      plans: labeledPlans(totals.plans),
      hiatusPlans: labeledPlans(totals.hiatusPlans),
    },
    unmatchedStoreMemberCounts: unmatchedStores,
  };

  console.log(JSON.stringify(payload, null, 2));

  console.log("\n--- 店舗別 入会中会員数 ---");
  for (const name of TARGET_STORE_NAMES) {
    console.log(`${name}: ${byStore[name].active}名（休会 ${byStore[name].hiatus}名）`);
  }
  console.log(`4店合計: ${totals.active}名（休会 ${totals.hiatus}名）`);

  console.log("\n--- 店舗別 プラン人数（入会中） ---");
  for (const name of TARGET_STORE_NAMES) {
    const parts = PLAN_ORDER.filter((plan) => byStore[name].plans[plan] > 0).map(
      (plan) => `${PLAN_LABELS[plan]} ${byStore[name].plans[plan]}`,
    );
    console.log(`${name}: ${parts.join(" / ") || "なし"}`);
  }

  console.log("\n--- 店舗別 プラン人数（休会中） ---");
  for (const name of TARGET_STORE_NAMES) {
    const parts = PLAN_ORDER.filter((plan) => byStore[name].hiatusPlans[plan] > 0).map(
      (plan) => `${PLAN_LABELS[plan]} ${byStore[name].hiatusPlans[plan]}`,
    );
    console.log(`${name}: ${parts.join(" / ") || "なし"}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
