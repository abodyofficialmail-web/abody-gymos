/**
 * 1月のゆうと・たけはる・ひろむの1時間候補と、12月の店舗別予約率を読む。
 * 予約・シフトの行は更新しない。会員名は出さない。
 *
 *   node --env-file=.env.local scripts/report-january-trio-meeting-windows.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const TZ = "Asia/Tokyo";
const STORE_NAMES = ["恵比寿", "上野", "新宿", "桜木町"];
const RATE_STORES = ["桜木町", "上野", "新宿"];
const TRAINERS = ["ゆうと", "たけはる", "ひろむ"];
const DEC_START = "2026-12-01";
const DEC_END = "2026-12-31";
const DEC_START_ISO = "2026-12-01T00:00:00+09:00";
const JAN_START_ISO = "2027-01-01T00:00:00+09:00";
const JAN_NEXT_ISO = "2027-02-01T00:00:00+09:00";
const JAN_END = "2027-01-31";
const SLOT = 30;
const HOUR = 60;
const DAY_START = 9 * 60;
const DAY_END = 22 * 60;

function mins(hhmm) {
  const [h, m] = String(hhmm).slice(0, 5).split(":").map(Number);
  return h * 60 + m;
}

function fmt(total) {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function weekdayIndex(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function weekdayLabel(ymd) {
  return "日月火水木金土"[weekdayIndex(ymd)];
}

function jstParts(iso) {
  const text = new Intl.DateTimeFormat("sv-SE", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
  const [date, time] = text.split(" ");
  return { date, minutes: mins(time) };
}

function pct(n, d) {
  if (!d) return null;
  return Math.round((n / d) * 1000) / 10;
}

function covers(shift, t0, t1) {
  return shift.start <= t0 && shift.end >= t1;
}

function overlaps(a0, a1, b0, b1) {
  return a0 < b1 && b0 < a1;
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY が未設定です。");
  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const storesResult = await fetchAllChecked(supabase, "stores", "id, name", (q) => q.in("name", STORE_NAMES), "stores.tokyo");
  const storeNameById = new Map(storesResult.rows.map((s) => [s.id, s.name]));
  const storeIds = storesResult.rows.map((s) => s.id);

  const trainersResult = await fetchAllChecked(
    supabase,
    "trainers",
    "id, display_name",
    (q) => q.in("display_name", TRAINERS),
    "trainers.trio",
  );
  const trainerNameById = new Map(trainersResult.rows.map((t) => [t.id, t.display_name]));

  const decShifts = await fetchAllChecked(
    supabase,
    "trainer_shifts",
    "id, trainer_id, store_id, shift_date, start_local, end_local, status, is_break, breaks:trainer_shift_breaks(start_time,end_time)",
    (q) =>
      q
        .in("store_id", storeIds)
        .gte("shift_date", DEC_START)
        .lte("shift_date", DEC_END)
        .neq("status", "draft")
        .eq("is_break", false),
    "trainer_shifts.2026-12",
  );

  const janShifts = await fetchAllChecked(
    supabase,
    "trainer_shifts",
    "id, trainer_id, store_id, shift_date, start_local, end_local, status, is_break, breaks:trainer_shift_breaks(start_time,end_time)",
    (q) =>
      q
        .in("store_id", storeIds)
        .gte("shift_date", "2027-01-01")
        .lte("shift_date", JAN_END)
        .eq("is_break", false),
    "trainer_shifts.2027-01",
  );

  const decReservations = await fetchAllChecked(
    supabase,
    "reservations",
    "id, store_id, start_at, end_at, status",
    (q) => q.in("store_id", storeIds).gte("start_at", DEC_START_ISO).lt("start_at", JAN_START_ISO).neq("status", "cancelled"),
    "reservations.2026-12",
  );

  const janReservations = await fetchAllChecked(
    supabase,
    "reservations",
    "id, store_id, start_at, end_at, status",
    (q) => q.in("store_id", storeIds).gte("start_at", JAN_START_ISO).lt("start_at", JAN_NEXT_ISO).neq("status", "cancelled"),
    "reservations.2027-01",
  );

  function normalizeShifts(rows) {
    return rows.rows.map((r) => ({
      trainer: trainerNameById.get(r.trainer_id) ?? null,
      store: storeNameById.get(r.store_id) ?? null,
      date: r.shift_date,
      start: mins(r.start_local),
      end: mins(r.end_local),
      status: r.status,
      breaks: (r.breaks ?? []).map((b) => ({ start: mins(b.start_time), end: mins(b.end_time) })),
    }));
  }

  const decemberShifts = normalizeShifts(decShifts).filter((s) => s.store);
  const januaryShifts = normalizeShifts(janShifts).filter((s) => s.store);

  function bookedMap(rows) {
    const map = new Map();
    for (const r of rows.rows) {
      const store = storeNameById.get(r.store_id);
      if (!store) continue;
      const start = jstParts(r.start_at);
      const end = jstParts(r.end_at);
      const endMin = end.date === start.date ? end.minutes : DAY_END;
      const key = `${store}|${start.date}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ start: start.minutes, end: endMin });
    }
    return map;
  }

  const decBooked = bookedMap(decReservations);
  const janBooked = bookedMap(janReservations);

  function openCapacity(shifts, store, date, t) {
    let cap = 0;
    for (const s of shifts) {
      if (s.store !== store || s.date !== date) continue;
      if (!(s.start <= t && t + SLOT <= s.end)) continue;
      if (s.breaks.some((b) => overlaps(t, t + SLOT, b.start, b.end))) continue;
      cap += 1;
    }
    if (store !== "上野" && store !== "桜木町") cap = cap > 0 ? 1 : 0;
    return cap;
  }

  function bookedUnits(booked, store, date, t) {
    const list = booked.get(`${store}|${date}`) ?? [];
    return list.filter((r) => overlaps(t, t + SLOT, r.start, r.end)).length;
  }

  const hourly = {};
  for (const store of RATE_STORES) {
    hourly[store] = {};
    for (let t = DAY_START; t < DAY_END; t += SLOT) {
      let open = 0;
      let booked = 0;
      let days = 0;
      for (let day = 1; day <= 31; day++) {
        const date = `2026-12-${String(day).padStart(2, "0")}`;
        const cap = openCapacity(decemberShifts, store, date, t);
        if (cap <= 0) continue;
        open += cap;
        booked += Math.min(cap, bookedUnits(decBooked, store, date, t));
        days += 1;
      }
      hourly[store][fmt(t)] = { open, booked, days, rate: pct(booked, open) };
    }
  }

  function hourRate(store, startMin) {
    const a = hourly[store]?.[fmt(startMin)];
    const b = hourly[store]?.[fmt(startMin + SLOT)];
    const open = (a?.open ?? 0) + (b?.open ?? 0);
    const booked = (a?.booked ?? 0) + (b?.booked ?? 0);
    return { rate: pct(booked, open), open, booked };
  }

  function janShiftsFor(name, date) {
    return januaryShifts.filter((s) => s.trainer === name && s.date === date);
  }

  function busy(name, date, t0, t1) {
    return janShiftsFor(name, date).some((s) => overlaps(s.start, s.end, t0, t1));
  }

  function workingCover(name, date, t0, t1) {
    const list = janShiftsFor(name, date);
    const hit = list.find((s) => covers(s, t0, t1));
    if (!hit) return null;
    const onBreak = list.some((s) => s.breaks.some((b) => overlaps(t0, t1, b.start, b.end)));
    return { store: hit.store, onBreak, status: hit.status };
  }

  function janHourBooked(store, date, t0) {
    return bookedUnits(janBooked, store, date, t0) + bookedUnits(janBooked, store, date, t0 + SLOT);
  }

  const yutoFreeBothWorking = [];
  const allWorking = [];
  for (let day = 1; day <= 31; day++) {
    const date = `2027-01-${String(day).padStart(2, "0")}`;
    for (let t = DAY_START; t + HOUR <= DAY_END; t += SLOT) {
      const take = workingCover("たけはる", date, t, t + HOUR);
      const hiro = workingCover("ひろむ", date, t, t + HOUR);
      if (!take || !hiro || take.onBreak || hiro.onBreak) continue;
      const takeRate = hourRate(take.store, t);
      const hiroRate = hourRate(hiro.store, t);
      const row = {
        date,
        dow: weekdayLabel(date),
        time: `${fmt(t)}-${fmt(t + HOUR)}`,
        startMin: t,
        through10: day <= 10,
        takeStore: take.store,
        hiroStore: hiro.store,
        takeDecemberRate: takeRate.rate,
        hiroDecemberRate: hiroRate.rate,
        takeJanuaryBooked: janHourBooked(take.store, date, t),
        hiroJanuaryBooked: janHourBooked(hiro.store, date, t),
        yutoEbisuEvening: janShiftsFor("ゆうと", date).some((s) => s.store === "恵比寿" && s.start === 17 * 60),
      };
      if (!busy("ゆうと", date, t, t + HOUR)) yutoFreeBothWorking.push(row);
      const yuto = workingCover("ゆうと", date, t, t + HOUR);
      if (yuto && !yuto.onBreak) {
        allWorking.push({
          ...row,
          yutoStore: yuto.store,
          yutoJanuaryBooked: janHourBooked(yuto.store, date, t),
        });
      }
    }
  }

  const janStatus = {};
  for (const s of januaryShifts) janStatus[s.status] = (janStatus[s.status] ?? 0) + 1;

  const januaryTrioShifts = januaryShifts
    .filter((s) => TRAINERS.includes(s.trainer))
    .map((s) => ({
      date: s.date,
      trainer: s.trainer,
      store: s.store,
      shift: `${fmt(s.start)}-${fmt(s.end)}`,
      status: s.status,
      breaks: s.breaks.map((b) => `${fmt(b.start)}-${fmt(b.end)}`),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.trainer.localeCompare(b.trainer, "ja") || a.shift.localeCompare(b.shift));

  console.log(
    JSON.stringify(
      {
        fetched: {
          stores: { count: storesResult.count, fetched: storesResult.fetched },
          trainers: { count: trainersResult.count, fetched: trainersResult.fetched },
          decemberShifts: { count: decShifts.count, fetched: decShifts.fetched },
          januaryShifts: { count: janShifts.count, fetched: janShifts.fetched },
          decemberReservations: { count: decReservations.count, fetched: decReservations.fetched },
          januaryReservations: { count: janReservations.count, fetched: janReservations.fetched },
        },
        januaryShiftStatus: janStatus,
        januaryTrioShifts,
        note: "主候補は、たけはるとひろむが休憩なしで1時間勤務し、ゆうとがその1時間シフトに入っていない枠。予約率=12月の予約コマ÷開放枠。キャンセル除外。会員名は出さない。",
        decemberHourly: hourly,
        yutoFreeBothWorkingThrough10: yutoFreeBothWorking.filter((r) => r.through10),
        yutoFreeBothWorkingAfter10: yutoFreeBothWorking.filter((r) => !r.through10),
        allWorkingThrough10: allWorking.filter((r) => r.through10),
      },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
