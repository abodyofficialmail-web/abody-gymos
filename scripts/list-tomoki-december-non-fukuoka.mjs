/**
 * 2026年12月に、ともきのシフトが福岡以外になっている日を読む。
 * 書き込みはしない。
 *
 *   node scripts/list-tomoki-december-non-fukuoka.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { fetchAllChecked } from "./lib/supabaseFetchAll.mjs";

const FROM = "2026-12-01";
const TO = "2026-12-31";
const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];

function clock(value) {
  return String(value ?? "").slice(0, 5);
}

function weekday(ymd) {
  const [y, m, d] = ymd.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function isTomoki(name) {
  const text = String(name ?? "").replace(/\s/g, "");
  return text.includes("ともき") || text.includes("トモキ") || /^tomoki$/i.test(text);
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY が未設定です。");

  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const [trainers, stores, shifts, events] = await Promise.all([
    fetchAllChecked(supabase, "trainers", "id, display_name, store_id, is_active", undefined, "trainers"),
    fetchAllChecked(supabase, "stores", "id, name", undefined, "stores"),
    fetchAllChecked(
      supabase,
      "trainer_shifts",
      "id, trainer_id, store_id, shift_date, start_local, end_local, status, is_break",
      (q) => q.gte("shift_date", FROM).lte("shift_date", TO),
      "trainer_shifts.december",
    ),
    fetchAllChecked(
      supabase,
      "trainer_events",
      "id, trainer_id, store_id, event_date, start_local, end_local, title",
      (q) => q.gte("event_date", FROM).lte("event_date", TO),
      "trainer_events.december",
    ),
  ]);

  const storeName = new Map(stores.rows.map((store) => [store.id, store.name]));
  const tomoki = trainers.rows.filter((trainer) => isTomoki(trainer.display_name));
  const tomokiIds = new Set(tomoki.map((trainer) => trainer.id));
  const workShifts = shifts.rows.filter((row) => tomokiIds.has(row.trainer_id) && row.is_break !== true);
  const workEvents = events.rows.filter((row) => tomokiIds.has(row.trainer_id));

  const byDate = new Map();
  for (const row of workShifts) {
    const list = byDate.get(row.shift_date) ?? [];
    list.push({
      store: storeName.get(row.store_id) ?? "不明",
      start: clock(row.start_local),
      end: clock(row.end_local),
      status: row.status,
    });
    byDate.set(row.shift_date, list);
  }

  const nonFukuoka = [...byDate.entries()]
    .filter(([, rows]) => rows.some((row) => row.store !== "福岡"))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, rows]) => ({
      date,
      label: `${date.slice(5).replace("-", "/")}（${weekday(date)}）`,
      rows: rows.sort((a, b) => a.start.localeCompare(b.start) || a.store.localeCompare(b.store, "ja")),
    }));

  const storeCounts = {};
  for (const row of workShifts) {
    const name = storeName.get(row.store_id) ?? "不明";
    storeCounts[name] = (storeCounts[name] ?? 0) + 1;
  }

  console.log(
    JSON.stringify(
      {
        trainers: tomoki.map((trainer) => ({
          name: trainer.display_name,
          homeStore: storeName.get(trainer.store_id) ?? "不明",
          active: trainer.is_active,
        })),
        decemberShiftCount: workShifts.length,
        storeCounts,
        nonFukuokaDays: nonFukuoka,
        nonFukuokaEvents: workEvents
          .filter((row) => (storeName.get(row.store_id) ?? "") !== "福岡")
          .map((row) => ({
            date: row.event_date,
            store: storeName.get(row.store_id) ?? "不明",
            start: clock(row.start_local),
            end: clock(row.end_local),
            title: row.title,
          }))
          .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start)),
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
