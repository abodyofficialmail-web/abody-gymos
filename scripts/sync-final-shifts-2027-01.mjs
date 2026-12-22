import path from "node:path";
import { pathToFileURL } from "node:url";

/**
 * 2027-01 東京4店舗のシフト（恵比寿・上野・新宿・桜木町）
 *
 * 福岡は触らない。11月・12月の正本は変えない。
 * 基本は同時1人。上野の1/10だけ、ひろむとたけはるの2ブース。
 * --apply は status=draft。会員画面は下書きを出さない。
 * 1月の東京4店舗に予約が1件でもあれば書き込まない。
 *
 *   node scripts/sync-final-shifts-2027-01.mjs
 *   node --env-file=.env.local scripts/sync-final-shifts-2027-01.mjs --dry-run
 *   node --env-file=.env.local scripts/sync-final-shifts-2027-01.mjs --apply
 */
const MONTH = "2027-01";
const MONTH_START = "2027-01-01";
const MONTH_END = "2027-01-31";
const NEXT_MONTH_START = "2027-02-01T00:00:00+09:00";
const MONTH_START_ISO = "2027-01-01T00:00:00+09:00";
const STORE_NAMES = ["恵比寿", "上野", "新宿", "桜木町"];
const STORE_CAPS = {
  上野: 395_430,
  桜木町: 371_430,
  新宿: 382_700,
  恵比寿: 143_000,
};
const LABOR_CAP_YEN = 1_292_560;
const PARTY_DATE = "2027-01-19";
const CLOSED_DAYS = new Set([1, 2, 3, 20]);
const EMPLOYEES = new Set(["ゆうと", "たけはる"]);

function shiftStatusForApply() {
  return "draft";
}

const SEIYA_SHIFTS = [
  ["2027-01-09", "09:00", "18:00"],
  ["2027-01-11", "09:00", "13:00"],
  ["2027-01-11", "16:00", "22:00"],
  ["2027-01-12", "14:00", "22:00"],
  ["2027-01-16", "09:00", "16:00"],
  ["2027-01-18", "09:00", "13:00"],
  ["2027-01-18", "16:00", "22:00"],
  ["2027-01-23", "09:00", "18:00"],
  ["2027-01-25", "09:00", "13:00"],
  ["2027-01-25", "16:00", "22:00"],
  ["2027-01-26", "13:00", "22:00"],
  ["2027-01-30", "09:00", "18:00"],
];

/** [date, start, end, trainer, store] 分割は別行。1/19は新年会で公開しない。 */
const SHIFTS = [
  ["2027-01-04", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-04", "09:00", "22:00", "りょう", "新宿"],
  ["2027-01-04", "16:00", "22:00", "たけはる", "桜木町"],

  ["2027-01-05", "09:00", "14:00", "ゆうと", "新宿"],
  ["2027-01-05", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-05", "17:00", "22:00", "りょう", "新宿"],
  ["2027-01-05", "09:00", "13:00", "ひろむ", "上野"],
  ["2027-01-05", "16:00", "22:00", "ひろむ", "上野"],
  ["2027-01-05", "10:00", "19:00", "たけはる", "桜木町"],

  ["2027-01-06", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-06", "13:00", "22:00", "ひろむ", "上野"],
  ["2027-01-06", "12:00", "22:00", "りょう", "新宿"],
  ["2027-01-06", "10:00", "19:00", "たけはる", "桜木町"],

  ["2027-01-07", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-07", "15:30", "22:00", "りょう", "新宿"],
  ["2027-01-07", "11:00", "20:00", "ひろむ", "上野"],
  ["2027-01-07", "09:00", "19:00", "たけはる", "桜木町"],

  ["2027-01-08", "09:00", "22:00", "ゆうと", "新宿"],
  ["2027-01-08", "10:00", "20:00", "りょう", "桜木町"],

  ["2027-01-09", "09:00", "18:00", "せいや", "上野"],
  ["2027-01-09", "13:00", "18:00", "ひろむ", "新宿"],
  ["2027-01-09", "10:00", "18:00", "りょう", "桜木町"],

  ["2027-01-10", "10:00", "15:00", "ゆうと", "恵比寿"],
  ["2027-01-10", "10:00", "18:00", "ひろむ", "上野"],
  ["2027-01-10", "10:00", "18:00", "たけはる", "上野"],

  ["2027-01-11", "09:00", "13:00", "ゆうと", "新宿"],
  ["2027-01-11", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-11", "13:00", "22:00", "りょう", "新宿"],
  ["2027-01-11", "09:00", "13:00", "せいや", "上野"],
  ["2027-01-11", "16:00", "22:00", "せいや", "上野"],
  ["2027-01-11", "09:00", "19:00", "たけはる", "桜木町"],

  ["2027-01-12", "09:00", "22:00", "ゆうと", "新宿"],
  ["2027-01-12", "14:00", "22:00", "せいや", "上野"],
  ["2027-01-12", "10:00", "19:00", "りょう", "桜木町"],

  ["2027-01-13", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-13", "17:00", "22:00", "ひろむ", "新宿"],
  ["2027-01-13", "09:00", "16:00", "りょう", "桜木町"],

  ["2027-01-14", "09:00", "22:00", "ゆうと", "新宿"],
  ["2027-01-14", "09:00", "13:00", "ひろむ", "上野"],
  ["2027-01-14", "16:00", "22:00", "ひろむ", "上野"],

  ["2027-01-15", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-15", "12:00", "22:00", "りょう", "新宿"],
  ["2027-01-15", "13:00", "22:00", "ひろむ", "上野"],
  ["2027-01-15", "09:00", "18:00", "たけはる", "桜木町"],

  ["2027-01-16", "09:00", "15:00", "ひろむ", "新宿"],
  ["2027-01-16", "09:00", "16:00", "せいや", "上野"],
  ["2027-01-16", "15:00", "22:00", "りょう", "新宿"],
  ["2027-01-16", "09:00", "16:00", "たけはる", "桜木町"],

  ["2027-01-17", "10:00", "15:00", "ゆうと", "恵比寿"],
  ["2027-01-17", "09:00", "17:00", "ひろむ", "上野"],
  ["2027-01-17", "10:00", "17:00", "りょう", "新宿"],
  ["2027-01-17", "09:00", "19:00", "たけはる", "桜木町"],

  ["2027-01-18", "09:00", "22:00", "ゆうと", "新宿"],
  ["2027-01-18", "09:00", "13:00", "せいや", "上野"],
  ["2027-01-18", "16:00", "22:00", "せいや", "上野"],
  ["2027-01-18", "09:00", "13:00", "たけはる", "桜木町"],
  ["2027-01-18", "16:00", "21:00", "たけはる", "桜木町"],

  ["2027-01-19", "09:00", "17:00", "ひろむ", "上野"],
  ["2027-01-19", "09:00", "17:00", "せいや", "上野"],
  ["2027-01-19", "09:00", "17:00", "りょう", "桜木町"],
  ["2027-01-19", "09:00", "17:00", "ゆうと", "新宿"],
  ["2027-01-19", "09:00", "17:00", "たけはる", "桜木町"],

  ["2027-01-21", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-21", "16:00", "22:00", "りょう", "新宿"],
  ["2027-01-21", "11:00", "20:00", "ひろむ", "上野"],
  ["2027-01-21", "10:00", "19:00", "たけはる", "桜木町"],

  ["2027-01-22", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-22", "12:00", "22:00", "りょう", "新宿"],
  ["2027-01-22", "09:00", "13:00", "ひろむ", "上野"],
  ["2027-01-22", "16:00", "22:00", "ひろむ", "上野"],
  ["2027-01-22", "10:00", "19:00", "たけはる", "桜木町"],

  ["2027-01-23", "09:00", "18:00", "せいや", "上野"],
  ["2027-01-23", "13:00", "18:00", "ひろむ", "新宿"],
  ["2027-01-23", "10:00", "18:00", "たけはる", "桜木町"],

  ["2027-01-24", "10:00", "15:00", "ゆうと", "恵比寿"],
  ["2027-01-24", "09:00", "17:00", "ひろむ", "上野"],
  ["2027-01-24", "10:00", "17:00", "りょう", "新宿"],
  ["2027-01-24", "09:00", "18:00", "たけはる", "桜木町"],

  ["2027-01-25", "09:00", "22:00", "ゆうと", "新宿"],
  ["2027-01-25", "09:00", "13:00", "せいや", "上野"],
  ["2027-01-25", "16:00", "22:00", "せいや", "上野"],
  ["2027-01-25", "10:00", "19:00", "たけはる", "桜木町"],

  ["2027-01-26", "09:00", "22:00", "ゆうと", "新宿"],
  ["2027-01-26", "13:00", "22:00", "せいや", "上野"],
  ["2027-01-26", "10:00", "21:00", "りょう", "桜木町"],

  ["2027-01-27", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-27", "09:00", "13:00", "ひろむ", "上野"],
  ["2027-01-27", "16:00", "22:00", "ひろむ", "上野"],
  ["2027-01-27", "12:00", "22:00", "りょう", "新宿"],
  ["2027-01-27", "10:00", "19:00", "たけはる", "桜木町"],

  ["2027-01-28", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-28", "12:00", "22:00", "りょう", "新宿"],
  ["2027-01-28", "11:00", "19:00", "ひろむ", "上野"],
  ["2027-01-28", "09:00", "18:00", "たけはる", "桜木町"],

  ["2027-01-29", "17:00", "22:00", "ゆうと", "恵比寿"],
  ["2027-01-29", "16:00", "22:00", "りょう", "新宿"],
  ["2027-01-29", "09:00", "13:00", "ひろむ", "上野"],
  ["2027-01-29", "16:00", "22:00", "ひろむ", "上野"],
  ["2027-01-29", "09:00", "18:00", "たけはる", "桜木町"],

  ["2027-01-30", "09:00", "18:00", "せいや", "上野"],
  ["2027-01-30", "13:00", "18:00", "ひろむ", "新宿"],
  ["2027-01-30", "09:00", "18:00", "たけはる", "桜木町"],

  ["2027-01-31", "10:00", "15:00", "ゆうと", "恵比寿"],
  ["2027-01-31", "09:00", "17:00", "ひろむ", "上野"],
  ["2027-01-31", "10:00", "17:00", "りょう", "桜木町"],
];

function mins(hhmm) {
  const [h, m] = String(hhmm).slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

function hours(start, end) {
  return (mins(end) - mins(start)) / 60;
}

function ymd(day) {
  return `${MONTH}-${String(day).padStart(2, "0")}`;
}

function weekday(date) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function breakCovers(start, end, breakStart, breakEnd) {
  return mins(start) <= mins(breakStart) && mins(end) >= mins(breakEnd);
}

function hhmmss(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
}

function bookableSlotStarts(start, end) {
  const slots = [];
  const first = Math.ceil(mins(start) / 30) * 30;
  for (let t = first; t + 30 <= mins(end); t += 30) slots.push(t);
  return slots;
}

function centerBreak(slots) {
  if (slots.length === 0) return null;
  const t = slots[Math.floor(slots.length / 2)];
  return { start: hhmmss(t), end: hhmmss(t + 30) };
}

function centeredSegmentBreaks(start, end) {
  const slots = bookableSlotStarts(start, end);
  if (slots.length === 0) return [];
  if (mins(start) >= 16 * 60) {
    const one = centerBreak(slots);
    return one ? [one] : [];
  }
  if (mins(end) > 16 * 60 && slots.length >= 2) {
    const mid = Math.floor(slots.length / 2);
    return [centerBreak(slots.slice(0, mid)), centerBreak(slots.slice(mid))].filter(Boolean);
  }
  const one = centerBreak(slots);
  return one ? [one] : [];
}

function twoCenteredBreaks(start, end) {
  const slots = bookableSlotStarts(start, end);
  if (slots.length < 2) return [];
  const mid = Math.floor(slots.length / 2);
  return [centerBreak(slots.slice(0, mid)), centerBreak(slots.slice(mid))].filter(Boolean);
}

function isTenToOne(start, end) {
  return start === "10:00" && end === "13:00";
}

function breaksForShift(trainerName, start, end, party) {
  if (party) return [];
  if (trainerName === "ひろむ") {
    if (isTenToOne(start, end)) return [{ start: "11:30:00", end: "12:00:00" }];
    const breaks = [];
    if (breakCovers(start, end, "12:30", "13:00")) breaks.push({ start: "12:30:00", end: "13:00:00" });
    if (breakCovers(start, end, "20:00", "20:30")) breaks.push({ start: "20:00:00", end: "20:30:00" });
    return breaks;
  }
  if (trainerName === "ゆうと" || trainerName === "たけはる") {
    if (hours(start, end) < 7) return [];
    return twoCenteredBreaks(start, end);
  }
  if (trainerName === "せいや" || trainerName === "りょう") return centeredSegmentBreaks(start, end);
  return [];
}

function rowsFromShifts() {
  return SHIFTS.map(([shift_date, start, end, trainer_name, store_name]) => {
    const party = shift_date === PARTY_DATE;
    const breaks = breaksForShift(trainer_name, start, end, party);
    return {
      shift_date,
      start_local: `${start}:00`,
      end_local: `${end}:00`,
      trainer_name,
      store_name,
      breaks,
      break_minutes: breaks.reduce((sum, b) => sum + (mins(b.end) - mins(b.start)), 0),
      party,
    };
  });
}

function countSlots(rows) {
  const by = new Map();
  for (const r of rows) {
    if (r.party) continue;
    const k = `${r.store_name}|${r.shift_date}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r);
  }
  const per = {};
  let total = 0;
  for (const [k, dayRows] of by) {
    const store = k.split("|")[0];
    let day = 0;
    for (let t = 9 * 60; t < 22 * 60; t += 30) {
      let cap = 0;
      for (const r of dayRows) {
        const s = mins(r.start_local);
        const e = mins(r.end_local);
        const onBreak = (r.breaks ?? []).some((b) => t < mins(b.end) && t + 30 > mins(b.start));
        if (s <= t && t + 30 <= e && !onBreak) cap += 1;
      }
      if (store !== "上野") cap = cap > 0 ? 1 : 0;
      day += cap;
    }
    per[store] = (per[store] ?? 0) + day;
    total += day;
  }
  for (const store of STORE_NAMES) per[store] = per[store] ?? 0;
  return { total, per };
}

function breakHoursOf(row) {
  return (row.break_minutes ?? 0) / 60;
}

/**
 * 勤務時間。
 * 業務委託: 休憩を含め、同じ日に中抜けがあれば実時間は足さず1時間だけ足す。
 * 社員: 休憩を外し、同じ日に中抜けがあれば1時間だけ足す。
 * 新年会は8時間。
 */
function countedDayHours(name, segs) {
  if (segs[0].shift_date === PARTY_DATE) return 8;
  const raw = segs.reduce((sum, r) => sum + hours(r.start_local, r.end_local), 0);
  const breaks = EMPLOYEES.has(name) ? segs.reduce((sum, r) => sum + breakHoursOf(r), 0) : 0;
  const gap = segs.length >= 2 ? 1 : 0;
  return raw - breaks + gap;
}

function payDayHours(segs) {
  if (segs[0].shift_date === PARTY_DATE) return 8;
  return segs.reduce((sum, r) => sum + hours(r.start_local, r.end_local), 0);
}

function payrollBonusDays(segs) {
  if (segs[0].shift_date === PARTY_DATE || segs.length < 2) return 0;
  const sorted = segs.slice().sort((a, b) => mins(a.start_local) - mins(b.start_local));
  for (let i = 0; i + 1 < sorted.length; i++) {
    if (mins(sorted[i + 1].start_local) - mins(sorted[i].end_local) >= 180) return 1;
  }
  return 0;
}

function estimatePayroll(rows) {
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.trainer_name)) by.set(r.trainer_name, []);
    by.get(r.trainer_name).push(r);
  }
  function stats(name) {
    const list = by.get(name) ?? [];
    const byDay = new Map();
    for (const r of list) {
      if (!byDay.has(r.shift_date)) byDay.set(r.shift_date, []);
      byDay.get(r.shift_date).push(r);
    }
    let counted = 0;
    let payHours = 0;
    let bonusDays = 0;
    const countedByStore = {};
    for (const segs of byDay.values()) {
      const dayCounted = countedDayHours(name, segs);
      counted += dayCounted;
      payHours += payDayHours(segs);
      bonusDays += payrollBonusDays(segs);
      const rawByStore = {};
      for (const r of segs) {
        const h = r.shift_date === PARTY_DATE ? 8 : hours(r.start_local, r.end_local);
        rawByStore[r.store_name] = (rawByStore[r.store_name] ?? 0) + h;
      }
      const dayRaw = Object.values(rawByStore).reduce((sum, n) => sum + n, 0);
      for (const [store, h] of Object.entries(rawByStore)) {
        countedByStore[store] = (countedByStore[store] ?? 0) + dayCounted * (h / dayRaw);
      }
    }
    const storeDays = [...byDay.keys()].filter((date) => date !== PARTY_DATE).length;
    return {
      days: byDay.size,
      storeDays,
      party: byDay.has(PARTY_DATE),
      hours: Math.round(counted * 10) / 10,
      payHours: Math.round(payHours * 10) / 10,
      bonusDays,
      countedByStore,
    };
  }
  const ryo = stats("りょう");
  const hiromu = stats("ひろむ");
  const seiya = stats("せいや");
  const yuto = stats("ゆうと");
  const take = stats("たけはる");
  const ryoShinjukuDays = new Set(
    (by.get("りょう") ?? []).filter((r) => r.store_name === "新宿" && !r.party).map((r) => r.shift_date),
  ).size;
  const seiyaStoreDays = seiya.storeDays;
  const money = {
    ゆうと: 280_000 + 13_120,
    たけはる: 260_000 + 15_388,
    りょう: Math.round(ryo.payHours * 1500) + ryo.bonusDays * 1500 + ryoShinjukuDays * 900,
    ひろむ: Math.round(hiromu.payHours * 1500) + hiromu.bonusDays * 1500 + 18_030,
    せいや: Math.round(seiya.payHours * 1400) + seiya.bonusDays * 1400 + seiyaStoreDays * 880,
  };
  const ryoBase = money["りょう"] - ryoShinjukuDays * 900;
  const seiyaBase = money["せいや"] - seiyaStoreDays * 880;
  const monthlyForAlloc = {
    ゆうと: money["ゆうと"],
    たけはる: money["たけはる"],
    りょう: ryoBase,
    ひろむ: money["ひろむ"],
    せいや: seiyaBase,
  };
  const trainers = { ゆうと: yuto, たけはる: take, りょう: ryo, ひろむ: hiromu, せいや: seiya };
  const storePay = { 恵比寿: 0, 上野: 0, 新宿: 0, 桜木町: 0 };
  for (const [name, monthly] of Object.entries(monthlyForAlloc)) {
    const byStore = trainers[name].countedByStore;
    const totalH = Object.values(byStore).reduce((sum, n) => sum + n, 0);
    if (totalH <= 0) continue;
    for (const [store, h] of Object.entries(byStore)) {
      storePay[store] += monthly * (h / totalH);
    }
  }
  storePay["新宿"] += ryoShinjukuDays * 900;
  storePay["上野"] += seiyaStoreDays * 880;
  for (const store of STORE_NAMES) storePay[store] = Math.round(storePay[store]);
  const total = Object.values(money).reduce((sum, n) => sum + n, 0);
  return { trainers, money, total, ryoShinjukuDays, ryoBase, storePay };
}

function overlaps(a, b) {
  return mins(a.start_local) < mins(b.end_local) && mins(a.end_local) > mins(b.start_local);
}

function validate(rows) {
  const errors = [];
  const byTrainerDay = new Map();
  for (const r of rows) {
    const k = `${r.trainer_name}|${r.shift_date}`;
    if (!byTrainerDay.has(k)) byTrainerDay.set(k, []);
    byTrainerDay.get(k).push(r);
    if (r.trainer_name === "たけはる" && r.store_name !== "桜木町" && !(r.shift_date === ymd(10) && r.store_name === "上野")) {
      errors.push(`たけはるが桜木町以外です: ${r.shift_date} ${r.store_name}`);
    }
    if (["こうへい", "あいと", "だいき"].includes(r.trainer_name)) {
      errors.push(`希望がない人を入れています: ${r.trainer_name}`);
    }
    if (CLOSED_DAYS.has(Number(r.shift_date.slice(8)))) {
      errors.push(`店休日に勤務があります: ${r.shift_date}`);
    }
    if (r.store_name === "恵比寿" && weekday(r.shift_date) === 6) {
      errors.push(`恵比寿の土曜に勤務があります: ${r.shift_date}`);
    }
    if (r.party && !["ひろむ", "せいや", "りょう", "ゆうと", "たけはる"].includes(r.trainer_name)) {
      errors.push(`新年会に想定外の人がいます: ${r.trainer_name}`);
    }
  }

  for (const [k, list] of byTrainerDay) {
    const sorted = list.slice().sort((a, b) => mins(a.start_local) - mins(b.start_local));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        if (overlaps(sorted[i], sorted[j])) errors.push(`同一トレーナーが重なっています: ${k}`);
      }
    }
    for (let i = 0; i + 1 < sorted.length; i++) {
      if (sorted[i].store_name !== sorted[i + 1].store_name) {
        const gap = mins(sorted[i + 1].start_local) - mins(sorted[i].end_local);
        if (gap < 180) errors.push(`店舗間が3時間未満です: ${k} ${gap}分`);
      }
    }
  }

  const byStoreDay = new Map();
  for (const r of rows) {
    if (r.party) continue;
    const k = `${r.store_name}|${r.shift_date}`;
    if (!byStoreDay.has(k)) byStoreDay.set(k, []);
    byStoreDay.get(k).push(r);
  }
  for (const [k, list] of byStoreDay) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (k !== "上野|2027-01-10" && list[i].trainer_name !== list[j].trainer_name && overlaps(list[i], list[j])) {
          errors.push(`同時2人です: ${k}`);
        }
      }
    }
  }

  for (const r of rows) {
    if (r.party) continue;
    if (r.trainer_name === "せいや" || r.trainer_name === "りょう") {
      const startMin = mins(r.start_local);
      const endMin = mins(r.end_local);
      const expected = startMin < 16 * 60 && endMin > 16 * 60 ? 2 : 1;
      if ((r.breaks ?? []).length !== expected) {
        errors.push(`${r.trainer_name}の休憩回数が${expected}ではありません: ${r.shift_date} ${r.start_local} ${(r.breaks ?? []).length}`);
      }
    }
    if (r.trainer_name === "ゆうと" || r.trainer_name === "たけはる") {
      const expected = hours(r.start_local, r.end_local) >= 7 ? 2 : 0;
      if ((r.breaks ?? []).length !== expected) {
        errors.push(`${r.trainer_name}の休憩回数が${expected}ではありません: ${r.shift_date} ${r.start_local} ${(r.breaks ?? []).length}`);
      }
    }
  }

  const seiyaKey = (date, start, end) => `${date}|${start}|${end}`;
  const expectedSeiya = new Set(SEIYA_SHIFTS.map(([date, start, end]) => seiyaKey(date, start, end)));
  const actualSeiya = rows.filter((r) => r.trainer_name === "せいや" && !r.party);
  if (actualSeiya.length !== expectedSeiya.size) errors.push(`せいやの店舗勤務件数が違います: ${actualSeiya.length}`);
  for (const r of actualSeiya) {
    const key = seiyaKey(r.shift_date, r.start_local.slice(0, 5), r.end_local.slice(0, 5));
    if (!expectedSeiya.has(key) || r.store_name !== "上野") errors.push(`せいやの希望と違います: ${key} ${r.store_name}`);
  }
  const seiyaParty = rows.filter((r) => r.trainer_name === "せいや" && r.party);
  if (
    seiyaParty.length !== 1 ||
    seiyaParty[0].store_name !== "上野" ||
    seiyaParty[0].start_local.slice(0, 5) !== "09:00" ||
    seiyaParty[0].end_local.slice(0, 5) !== "17:00"
  ) {
    errors.push("せいやの新年会が上野09:00–17:00ではありません");
  }

  const off = (name, days) => {
    for (const day of days) {
      if (rows.some((r) => r.shift_date === ymd(day) && r.trainer_name === name)) errors.push(`${name}の休みです: ${ymd(day)}`);
    }
  };
  off("ひろむ", [1, 2, 3, 4, 20]);
  off("りょう", [1, 2, 3, 10, 14, 18, 20, 23, 25, 30]);
  off("たけはる", [1, 2, 3, 12, 13, 14, 20]);
  off("ゆうと", [1, 2, 3, 20]);
  off("せいや", [1, 2, 3, 20]);

  const hiromu16 = rows.filter((r) => r.shift_date === ymd(16) && r.trainer_name === "ひろむ");
  if (
    hiromu16.length !== 1 ||
    hiromu16[0].store_name !== "新宿" ||
    hiromu16[0].start_local.slice(0, 5) !== "09:00" ||
    hiromu16[0].end_local.slice(0, 5) !== "15:00"
  ) {
    errors.push("ひろむの1/16は新宿09:00–15:00ではありません");
  }
  const ryo4 = rows.filter((r) => r.shift_date === ymd(4) && r.trainer_name === "りょう");
  if (ryo4.length !== 1 || ryo4[0].store_name !== "新宿" || ryo4[0].start_local.slice(0, 5) !== "09:00" || ryo4[0].end_local.slice(0, 5) !== "22:00") {
    errors.push("りょうの1/4は新宿09:00–22:00ではありません");
  }
  const ryo13 = rows.filter((r) => r.shift_date === ymd(13) && r.trainer_name === "りょう");
  if (ryo13.length !== 1 || ryo13[0].start_local.slice(0, 5) !== "09:00" || ryo13[0].end_local.slice(0, 5) !== "16:00") {
    errors.push("りょうの1/13は09:00–16:00ではありません");
  }
  const take4 = rows.filter((r) => r.shift_date === ymd(4) && r.trainer_name === "たけはる");
  if (take4.length !== 1 || take4[0].start_local.slice(0, 5) !== "16:00" || take4[0].end_local.slice(0, 5) !== "22:00") {
    errors.push("たけはるの1/4は16:00–22:00ではありません");
  }
  const take16 = rows.filter((r) => r.shift_date === ymd(16) && r.trainer_name === "たけはる");
  if (take16.length !== 1 || take16[0].start_local.slice(0, 5) !== "09:00" || take16[0].end_local.slice(0, 5) !== "16:00") {
    errors.push("たけはるの1/16は09:00–16:00ではありません");
  }

  for (const r of rows) {
    if (r.trainer_name !== "りょう" || r.party) continue;
    if (mins(r.end_local) > 22 * 60) errors.push(`りょうが22時を超えています: ${r.shift_date}`);
    if (r.store_name === "桜木町" && mins(r.end_local) > 21 * 60 + 30) {
      errors.push(`りょうの桜木町が21:30を超えています: ${r.shift_date}`);
    }
    if (weekday(r.shift_date) === 0 && mins(r.end_local) > 17 * 60) {
      errors.push(`りょうの日曜が17時を超えています: ${r.shift_date}`);
    }
  }

  const takeDays = [...new Set(rows.filter((r) => r.trainer_name === "たけはる").map((r) => r.shift_date))].sort();
  for (let i = 1; i < takeDays.length; i++) {
    const prev = takeDays[i - 1];
    const cur = takeDays[i];
    const prevEnd = Math.max(...rows.filter((r) => r.trainer_name === "たけはる" && r.shift_date === prev).map((r) => mins(r.end_local)));
    const curStart = Math.min(...rows.filter((r) => r.trainer_name === "たけはる" && r.shift_date === cur).map((r) => mins(r.start_local)));
    const gapDays = (new Date(`${cur}T00:00:00Z`) - new Date(`${prev}T00:00:00Z`)) / 86400000;
    if (gapDays === 1 && prevEnd >= 22 * 60 && curStart < 10 * 60) {
      errors.push(`たけはるの翌日が10時より前です: ${prev} → ${cur}`);
    }
  }

  const hiromuDays = [...new Set(rows.filter((r) => r.trainer_name === "ひろむ" && !r.party).map((r) => r.shift_date))].sort();
  for (let i = 1; i < hiromuDays.length; i++) {
    const prev = hiromuDays[i - 1];
    const cur = hiromuDays[i];
    const prevStores = new Set(rows.filter((r) => r.trainer_name === "ひろむ" && r.shift_date === prev).map((r) => r.store_name));
    const curRows = rows.filter((r) => r.trainer_name === "ひろむ" && r.shift_date === cur);
    const curStores = new Set(curRows.map((r) => r.store_name));
    const changed = [...curStores].some((store) => !prevStores.has(store));
    if (!changed) continue;
    if ([10, 14, 16, 17, 24, 31].includes(Number(cur.slice(8)))) continue;
    const start = Math.min(...curRows.map((r) => mins(r.start_local)));
    if (start < 12 * 60) errors.push(`ひろむの店舗変更日が遅れていません: ${cur}`);
  }

  const weekOf = (date) => {
    const [y, m, d] = date.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() - ((dt.getUTCDay() + 6) % 7));
    return dt.toISOString().slice(0, 10);
  };
  for (const name of ["ひろむ", "ゆうと", "たけはる"]) {
    const weeks = new Map();
    for (const r of rows) {
      if (r.trainer_name !== name) continue;
      if (!weeks.has(weekOf(r.shift_date))) weeks.set(weekOf(r.shift_date), new Set());
      weeks.get(weekOf(r.shift_date)).add(r.shift_date);
    }
    let overWeeks = 0;
    for (const [week, days] of weeks) {
      const limit = name === "ゆうと" || name === "たけはる" ? 6 : 5;
      if (days.size > limit) errors.push(`${name}が週${limit}日を超えています: ${week} ${days.size}日`);
      if (name === "たけはる" && days.size > 5) overWeeks += 1;
    }
    if (name === "たけはる" && overWeeks !== 1) {
      errors.push(`たけはるの週5日超えは1週だけです: ${overWeeks}週`);
    }
  }

  const takeDates = [...new Set(rows.filter((r) => r.trainer_name === "たけはる").map((r) => r.shift_date))].sort();
  if (takeDates.length !== 20) errors.push(`たけはるの勤務日が20日ではありません: ${takeDates.length}`);
  let takeStreak = 1;
  let takeMaxStreak = takeDates.length ? 1 : 0;
  for (let i = 1; i < takeDates.length; i++) {
    const gap = (new Date(`${takeDates[i]}T00:00:00Z`) - new Date(`${takeDates[i - 1]}T00:00:00Z`)) / 86400000;
    takeStreak = gap === 1 ? takeStreak + 1 : 1;
    takeMaxStreak = Math.max(takeMaxStreak, takeStreak);
  }
  if (takeMaxStreak >= 6) errors.push(`たけはるが6連勤以上です: ${takeMaxStreak}日`);

  for (let day = 1; day <= 31; day++) {
    const date = ymd(day);
    const dow = weekday(date);
    if (dow === 0 || dow === 6 || CLOSED_DAYS.has(day) || day === 19) continue;
    const night = rows.some(
      (r) => !r.party && r.shift_date === date && r.store_name === "新宿" && mins(r.start_local) <= 17 * 60 && mins(r.end_local) >= 21 * 60 + 30,
    );
    if (!night) errors.push(`平日の新宿の夜がありません: ${date}`);
    if (dow === 5) {
      const uenoOpen = rows.some((r) => r.shift_date === date && r.store_name === "上野" && !r.party);
      const fri = rows.some(
        (r) => r.shift_date === date && r.store_name === "上野" && mins(r.start_local) <= 17 * 60 && mins(r.end_local) >= 18 * 60,
      );
      if (uenoOpen && !fri) errors.push(`金曜の上野17時がありません: ${date}`);
    }
  }

  const partyNames = new Set(rows.filter((r) => r.party).map((r) => r.trainer_name));
  for (const name of ["ひろむ", "せいや", "りょう", "ゆうと", "たけはる"]) {
    if (!partyNames.has(name)) errors.push(`新年会に${name}がいません`);
  }

  if (errors.length) throw new Error(errors.join("\n"));
}

function calendar(rows) {
  const wd = "日月火水木金土";
  const by = new Map();
  for (const r of rows) {
    if (!by.has(r.shift_date)) by.set(r.shift_date, []);
    const tag = r.party ? "（新年会・店休）" : "";
    by.get(r.shift_date).push(`${r.store_name} ${r.trainer_name} ${r.start_local.slice(0, 5)}–${r.end_local.slice(0, 5)}${tag}`);
  }
  const lines = [];
  for (let day = 1; day <= 31; day++) {
    const date = ymd(day);
    const items = by.get(date) ?? ["休み"];
    const grouped = new Map();
    for (const item of items) {
      if (item === "休み") continue;
      const [store, ...rest] = item.split(" ");
      if (!grouped.has(store)) grouped.set(store, []);
      grouped.get(store).push(rest.join(" "));
    }
    const text = grouped.size
      ? [...grouped.entries()].map(([store, people]) => `${store} ${people.join("、")}`).join(" / ")
      : "休み";
    lines.push(`${date}(${wd[weekday(date)]}) ${text}`);
  }
  return lines;
}

async function countJanuaryReservations(supabase, storeIds, fetchAllChecked) {
  const { count, fetched } = await fetchAllChecked(
    supabase,
    "reservations",
    "id",
    (q) =>
      q
        .in("store_id", storeIds)
        .gte("start_at", MONTH_START_ISO)
        .lt("start_at", NEXT_MONTH_START)
        .neq("status", "cancelled"),
    "reservations.2027-01.tokyo",
  );
  return { count, fetched };
}

function assertPlan(rows) {
  const slots = countSlots(rows);
  const pay = estimatePayroll(rows);
  if (pay.total > LABOR_CAP_YEN) throw new Error(`人件費合計が上限を超えています: ${pay.total}`);
  for (const store of STORE_NAMES) {
    if (store !== "恵比寿" && store !== "新宿" && pay.storePay[store] > STORE_CAPS[store]) {
      throw new Error(`${store}の人件費が上限を超えています: ${pay.storePay[store]} > ${STORE_CAPS[store]}`);
    }
  }
  if (pay.trainers["ゆうと"].hours > 179) throw new Error(`ゆうとが179時間を超えています: ${pay.trainers["ゆうと"].hours}`);
  if (pay.trainers["たけはる"].hours > 179) throw new Error(`たけはるが179時間を超えています: ${pay.trainers["たけはる"].hours}`);
  if (pay.trainers["ゆうと"].hours < 160) throw new Error(`ゆうとが160時間未満です: ${pay.trainers["ゆうと"].hours}`);
  if (pay.trainers["たけはる"].hours !== 159) throw new Error(`たけはるが159時間ではありません: ${pay.trainers["たけはる"].hours}`);
  if (pay.trainers["たけはる"].days !== 20) throw new Error(`たけはるの勤務日が20日ではありません: ${pay.trainers["たけはる"].days}`);
  if (pay.ryoBase > 280_000) throw new Error(`りょうの交通費除きが28万を超えています: ${pay.ryoBase}`);
  for (const day of CLOSED_DAYS) {
    if (rows.some((r) => r.shift_date === ymd(day))) throw new Error(`店休日に勤務があります: ${ymd(day)}`);
  }
  if (rows.some((r) => r.party && r.shift_date !== PARTY_DATE)) throw new Error("新年会以外に公開除外があります");
  return { slots, pay };
}

export async function applyJanuaryTokyoShifts(supabase) {
  const rows = rowsFromShifts();
  validate(rows);
  assertPlan(rows);
  const { fetchAllChecked } = await import("./lib/supabaseFetchAll.mjs");
  const storesResult = await fetchAllChecked(supabase, "stores", "id, name", (q) => q.in("name", STORE_NAMES), "stores.tokyo");
  const storeIdByName = new Map(storesResult.rows.map((s) => [s.name, s.id]));
  for (const name of STORE_NAMES) {
    if (!storeIdByName.get(name)) throw new Error(`店舗がありません: ${name}`);
  }
  const storeIds = STORE_NAMES.map((name) => storeIdByName.get(name));
  const reservations = await countJanuaryReservations(supabase, storeIds, fetchAllChecked);
  if (reservations.count !== 0) {
    throw new Error(`1月の東京4店舗に予約が${reservations.count}件あります。--apply を中止しました。`);
  }
  const trainerNames = [...new Set(rows.map((r) => r.trainer_name))];
  const trainersResult = await fetchAllChecked(
    supabase,
    "trainers",
    "id, display_name",
    (q) => q.in("display_name", trainerNames),
    "trainers.jan",
  );
  const trainerIdByName = new Map(trainersResult.rows.map((t) => [t.display_name, t.id]));
  for (const name of trainerNames) {
    if (!trainerIdByName.get(name)) throw new Error(`トレーナーがありません: ${name}`);
  }
  const existing = await fetchAllChecked(
    supabase,
    "trainer_shifts",
    "id",
    (q) => q.in("store_id", storeIds).gte("shift_date", MONTH_START).lte("shift_date", MONTH_END),
    "trainer_shifts.2027-01.tokyo",
  );
  const payload = rows.map((r) => ({
    trainer_id: trainerIdByName.get(r.trainer_name),
    store_id: storeIdByName.get(r.store_name),
    shift_date: r.shift_date,
    start_local: r.start_local,
    end_local: r.end_local,
    break_minutes: r.break_minutes,
    status: shiftStatusForApply(),
    is_break: false,
  }));
  const ids = existing.rows.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supabase.from("trainer_shifts").delete().in("id", ids.slice(i, i + 200));
    if (error) throw error;
  }
  const inserted = [];
  for (let i = 0; i < payload.length; i += 200) {
    const { data, error } = await supabase.from("trainer_shifts").insert(payload.slice(i, i + 200)).select("id, trainer_id, store_id, shift_date, start_local, end_local");
    if (error) throw error;
    inserted.push(...(data ?? []));
  }
  const breakRows = [];
  for (const insertedRow of inserted) {
    const src = rows.find(
      (r) =>
        trainerIdByName.get(r.trainer_name) === insertedRow.trainer_id &&
        storeIdByName.get(r.store_name) === insertedRow.store_id &&
        r.shift_date === insertedRow.shift_date &&
        mins(r.start_local) === mins(insertedRow.start_local) &&
        mins(r.end_local) === mins(insertedRow.end_local),
    );
    for (const b of src?.breaks ?? []) breakRows.push({ shift_id: insertedRow.id, start_time: b.start, end_time: b.end });
  }
  for (let i = 0; i < breakRows.length; i += 200) {
    const { error } = await supabase.from("trainer_shift_breaks").insert(breakRows.slice(i, i + 200));
    if (error) throw error;
  }
  return { applied: true, shiftStatus: shiftStatusForApply(), deleted: ids.length, inserted: inserted.length, breaks: breakRows.length, januaryReservations: reservations.count };
}

async function main() {
  const apply = process.argv.includes("--apply");
  const dryRun = !apply || process.argv.includes("--dry-run");
  const rows = rowsFromShifts();
  validate(rows);
  const { slots, pay } = assertPlan(rows);
  const storeDiff = Object.fromEntries(STORE_NAMES.map((store) => [store, STORE_CAPS[store] - pay.storePay[store]]));
  const summary = {
    month: MONTH,
    willApply: !dryRun,
    shiftStatus: shiftStatusForApply(),
    stores: STORE_NAMES,
    fukuoka: "変更なし",
    booth: "基本は同時1人。上野の1/10だけ2ブース",
    slots: slots.total,
    slotsByStore: slots.per,
    payrollYen: pay.total,
    payrollCapYen: LABOR_CAP_YEN,
    storePayrollYen: pay.storePay,
    storePayrollCapYen: STORE_CAPS,
    storePayrollDiffYen: storeDiff,
    trainers: pay.trainers,
    money: pay.money,
    ryoPayExcludingTransport: pay.ryoBase,
    hourRules: {
      業務委託: "ひろむ・りょう・せいや。休憩は勤務に含める。中抜けがある日は実時間を足さず1時間だけ加算する",
      社員: "ゆうと・たけはる。休憩は勤務から外す。中抜けがある日は実時間を足さず1時間だけ加算する",
      給与: "時間×時給はシフトの実時間。分割ボーナスは同じ日の間隔が3時間以上のとき時給1時間分。時間カウントとは別",
    },
    calendar: calendar(rows),
  };
  console.log(JSON.stringify(summary, null, 2));
  if (dryRun) return;
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY が未設定です。");
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  console.log(JSON.stringify(await applyJanuaryTokyoShifts(supabase), null, 2));
}

const invokedDirectly = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
