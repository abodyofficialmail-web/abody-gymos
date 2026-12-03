/**
 * 2026年12月の人件費。管理画面と同じ computeTrainerPayrollV2。
 * 勤務時間×時給 + 店舗別交通費 + 月額・日額経費 + 分割勤務ボーナス + 定期代。
 * 休憩は差し引かない。体験予約（会員なし）の時間は別枠で加算する。
 *
 * node --env-file=.env.local scripts/list-december-2026-payroll.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const MONTH = "2026-12";
const FROM = "2026-12-01";
const UNTIL = "2026-12-31";
const RANGE_START = "2026-12-01T00:00:00+09:00";
const RANGE_END = "2027-01-01T00:00:00+09:00";

function yen(n) {
  return Math.round(Number(n) || 0);
}

function minutesOf(value) {
  const match = String(value ?? "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

function isCancelled(status) {
  const value = String(status ?? "").trim().toLowerCase();
  return value === "cancelled" || value === "canceled";
}

function payrollFor(trainer, shifts, transportCosts, expenses) {
  const hourlyRate = yen(trainer.hourly_rate);
  const monthlyPass = yen(trainer.monthly_pass_cost);
  const working = shifts.filter((shift) => shift.is_break !== true && !isCancelled(shift.status));
  let totalMinutes = 0;
  const days = new Set();
  const storeDays = new Map();
  const shiftsByDay = new Map();
  const minutesByStore = new Map();

  for (const shift of working) {
    days.add(shift.shift_date);
    const start = minutesOf(shift.start_local);
    const end = minutesOf(shift.end_local);
    const storeId = shift.store_id ?? "";
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
      const minutes = end - start;
      totalMinutes += minutes;
      minutesByStore.set(storeId, (minutesByStore.get(storeId) ?? 0) + minutes);
    }
    const key = `${shift.shift_date}|${storeId}`;
    storeDays.set(key, (storeDays.get(key) ?? 0) + 1);
    const dayShifts = shiftsByDay.get(shift.shift_date) ?? [];
    dayShifts.push(shift);
    shiftsByDay.set(shift.shift_date, dayShifts);
  }

  const workYen = Math.round((totalMinutes / 60) * hourlyRate);
  const costByStore = new Map(transportCosts.map((row) => [row.store_id ?? "", yen(row.cost)]));
  let transportYen = 0;
  const transportByStore = new Map();
  for (const key of storeDays.keys()) {
    const storeId = key.split("|")[1] ?? "";
    const cost = costByStore.get(storeId) ?? 0;
    transportYen += cost;
    transportByStore.set(storeId, (transportByStore.get(storeId) ?? 0) + cost);
  }
  transportYen = Math.round(transportYen);

  const dailyUnit = expenses
    .filter((expense) => expense.type === "daily")
    .reduce((sum, expense) => sum + yen(expense.amount), 0);
  const expensesMonthlyYen = Math.round(
    expenses
      .filter((expense) => expense.type === "monthly")
      .reduce((sum, expense) => sum + yen(expense.amount), 0),
  );
  const expensesDailyYen = Math.round(days.size * dailyUnit);

  let bonusYen = 0;
  let bonusDays = 0;
  for (const dayShifts of shiftsByDay.values()) {
    if (dayShifts.length < 2) continue;
    const sorted = dayShifts.slice().sort((a, b) => minutesOf(a.start_local) - minutesOf(b.start_local));
    for (let index = 0; index + 1 < sorted.length; index += 1) {
      const gap = minutesOf(sorted[index + 1].start_local) - minutesOf(sorted[index].end_local);
      if (Number.isFinite(gap) && gap >= 180) {
        bonusYen += hourlyRate;
        bonusDays += 1;
        break;
      }
    }
  }
  bonusYen = Math.round(bonusYen);
  const passYen = Math.round(monthlyPass);
  const shiftYen = workYen + transportYen + expensesMonthlyYen + expensesDailyYen + bonusYen + passYen;

  const workByStore = new Map();
  for (const [storeId, minutes] of minutesByStore) {
    workByStore.set(storeId, Math.round((minutes / 60) * hourlyRate));
  }

  return {
    totalMinutes,
    days: days.size,
    workYen,
    transportYen,
    expensesMonthlyYen,
    expensesDailyYen,
    bonusYen,
    bonusDays,
    passYen,
    shiftYen,
    hourlyRate,
    minutesByStore,
    workByStore,
    transportByStore,
    statuses: working.reduce((counts, shift) => {
      const status = String(shift.status ?? "unknown");
      counts[status] = (counts[status] ?? 0) + 1;
      return counts;
    }, {}),
  };
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("DB未接続");
    process.exit(1);
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const [trainersResult, storesResult, shiftsResult, transportResult, expensesResult, trialsResult] =
    await Promise.all([
      fetchAllChecked(
        supabase,
        "trainers",
        "id, display_name, store_id, hourly_rate, hourly_rate_yen, monthly_pass_cost, is_active",
        undefined,
        "trainers",
      ),
      fetchAllChecked(supabase, "stores", "id, name", undefined, "stores"),
      fetchAllChecked(
        supabase,
        "trainer_shifts",
        "id, trainer_id, store_id, shift_date, start_local, end_local, status, is_break",
        (query) => query.gte("shift_date", FROM).lte("shift_date", UNTIL),
        "trainer_shifts.december",
      ),
      fetchAllChecked(
        supabase,
        "trainer_transport_costs",
        "id, trainer_id, store_id, cost",
        undefined,
        "trainer_transport_costs",
      ),
      fetchAllChecked(
        supabase,
        "trainer_expenses",
        "id, trainer_id, title, amount, type",
        undefined,
        "trainer_expenses",
      ),
      fetchAllChecked(
        supabase,
        "reservations",
        "id, trainer_id, member_id, start_at, end_at, status",
        (query) => query.gte("start_at", RANGE_START).lt("start_at", RANGE_END).is("member_id", null),
        "reservations.december-trials",
      ),
    ]);

  const storeName = Object.fromEntries(storesResult.rows.map((store) => [store.id, store.name]));
  const shiftsByTrainer = new Map();
  for (const shift of shiftsResult.rows) {
    const list = shiftsByTrainer.get(shift.trainer_id) ?? [];
    list.push(shift);
    shiftsByTrainer.set(shift.trainer_id, list);
  }
  const transportByTrainer = new Map();
  for (const row of transportResult.rows) {
    const list = transportByTrainer.get(row.trainer_id) ?? [];
    list.push(row);
    transportByTrainer.set(row.trainer_id, list);
  }
  const expensesByTrainer = new Map();
  for (const row of expensesResult.rows) {
    const list = expensesByTrainer.get(row.trainer_id) ?? [];
    list.push(row);
    expensesByTrainer.set(row.trainer_id, list);
  }
  const trialMinutesByTrainer = new Map();
  let trialRows = 0;
  for (const reservation of trialsResult.rows) {
    if (isCancelled(reservation.status)) continue;
    const start = Date.parse(reservation.start_at);
    const end = Date.parse(reservation.end_at);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const minutes = Math.round((end - start) / 60000);
    trialMinutesByTrainer.set(
      reservation.trainer_id,
      (trialMinutesByTrainer.get(reservation.trainer_id) ?? 0) + minutes,
    );
    trialRows += 1;
  }

  const dates = new Set();
  for (const shift of shiftsResult.rows) {
    if (shift.is_break === true || isCancelled(shift.status)) continue;
    dates.add(shift.shift_date);
  }

  const people = [];
  const storeWork = new Map();
  const storeTransport = new Map();
  for (const trainer of trainersResult.rows) {
    const shifts = shiftsByTrainer.get(trainer.id) ?? [];
    const pay = payrollFor(
      trainer,
      shifts,
      transportByTrainer.get(trainer.id) ?? [],
      expensesByTrainer.get(trainer.id) ?? [],
    );
    const trialMinutes = trialMinutesByTrainer.get(trainer.id) ?? 0;
    const trialYen = Math.round((trialMinutes / 60) * pay.hourlyRate);
    const totalYen = pay.shiftYen + trialYen;
    const hasWork = pay.days > 0 || trialMinutes > 0;
    const hasFixed = pay.expensesMonthlyYen > 0 || pay.passYen > 0;
    if (!hasWork && !hasFixed) continue;
    people.push({
      name: trainer.display_name,
      homeStore: storeName[trainer.store_id] ?? "—",
      active: trainer.is_active === true,
      hourlyRate: pay.hourlyRate,
      hourlyRateYenColumn: trainer.hourly_rate_yen ?? null,
      days: pay.days,
      hours: Math.round((pay.totalMinutes / 60) * 10) / 10,
      workYen: pay.workYen,
      transportYen: pay.transportYen,
      expensesMonthlyYen: pay.expensesMonthlyYen,
      expensesDailyYen: pay.expensesDailyYen,
      bonusYen: pay.bonusYen,
      bonusDays: pay.bonusDays,
      passYen: pay.passYen,
      trialMinutes,
      trialYen,
      shiftYen: pay.shiftYen,
      totalYen,
      includedBecause: hasWork ? "shift" : "fixed-only",
      statuses: pay.statuses,
    });
    for (const [storeId, amount] of pay.workByStore) {
      storeWork.set(storeId, (storeWork.get(storeId) ?? 0) + amount);
    }
    for (const [storeId, amount] of pay.transportByStore) {
      storeTransport.set(storeId, (storeTransport.get(storeId) ?? 0) + amount);
    }
  }

  people.sort((a, b) => b.totalYen - a.totalYen || a.name.localeCompare(b.name, "ja"));
  const workingPeople = people.filter((person) => person.includedBecause === "shift");
  const fixedOnly = people.filter((person) => person.includedBecause === "fixed-only");
  const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

  const stores = new Set([...storeWork.keys(), ...storeTransport.keys()]);
  const byStore = [...stores]
    .map((storeId) => ({
      store: storeName[storeId] ?? "不明",
      workYen: storeWork.get(storeId) ?? 0,
      transportYen: storeTransport.get(storeId) ?? 0,
      subtotalYen: (storeWork.get(storeId) ?? 0) + (storeTransport.get(storeId) ?? 0),
    }))
    .sort((a, b) => b.subtotalYen - a.subtotalYen || a.store.localeCompare(b.store, "ja"));

  const payload = {
    month: MONTH,
    rule: "管理画面の給与計算。休憩は勤務時間に含める。キャンセルしたシフトは除く。体験予約は会員が空の予約。",
    coverage: {
      shiftDates: [...dates].sort(),
      shiftDateCount: dates.size,
      shiftRows: shiftsResult.count,
    },
    fetched: {
      trainers: trainersResult.count,
      shifts: shiftsResult.count,
      trials: { count: trialsResult.count, used: trialRows },
    },
    total: {
      withShiftsYen: sum(workingPeople, "totalYen"),
      shiftPayrollYen: sum(workingPeople, "shiftYen"),
      trialYen: sum(workingPeople, "trialYen"),
      fixedWithoutShiftsYen: sum(fixedOnly, "totalYen"),
    },
    parts: {
      workYen: sum(workingPeople, "workYen"),
      transportYen: sum(workingPeople, "transportYen"),
      expensesMonthlyYen: sum(workingPeople, "expensesMonthlyYen"),
      expensesDailyYen: sum(workingPeople, "expensesDailyYen"),
      bonusYen: sum(workingPeople, "bonusYen"),
      passYen: sum(workingPeople, "passYen"),
      trialYen: sum(workingPeople, "trialYen"),
    },
    byStore,
    trainers: workingPeople,
    fixedWithoutShifts: fixedOnly,
  };

  console.log(JSON.stringify(payload, null, 2));
  const uenoStoreIds = new Set(
    storesResult.rows.filter((store) => store.name === "上野").map((store) => store.id),
  );
  if (uenoStoreIds.size === 0) throw new Error("店舗「上野」が見つかりません");

  const uenoRows = [];
  for (const trainer of trainersResult.rows) {
    const shifts = (shiftsByTrainer.get(trainer.id) ?? []).filter(
      (shift) => shift.is_break !== true && !isCancelled(shift.status),
    );
    const uenoShifts = shifts.filter((shift) => uenoStoreIds.has(shift.store_id));
    if (uenoShifts.length === 0) continue;

    const hourlyRate = yen(trainer.hourly_rate);
    const expenses = expensesByTrainer.get(trainer.id) ?? [];
    const monthlyExpense = expenses
      .filter((expense) => expense.type === "monthly")
      .reduce((total, expense) => total + yen(expense.amount), 0);
    const dailyUnit = expenses
      .filter((expense) => expense.type === "daily")
      .reduce((total, expense) => total + yen(expense.amount), 0);
    const pass = yen(trainer.monthly_pass_cost);
    const transportCost = (transportByTrainer.get(trainer.id) ?? [])
      .filter((row) => uenoStoreIds.has(row.store_id))
      .reduce((total, row) => total + yen(row.cost), 0);

    let uenoMinutes = 0;
    let allMinutes = 0;
    const uenoDays = new Set();
    const byDay = new Map();
    for (const shift of shifts) {
      const start = minutesOf(shift.start_local);
      const end = minutesOf(shift.end_local);
      const minutes = Number.isFinite(start) && Number.isFinite(end) && end > start ? end - start : 0;
      allMinutes += minutes;
      const day = byDay.get(shift.shift_date) ?? [];
      day.push(shift);
      byDay.set(shift.shift_date, day);
      if (!uenoStoreIds.has(shift.store_id)) continue;
      uenoMinutes += minutes;
      uenoDays.add(shift.shift_date);
    }

    const workYen = Math.round((uenoMinutes / 60) * hourlyRate);
    const transportYen = uenoDays.size * transportCost;
    const dailyYen = uenoDays.size * dailyUnit;
    const share = allMinutes > 0 ? uenoMinutes / allMinutes : 0;
    const monthlyYen = Math.round(monthlyExpense * share);
    const passYen = Math.round(pass * share);

    let bonusYen = 0;
    let bonusDays = 0;
    for (const dayShifts of byDay.values()) {
      if (!dayShifts.some((shift) => uenoStoreIds.has(shift.store_id))) continue;
      if (dayShifts.length < 2) continue;
      const sorted = dayShifts.slice().sort((a, b) => minutesOf(a.start_local) - minutesOf(b.start_local));
      let gap = false;
      for (let index = 0; index + 1 < sorted.length; index += 1) {
        const gapMinutes = minutesOf(sorted[index + 1].start_local) - minutesOf(sorted[index].end_local);
        if (Number.isFinite(gapMinutes) && gapMinutes >= 180) {
          gap = true;
          break;
        }
      }
      if (!gap) continue;
      let dayUeno = 0;
      let dayAll = 0;
      for (const shift of dayShifts) {
        const start = minutesOf(shift.start_local);
        const end = minutesOf(shift.end_local);
        const minutes = Number.isFinite(start) && Number.isFinite(end) && end > start ? end - start : 0;
        dayAll += minutes;
        if (uenoStoreIds.has(shift.store_id)) dayUeno += minutes;
      }
      bonusYen += Math.round(hourlyRate * (dayAll > 0 ? dayUeno / dayAll : 0));
      bonusDays += 1;
    }

    uenoRows.push({
      name: trainer.display_name,
      days: uenoDays.size,
      hours: Math.round((uenoMinutes / 60) * 10) / 10,
      allHours: Math.round((allMinutes / 60) * 10) / 10,
      hourlyRate,
      workYen,
      transportYen,
      dailyYen,
      monthlyYen,
      passYen,
      bonusYen,
      bonusDays,
      totalYen: workYen + transportYen + dailyYen + monthlyYen + passYen + bonusYen,
    });
  }
  uenoRows.sort((a, b) => b.totalYen - a.totalYen || a.name.localeCompare(b.name, "ja"));
  const uenoTotal = uenoRows.reduce((total, row) => total + row.totalYen, 0);
  const uenoDates = new Set();
  for (const shift of shiftsResult.rows) {
    if (shift.is_break === true || isCancelled(shift.status) || !uenoStoreIds.has(shift.store_id)) continue;
    uenoDates.add(shift.shift_date);
  }

  console.log("\n--- 2026年12月 人件費 ---");
  console.log(`シフトがある人: ${payload.total.withShiftsYen}円`);
  console.log(
    `内訳 時給${payload.parts.workYen} 交通${payload.parts.transportYen} 月額経費${payload.parts.expensesMonthlyYen} 日額経費${payload.parts.expensesDailyYen} 分割${payload.parts.bonusYen} 定期${payload.parts.passYen} 体験${payload.parts.trialYen}`,
  );
  console.log(`シフトなしの月額・定期: ${payload.total.fixedWithoutShiftsYen}円`);
  console.log(`シフト日数: ${dates.size}日 (${[...dates].sort().join(",")})`);
  console.log("店舗\t時給分\t交通費\t小計");
  for (const row of byStore) {
    console.log([row.store, row.workYen, row.transportYen, row.subtotalYen].join("\t"));
  }
  console.log("氏名\t所属\t日数\t時間\t時給\t時給分\t交通\t月額経費\t日額経費\t分割\t定期\t体験\t合計");
  for (const person of workingPeople) {
    console.log(
      [
        person.name,
        person.homeStore,
        person.days,
        person.hours,
        person.hourlyRate,
        person.workYen,
        person.transportYen,
        person.expensesMonthlyYen,
        person.expensesDailyYen,
        person.bonusYen,
        person.passYen,
        person.trialYen,
        person.totalYen,
      ].join("\t"),
    );
  }
  if (fixedOnly.length) {
    console.log("--- シフトなし ---");
    for (const person of fixedOnly) {
      console.log([person.name, person.homeStore, person.expensesMonthlyYen, person.passYen, person.totalYen].join("\t"));
    }
  }

  console.log("\n--- 上野店 2026年12月 人件費 ---");
  console.log(`上野合計: ${uenoTotal}円`);
  console.log(
    `内訳 時給${uenoRows.reduce((total, row) => total + row.workYen, 0)} 交通${uenoRows.reduce((total, row) => total + row.transportYen, 0)} 日額${uenoRows.reduce((total, row) => total + row.dailyYen, 0)} 月額按分${uenoRows.reduce((total, row) => total + row.monthlyYen, 0)} 定期按分${uenoRows.reduce((total, row) => total + row.passYen, 0)} 分割${uenoRows.reduce((total, row) => total + row.bonusYen, 0)}`,
  );
  console.log(`上野のシフト日: ${[...uenoDates].sort().join(",")}`);
  console.log("氏名\t上野日数\t上野時間\t全時間\t時給\t時給分\t交通\t日額\t月額按分\t定期按分\t分割\t合計");
  for (const row of uenoRows) {
    console.log(
      [
        row.name,
        row.days,
        row.hours,
        row.allHours,
        row.hourlyRate,
        row.workYen,
        row.transportYen,
        row.dailyYen,
        row.monthlyYen,
        row.passYen,
        row.bonusYen,
        row.totalYen,
      ].join("\t"),
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
