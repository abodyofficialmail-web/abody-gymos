import { DateTime } from "luxon";
import type { SupabaseClient } from "@supabase/supabase-js";
import { openSlotTaskByKey } from "@/lib/openSlotTasks";

const TZ = "Asia/Tokyo";
const STORES = ["恵比寿", "上野", "新宿", "桜木町", "福岡"] as const;
const SINGLE_SLOT = new Set(["新宿"]);
const TEST_CODES = new Set(["EBI020", "UEN055"]);
const PAGE = 1000;

export const TRAINER_SHARE_GOALS = {
  bookingRate: 70,
  karteRate: 93,
  leaveRate: 5,
};

type StoreName = (typeof STORES)[number];

export type ShareWindow = {
  ym: string;
  label: string;
  startYmd: string;
  endYmd: string;
  lastDay: string;
  openingDay: string;
};

export type SharePerson = {
  store: string;
  code: string;
  name: string;
  date: string;
  joined?: string | null;
  months?: number | null;
  minMonths?: number | null;
  salesName?: string | null;
};

export type ShareStore = {
  store: StoreName;
  members: number;
  enrolled: number;
  hiatus: number;
  opening: number;
  joins: number;
  leaves: number;
  joinRate: number | null;
  leaveRate: number | null;
  bookingRate: number | null;
  karteRate: number | null;
  surveyCount: number;
  surveyAvg: number | null;
  joiners: SharePerson[];
  leavers: SharePerson[];
};

export type ShareTrainer = {
  name: string;
  store: string;
  sessions: number;
  openRate: number | null;
  taskRate: number | null;
  tasks: number;
  taskBreakdown: string;
  karteRate: number | null;
  surveyCount: number;
  surveyAvg: number | null;
};

export type ShareSnapshot = {
  label: string;
  from: string;
  to: string;
  members: number;
  enrolled: number;
  hiatus: number;
  opening: number;
  joins: number;
  leaves: number;
  joinRate: number | null;
  leaveRate: number | null;
  bookingRate: number | null;
  karteRate: number | null;
  surveyCount: number;
  surveyAvg: number | null;
  stores: ShareStore[];
  trainers: ShareTrainer[];
};

export type TrainerShareReport = {
  asOf: string;
  current: ShareSnapshot;
  previous: ShareSnapshot;
};

type Row = Record<string, any>;

type WorkShift = Row & { storeName: string; startMin: number; endMin: number };

function ymd(value: unknown): string | null {
  if (!value) return null;
  const s = String(value);
  if (s.includes("T")) {
    const dt = DateTime.fromISO(s, { setZone: true }).setZone(TZ);
    return dt.isValid ? dt.toISODate() : null;
  }
  return s.slice(0, 10);
}

function toMinutes(hhmm: unknown): number {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(hhmm ?? "").trim());
  if (!match) return NaN;
  return Number(match[1]) * 60 + Number(match[2]);
}

function overlaps(a0: number, a1: number, b0: number, b1: number) {
  return a0 < b1 && a1 > b0;
}

function pct(n: number, d: number): number | null {
  if (!d) return null;
  return Math.round((n / d) * 1000) / 10;
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

function isCancelled(status: unknown) {
  const s = String(status ?? "").trim().toLowerCase();
  return s === "cancelled" || s === "canceled";
}

function isTestMember(m: Row) {
  const name = `${m.name ?? ""}${m.display_name ?? ""}`.replace(/\s/g, "");
  if (/テスト/.test(name)) return true;
  return TEST_CODES.has(String(m.member_code ?? ""));
}

function isTestTrainer(name: string) {
  const compact = name.replace(/\s/g, "");
  return /テスト|デモ/.test(compact);
}

function errorMessage(e: unknown) {
  if (!e) return "";
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  const row = e as { message?: string; details?: string };
  return String(row.message ?? row.details ?? e);
}

function isMissingColumn(e: unknown) {
  return /does not exist|schema cache|Could not find|column/i.test(errorMessage(e));
}

/** 27日送信用。対象月の1日から throughDay まで。比較月も同じ日数。 */
export function shareWindow(year: number, month: number, throughDay: number): ShareWindow {
  const start = DateTime.fromObject({ year, month, day: 1 }, { zone: TZ });
  const day = Math.min(throughDay, start.endOf("month").day);
  const last = start.set({ day });
  const end = last.plus({ days: 1 }).startOf("day");
  return {
    ym: start.toFormat("yyyy-MM"),
    label: start.setLocale("ja").toFormat("M月"),
    startYmd: start.toISODate()!,
    endYmd: end.toISODate()!,
    lastDay: last.toISODate()!,
    openingDay: start.minus({ days: 1 }).toISODate()!,
  };
}

async function fetchAllChecked(
  supabase: SupabaseClient,
  table: string,
  select: string,
  apply?: (q: ReturnType<SupabaseClient["from"]>["select"] extends never ? never : any) => any
): Promise<Row[]> {
  let countQuery = supabase.from(table).select(select, { count: "exact", head: true });
  if (apply) countQuery = apply(countQuery);
  const counted = await countQuery;
  if (counted.error) {
    if (errorMessage(counted.error)) throw counted.error;
    // HEAD の失敗は本文が空になる。GET で PostgREST のメッセージを取り直す。
    let probe = supabase.from(table).select(select).limit(1);
    if (apply) probe = apply(probe);
    const probed = await probe;
    throw probed.error ?? counted.error;
  }
  const count = counted.count ?? 0;
  const rows: Row[] = [];
  for (let from = 0; from < count; from += PAGE) {
    let query = supabase.from(table).select(select).range(from, from + PAGE - 1);
    if (apply) query = apply(query);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as Row[]));
  }
  if (rows.length !== count) throw new Error(`${table} count ${count} fetched ${rows.length}`);
  return rows;
}

async function loadOptional(
  supabase: SupabaseClient,
  table: string,
  select: string,
  apply?: (q: any) => any
): Promise<{ rows: Row[]; skipped?: string }> {
  try {
    return { rows: await fetchAllChecked(supabase, table, select, apply) };
  } catch (e) {
    if (!isMissingColumn(e)) throw e;
    return { rows: [], skipped: errorMessage(e) };
  }
}

function inWindow(isoOrYmd: string, month: ShareWindow) {
  const day = isoOrYmd.slice(0, 10);
  return day >= month.startYmd && day < month.endYmd;
}

function joinedYmd(m: Row) {
  return ymd(m.joined_at) || ymd(m.created_at);
}

function onHiatusAt(m: Row, dateYmd: string) {
  const start = ymd(m.hiatus_start_at);
  const end = ymd(m.hiatus_end_at);
  if (!start) return false;
  if (start > dateYmd) return false;
  if (end && dateYmd >= end) return false;
  return true;
}

function isEnrolledAt(m: Row, dateYmd: string) {
  if (isTestMember(m)) return false;
  const joined = joinedYmd(m);
  if (!joined || joined > dateYmd) return false;
  const withdrawn = ymd(m.withdrawn_at);
  if (withdrawn && withdrawn <= dateYmd) return false;
  if (String(m.membership_status ?? "") === "withdrawn" && !withdrawn) return false;
  return true;
}

function isActiveAt(m: Row, dateYmd: string, nowYmd: string) {
  if (!isEnrolledAt(m, dateYmd)) return false;
  if (onHiatusAt(m, dateYmd)) return false;
  if (!ymd(m.hiatus_start_at) && String(m.membership_status ?? "") === "hiatus" && dateYmd >= nowYmd) return false;
  return true;
}

function reservationUnits(startIso: string, endIso: string) {
  const start = DateTime.fromISO(startIso).setZone(TZ);
  const end = DateTime.fromISO(endIso).setZone(TZ);
  if (!start.isValid || !end.isValid || end <= start) return 0;
  return Math.max(1, Math.round(end.diff(start, "minutes").minutes / 30));
}

function consumedNoShow(notes: unknown) {
  return /karte_consumed_cancel=no_show|same_day_cancel=no_show/.test(String(notes ?? ""));
}

function isConsumedNote(note: Row) {
  if (String(note.note_kind ?? "") === "consumed_cancel") return true;
  return String(note.content ?? "").includes("【予約消化】");
}

function num(value: number | null, digits = 1) {
  if (value == null) return "—";
  return digits === 0 ? String(Math.round(value)) : value.toFixed(digits);
}

function signed(current: number | null, previous: number | null, suffix: string) {
  if (current == null || previous == null) return "";
  const diff = round1(current - previous);
  const body = Number.isInteger(diff) ? String(diff) : diff.toFixed(1);
  const shown = diff > 0 ? `+${body}` : body;
  return ` ${shown}${suffix}`;
}

export async function loadTrainerShareReport(
  supabase: SupabaseClient,
  current: ShareWindow,
  previous: ShareWindow,
  now: DateTime
): Promise<TrainerShareReport> {
  const fromYmd = previous.startYmd < current.startYmd ? previous.startYmd : current.startYmd;
  const toYmd = current.lastDay > previous.lastDay ? current.lastDay : previous.lastDay;
  const fromIso = DateTime.fromISO(fromYmd, { zone: TZ }).toISO()!;
  const toIso = DateTime.fromISO(toYmd, { zone: TZ }).plus({ days: 1 }).toISO()!;
  const nowYmd = now.setZone(TZ).toISODate()!;

  const stores = await fetchAllChecked(supabase, "stores", "id, name", (q) => q.order("id"));
  const membersAttempt = await loadOptional(
    supabase,
    "members",
    "id, member_code, name, display_name, store_id, membership_status, joined_at, created_at, withdrawn_at, hiatus_start_at, hiatus_end_at, enrollment_trainer_id, min_commitment_months",
    (q) => q.order("id")
  );
  const members = membersAttempt.skipped
    ? await fetchAllChecked(
        supabase,
        "members",
        "id, member_code, name, display_name, store_id, membership_status, joined_at, created_at, withdrawn_at, hiatus_start_at, hiatus_end_at",
        (q) => q.order("id")
      )
    : membersAttempt.rows;
  const trainers = await fetchAllChecked(supabase, "trainers", "id, display_name, store_id, is_active", (q) =>
    q.order("id")
  );

  const shiftsAttempt = await loadOptional(
    supabase,
    "trainer_shifts",
    "id, trainer_id, store_id, shift_date, start_local, end_local, status, is_break, booking_visibility",
    (q) => q.gte("shift_date", fromYmd).lte("shift_date", toYmd).order("id")
  );
  const shifts = shiftsAttempt.skipped
    ? await fetchAllChecked(
        supabase,
        "trainer_shifts",
        "id, trainer_id, store_id, shift_date, start_local, end_local, status, is_break",
        (q) => q.gte("shift_date", fromYmd).lte("shift_date", toYmd).order("id")
      )
    : shiftsAttempt.rows;

  const reservationsAttempt = await loadOptional(
    supabase,
    "reservations",
    "id, store_id, member_id, trainer_id, start_at, end_at, status, notes, blocks_capacity",
    (q) => q.gte("start_at", fromIso).lt("start_at", toIso).order("id")
  );
  const reservations = reservationsAttempt.skipped
    ? await fetchAllChecked(
        supabase,
        "reservations",
        "id, store_id, member_id, trainer_id, start_at, end_at, status, notes",
        (q) => q.gte("start_at", fromIso).lt("start_at", toIso).order("id")
      )
    : reservationsAttempt.rows;

  const notesAttempt = await loadOptional(
    supabase,
    "client_notes",
    "id, member_id, trainer_id, date, note_kind, content",
    (q) => q.gte("date", fromYmd).lte("date", toYmd).order("id")
  );
  const notes = notesAttempt.skipped
    ? await fetchAllChecked(
        supabase,
        "client_notes",
        "id, member_id, trainer_id, date, content",
        (q) => q.gte("date", fromYmd).lte("date", toYmd).order("id")
      )
    : notesAttempt.rows;

  const surveys = await fetchAllChecked(
    supabase,
    "session_survey_responses",
    "id, trainer_id, store_id, session_date, rating",
    (q) => q.gte("session_date", fromYmd).lte("session_date", toYmd).order("id")
  );
  const tasks = await fetchAllChecked(
    supabase,
    "open_slot_task_reports",
    "id, store_id, slot_start_at, task_key, operator_trainer_id, operator_name",
    (q) => q.gte("slot_start_at", fromIso).lt("slot_start_at", toIso).order("id")
  );
  const breaks = (await loadOptional(supabase, "trainer_shift_breaks", "id, shift_id, start_time, end_time", (q) => q.order("id")))
    .rows;
  const events = (
    await loadOptional(
      supabase,
      "trainer_events",
      "id, trainer_id, event_date, start_local, end_local, block_booking",
      (q) => q.gte("event_date", fromYmd).lte("event_date", toYmd).eq("block_booking", true).order("id")
    )
  ).rows;

  const storeNameById = new Map(stores.map((s) => [String(s.id), String(s.name ?? "")]));
  const trainerById = new Map(trainers.map((t) => [String(t.id), t]));

  const breakByShift = new Map<string, { start: number; end: number }[]>();
  for (const row of breaks) {
    const list = breakByShift.get(String(row.shift_id)) ?? [];
    list.push({ start: toMinutes(row.start_time), end: toMinutes(row.end_time) });
    breakByShift.set(String(row.shift_id), list);
  }
  const eventsByTrainerDate = new Map<string, { start: number; end: number }[]>();
  for (const row of events) {
    const key = `${row.trainer_id}|${row.event_date}`;
    const list = eventsByTrainerDate.get(key) ?? [];
    list.push({ start: toMinutes(row.start_local), end: toMinutes(row.end_local) });
    eventsByTrainerDate.set(key, list);
  }

  const workShifts: WorkShift[] = shifts
    .filter((s) => s.status !== "draft" && !s.is_break && s.booking_visibility !== "invite")
    .map((s) => ({
      ...s,
      storeName: storeNameById.get(String(s.store_id)) ?? "",
      startMin: toMinutes(s.start_local),
      endMin: toMinutes(s.end_local),
    }))
    .filter((s) => s.storeName && Number.isFinite(s.startMin) && Number.isFinite(s.endMin) && s.endMin > s.startMin);

  const shiftsByStoreDate = new Map<string, WorkShift[]>();
  const shiftsByTrainer = new Map<string, WorkShift[]>();
  for (const shift of workShifts) {
    const key = `${shift.store_id}|${shift.shift_date}`;
    const list = shiftsByStoreDate.get(key) ?? [];
    list.push(shift);
    shiftsByStoreDate.set(key, list);
    const trainerList = shiftsByTrainer.get(String(shift.trainer_id)) ?? [];
    trainerList.push(shift);
    shiftsByTrainer.set(String(shift.trainer_id), trainerList);
  }

  const liveReservations = reservations.filter((r) => !isCancelled(r.status) && r.blocks_capacity !== false);
  const notesByMemberDate = new Map<string, (string | null)[]>();
  for (const note of notes) {
    if (isConsumedNote(note)) continue;
    const key = `${note.member_id}|${note.date}`;
    const list = notesByMemberDate.get(key) ?? [];
    list.push(note.trainer_id ? String(note.trainer_id) : null);
    notesByMemberDate.set(key, list);
  }

  function karteSent(memberId: unknown, date: string, trainerId: string | null) {
    const list = notesByMemberDate.get(`${memberId}|${date}`) ?? [];
    if (list.length === 0) return false;
    if (!trainerId) return true;
    return list.some((id) => !id || id === trainerId);
  }

  function attributeTrainer(row: Row): string | null {
    if (row.trainer_id) return String(row.trainer_id);
    const start = DateTime.fromISO(String(row.start_at)).setZone(TZ);
    const end = DateTime.fromISO(String(row.end_at)).setZone(TZ);
    if (!start.isValid || !end.isValid) return null;
    const date = start.toISODate()!;
    const startMin = start.hour * 60 + start.minute;
    let endMin = end.hour * 60 + end.minute;
    if (endMin <= startMin) endMin += 24 * 60;
    const dayShifts = shiftsByStoreDate.get(`${row.store_id}|${date}`) ?? [];
    const ids = new Set<string>();
    for (const shift of dayShifts) {
      if (shift.startMin <= startMin && shift.endMin >= endMin) ids.add(String(shift.trainer_id));
    }
    return ids.size === 1 ? [...ids][0] : null;
  }

  function salesName(member: Row) {
    const id = member.enrollment_trainer_id ? String(member.enrollment_trainer_id) : "";
    if (!id) return null;
    const trainer = trainerById.get(id);
    return trainer ? String(trainer.display_name ?? "") || null : null;
  }

  function build(month: ShareWindow): ShareSnapshot {
    const cutoff = DateTime.fromISO(month.endYmd, { zone: TZ });
    const endActive: Record<string, number> = {};
    const endEnrolled: Record<string, number> = {};
    const endHiatus: Record<string, number> = {};
    const openingActive: Record<string, number> = {};
    for (const name of STORES) {
      endActive[name] = 0;
      endEnrolled[name] = 0;
      endHiatus[name] = 0;
      openingActive[name] = 0;
    }
    const joins: SharePerson[] = [];
    const leaves: SharePerson[] = [];
    for (const member of members) {
      if (isTestMember(member)) continue;
      const store = storeNameById.get(String(member.store_id)) ?? "不明";
      if (isActiveAt(member, month.lastDay, nowYmd) && endActive[store] !== undefined) endActive[store] += 1;
      if (isEnrolledAt(member, month.lastDay) && endEnrolled[store] !== undefined) {
        endEnrolled[store] += 1;
        const undatedHiatus =
          !ymd(member.hiatus_start_at) && String(member.membership_status ?? "") === "hiatus" && month.lastDay >= nowYmd;
        if (onHiatusAt(member, month.lastDay) || undatedHiatus) endHiatus[store] += 1;
      }
      if (isActiveAt(member, month.openingDay, nowYmd) && openingActive[store] !== undefined) openingActive[store] += 1;
      const joined = joinedYmd(member);
      const personName = String(member.display_name || member.name || "");
      if (joined && inWindow(joined, month)) {
        joins.push({
          store,
          code: String(member.member_code ?? ""),
          name: personName,
          date: joined,
          minMonths: member.min_commitment_months == null ? null : Number(member.min_commitment_months),
          salesName: salesName(member),
        });
      }
      const withdrawn = ymd(member.withdrawn_at);
      if (withdrawn && inWindow(withdrawn, month)) {
        const stay =
          joined && DateTime.fromISO(joined).isValid
            ? round1(DateTime.fromISO(withdrawn).diff(DateTime.fromISO(joined), "months").months)
            : null;
        leaves.push({ store, code: String(member.member_code ?? ""), name: personName, date: withdrawn, joined, months: stay });
      }
    }

    const capacity: Record<string, number> = Object.fromEntries(STORES.map((name) => [name, 0]));
    for (const [key, dayShifts] of shiftsByStoreDate) {
      const date = key.split("|")[1];
      if (!inWindow(date, month)) continue;
      const storeName = dayShifts[0]?.storeName ?? "";
      if (!STORES.includes(storeName as StoreName)) continue;
      const starts = new Set<number>();
      for (const shift of dayShifts) {
        for (let t = shift.startMin; t + 30 <= shift.endMin; t += 30) starts.add(t);
      }
      for (const t of starts) {
        const working = new Set<string>();
        for (const shift of dayShifts) {
          if (shift.startMin > t || shift.endMin < t + 30) continue;
          const br = breakByShift.get(String(shift.id)) ?? [];
          if (br.some((b) => overlaps(b.start, b.end, t, t + 30))) continue;
          const ev = eventsByTrainerDate.get(`${shift.trainer_id}|${date}`) ?? [];
          if (ev.some((b) => overlaps(b.start, b.end, t, t + 30))) continue;
          working.add(String(shift.trainer_id));
        }
        const slots = working.size <= 0 ? 0 : SINGLE_SLOT.has(storeName) ? 1 : working.size;
        capacity[storeName] += slots;
      }
    }

    const booked: Record<string, number> = Object.fromEntries(STORES.map((name) => [name, 0]));
    for (const row of liveReservations) {
      const day = DateTime.fromISO(String(row.start_at)).setZone(TZ).toISODate();
      if (!day || !inWindow(day, month)) continue;
      const store = storeNameById.get(String(row.store_id)) ?? "";
      if (booked[store] === undefined) continue;
      booked[store] += reservationUnits(String(row.start_at), String(row.end_at));
    }

    const karteByStore: Record<string, { eligible: number; sent: number }> = Object.fromEntries(
      STORES.map((name) => [name, { eligible: 0, sent: 0 }])
    );
    const surveyByStore: Record<string, { count: number; sum: number }> = Object.fromEntries(
      STORES.map((name) => [name, { count: 0, sum: 0 }])
    );
    for (const row of liveReservations) {
      if (!row.member_id || consumedNoShow(row.notes)) continue;
      const start = DateTime.fromISO(String(row.start_at)).setZone(TZ);
      if (!start.isValid || !inWindow(start.toISODate()!, month) || start >= cutoff) continue;
      const store = storeNameById.get(String(row.store_id)) ?? "";
      if (!karteByStore[store]) continue;
      karteByStore[store].eligible += 1;
      if (karteSent(row.member_id, start.toISODate()!, attributeTrainer(row))) karteByStore[store].sent += 1;
    }
    for (const row of surveys) {
      if (!inWindow(String(row.session_date), month)) continue;
      const store = storeNameById.get(String(row.store_id)) ?? "";
      if (!surveyByStore[store]) continue;
      surveyByStore[store].count += 1;
      surveyByStore[store].sum += Number(row.rating) || 0;
    }

    const trainerSlots = new Map<
      string,
      { capacity: number; open: number; openElapsed: number; sessions: number; byStore: Record<string, number> }
    >();
    function slotBucket(id: string) {
      let row = trainerSlots.get(id);
      if (!row) {
        row = { capacity: 0, open: 0, openElapsed: 0, sessions: 0, byStore: {} };
        trainerSlots.set(id, row);
      }
      return row;
    }
    for (const [trainerId, list] of shiftsByTrainer) {
      const bucket = slotBucket(trainerId);
      for (const shift of list) {
        if (!inWindow(String(shift.shift_date), month)) continue;
        const br = breakByShift.get(String(shift.id)) ?? [];
        const ev = eventsByTrainerDate.get(`${trainerId}|${shift.shift_date}`) ?? [];
        for (let t = shift.startMin; t + 30 <= shift.endMin; t += 30) {
          if (br.some((x) => overlaps(x.start, x.end, t, t + 30))) continue;
          if (ev.some((x) => overlaps(x.start, x.end, t, t + 30))) continue;
          bucket.capacity += 1;
          bucket.byStore[shift.storeName] = (bucket.byStore[shift.storeName] ?? 0) + 1;
          const slotEnd = DateTime.fromISO(String(shift.shift_date), { zone: TZ }).plus({ minutes: t + 30 });
          const filled = liveReservations.some((row) => {
            if (row.store_id !== shift.store_id) return false;
            if (attributeTrainer(row) !== trainerId) return false;
            const rs = DateTime.fromISO(String(row.start_at)).setZone(TZ);
            const re = DateTime.fromISO(String(row.end_at)).setZone(TZ);
            return rs < slotEnd && re > slotEnd.minus({ minutes: 30 });
          });
          if (!filled && slotEnd <= cutoff) bucket.openElapsed += 1;
          if (!filled) bucket.open += 1;
        }
      }
    }

    const karteByTrainer = new Map<string, { eligible: number; sent: number }>();
    const surveyByTrainer = new Map<string, { count: number; sum: number }>();
    const sessionsByTrainer = new Map<string, number>();
    for (const row of liveReservations) {
      if (!row.member_id || consumedNoShow(row.notes)) continue;
      const start = DateTime.fromISO(String(row.start_at)).setZone(TZ);
      if (!start.isValid || !inWindow(start.toISODate()!, month)) continue;
      const trainerId = attributeTrainer(row);
      if (!trainerId) continue;
      sessionsByTrainer.set(trainerId, (sessionsByTrainer.get(trainerId) ?? 0) + 1);
      if (start >= cutoff) continue;
      const cur = karteByTrainer.get(trainerId) ?? { eligible: 0, sent: 0 };
      cur.eligible += 1;
      if (karteSent(row.member_id, start.toISODate()!, trainerId)) cur.sent += 1;
      karteByTrainer.set(trainerId, cur);
    }
    for (const row of surveys) {
      if (!inWindow(String(row.session_date), month) || !row.trainer_id) continue;
      const id = String(row.trainer_id);
      const cur = surveyByTrainer.get(id) ?? { count: 0, sum: 0 };
      cur.count += 1;
      cur.sum += Number(row.rating) || 0;
      surveyByTrainer.set(id, cur);
    }
    const tasksByTrainer = new Map<string, Map<string, number>>();
    for (const row of tasks) {
      const start = DateTime.fromISO(String(row.slot_start_at)).setZone(TZ);
      if (!start.isValid || !inWindow(start.toISODate()!, month)) continue;
      const id = String(row.operator_trainer_id || "");
      if (!id) continue;
      const keys = tasksByTrainer.get(id) ?? new Map<string, number>();
      const key = String(row.task_key ?? "other");
      keys.set(key, (keys.get(key) ?? 0) + 1);
      tasksByTrainer.set(id, keys);
    }

    const storeRows: ShareStore[] = STORES.map((name) => {
      const storeJoins = joins.filter((row) => row.store === name).sort((a, b) => a.date.localeCompare(b.date));
      const storeLeaves = leaves.filter((row) => row.store === name).sort((a, b) => a.date.localeCompare(b.date));
      const opening = openingActive[name] ?? 0;
      const survey = surveyByStore[name];
      return {
        store: name,
        members: endActive[name] ?? 0,
        enrolled: endEnrolled[name] ?? 0,
        hiatus: endHiatus[name] ?? 0,
        opening,
        joins: storeJoins.length,
        leaves: storeLeaves.length,
        joinRate: pct(storeJoins.length, opening),
        leaveRate: pct(storeLeaves.length, opening),
        bookingRate: pct(booked[name] ?? 0, capacity[name] ?? 0),
        karteRate: pct(karteByStore[name].sent, karteByStore[name].eligible),
        surveyCount: survey.count,
        surveyAvg: survey.count ? round1(survey.sum / survey.count) : null,
        joiners: storeJoins,
        leavers: storeLeaves,
      };
    });

    const trainerIds = new Set<string>([
      ...trainerSlots.keys(),
      ...sessionsByTrainer.keys(),
      ...tasksByTrainer.keys(),
      ...surveyByTrainer.keys(),
    ]);
    const trainerRows: ShareTrainer[] = [];
    for (const id of trainerIds) {
      const meta = trainerById.get(id);
      const name = String(meta?.display_name ?? "");
      if (!name || isTestTrainer(name)) continue;
      const slot = trainerSlots.get(id);
      const sessions = sessionsByTrainer.get(id) ?? 0;
      const taskMap = tasksByTrainer.get(id) ?? new Map<string, number>();
      const taskCount = [...taskMap.values()].reduce((sum, n) => sum + n, 0);
      const survey = surveyByTrainer.get(id) ?? { count: 0, sum: 0 };
      const karte = karteByTrainer.get(id) ?? { eligible: 0, sent: 0 };
      if (!slot?.capacity && !sessions && !taskCount && !survey.count) continue;
      const mix = Object.entries(slot?.byStore ?? {}).sort((a, b) => b[1] - a[1]);
      const primary = mix[0]?.[0] && STORES.includes(mix[0][0] as StoreName) ? mix[0][0] : storeNameById.get(String(meta?.store_id)) ?? "不明";
      const taskBreakdown = [...taskMap.entries()]
        .sort((a, b) => b[1] - a[1])
        .map(([key, count]) => `${openSlotTaskByKey(key)?.label ?? key}${count}`)
        .join(" ");
      trainerRows.push({
        name,
        store: primary,
        sessions,
        openRate: pct(slot?.open ?? 0, slot?.capacity ?? 0),
        taskRate: pct(taskCount, slot?.openElapsed ?? 0),
        tasks: taskCount,
        taskBreakdown,
        karteRate: pct(karte.sent, karte.eligible),
        surveyCount: survey.count,
        surveyAvg: survey.count ? round1(survey.sum / survey.count) : null,
      });
    }
    trainerRows.sort(
      (a, b) => STORES.indexOf(a.store as StoreName) - STORES.indexOf(b.store as StoreName) || b.sessions - a.sessions
    );

    const sum = (key: keyof ShareStore) => storeRows.reduce((total, row) => total + (Number(row[key]) || 0), 0);
    const opening = sum("opening");
    const surveyCount = storeRows.reduce((total, row) => total + row.surveyCount, 0);
    const surveySum = STORES.reduce((total, name) => total + surveyByStore[name].sum, 0);
    const cap = STORES.reduce((total, name) => total + (capacity[name] ?? 0), 0);
    const units = STORES.reduce((total, name) => total + (booked[name] ?? 0), 0);
    const karteEligible = STORES.reduce((total, name) => total + karteByStore[name].eligible, 0);
    const karteSentCount = STORES.reduce((total, name) => total + karteByStore[name].sent, 0);
    return {
      label: month.label,
      from: month.startYmd,
      to: month.lastDay,
      members: sum("members"),
      enrolled: sum("enrolled"),
      hiatus: sum("hiatus"),
      opening,
      joins: sum("joins"),
      leaves: sum("leaves"),
      joinRate: pct(sum("joins"), opening),
      leaveRate: pct(sum("leaves"), opening),
      bookingRate: pct(units, cap),
      karteRate: pct(karteSentCount, karteEligible),
      surveyCount,
      surveyAvg: surveyCount ? round1(surveySum / surveyCount) : null,
      stores: storeRows,
      trainers: trainerRows,
    };
  }

  return { asOf: now.setZone(TZ).toISO()!, current: build(current), previous: build(previous) };
}

function personLine(person: SharePerson, kind: "join" | "leave") {
  const date = DateTime.fromISO(person.date).toFormat("M/d");
  if (kind === "leave") {
    const stay = person.months == null ? "" : ` ${num(person.months)}ヶ月`;
    return `${person.store} ${date} ${person.name}${stay}`;
  }
  const min = person.minMonths == null ? "" : ` ${person.minMonths}ヶ月`;
  const sales = person.salesName ? ` ${person.salesName}` : "";
  return `${person.store} ${date} ${person.name}${min}${sales}`;
}

export function formatTrainerShareLine(report: TrainerShareReport): string {
  const cur = report.current;
  const prev = report.previous;
  const lines = [
    `【${cur.label}トレーナー共有】${cur.from.slice(5).replace("-", "/")}〜${cur.to.slice(5).replace("-", "/")}`,
    `比較は${prev.label}の同じ期間です。`,
    "",
    `総会員 ${cur.enrolled}人（${prev.label}${prev.enrolled}人${signed(cur.enrolled, prev.enrolled, "")}）`,
    `在籍 ${cur.members}人（${prev.label}${prev.members}人${signed(cur.members, prev.members, "")}）`,
    `休会 ${cur.hiatus}人（${prev.label}${prev.hiatus}人${signed(cur.hiatus, prev.hiatus, "")}）`,
    `予約率 ${num(cur.bookingRate)}%（${prev.label}${num(prev.bookingRate)}%${signed(cur.bookingRate, prev.bookingRate, "pt")}）`,
    `入会 ${cur.joins}人・${num(cur.joinRate)}%（${prev.label}${prev.joins}人・${num(prev.joinRate)}%）`,
    `退会 ${cur.leaves}人・${num(cur.leaveRate)}%（${prev.label}${prev.leaves}人・${num(prev.leaveRate)}%）`,
    `カルテ送信率 ${num(cur.karteRate)}%（${prev.label}${num(prev.karteRate)}%${signed(cur.karteRate, prev.karteRate, "pt")}）`,
    `アンケート ${cur.surveyCount}件・平均 ${num(cur.surveyAvg)}`,
    "",
    "見方",
    `予約率の目安は${TRAINER_SHARE_GOALS.bookingRate}%。カルテは${TRAINER_SHARE_GOALS.karteRate}%以上。退会率は${TRAINER_SHARE_GOALS.leaveRate}%以下。`,
  ];

  const bookingGap =
    cur.bookingRate == null ? null : round1(cur.bookingRate - TRAINER_SHARE_GOALS.bookingRate);
  const leaveGap = cur.leaveRate == null ? null : round1(cur.leaveRate - TRAINER_SHARE_GOALS.leaveRate);
  const karteGap = cur.karteRate == null ? null : round1(cur.karteRate - TRAINER_SHARE_GOALS.karteRate);
  lines.push(
    `予約率は${num(cur.bookingRate)}%で、70%との差は${bookingGap == null ? "—" : `${bookingGap}pt`}。`,
    `退会率は${num(cur.leaveRate)}%で、5%との差は${leaveGap == null ? "—" : `${leaveGap}pt`}。`,
    `カルテ送信率は${num(cur.karteRate)}%で、93%との差は${karteGap == null ? "—" : `${karteGap}pt`}。`
  );
  const lowest = [...cur.stores].filter((store) => store.bookingRate != null).sort((a, b) => (a.bookingRate ?? 0) - (b.bookingRate ?? 0))[0];
  if (lowest?.bookingRate != null) {
    lines.push(`予約率が一番低いのは${lowest.store}の${num(lowest.bookingRate)}%。`);
  }

  lines.push("", "店舗");
  const prevStore = new Map(prev.stores.map((store) => [store.store, store]));
  for (const store of cur.stores) {
    const before = prevStore.get(store.store);
    lines.push(
      `${store.store} 在籍${store.members} 休会${store.hiatus} 入会${store.joins} 退会${store.leaves} 予約${num(store.bookingRate)}%${signed(store.bookingRate, before?.bookingRate ?? null, "pt")} カルテ${num(store.karteRate)}% 評価${num(store.surveyAvg)}`
    );
  }

  lines.push("", "トレーナー");
  const prevTrainer = new Map(prev.trainers.map((trainer) => [trainer.name, trainer]));
  for (const trainer of cur.trainers) {
    const before = prevTrainer.get(trainer.name);
    lines.push(
      `${trainer.name}（${trainer.store}）セッション${trainer.sessions}${signed(trainer.sessions, before?.sessions ?? null, "")} 空き枠率${num(trainer.openRate)}% タスク${trainer.tasks}件 ${num(trainer.taskRate)}% カルテ${num(trainer.karteRate)}% 評価${num(trainer.surveyAvg)}（${trainer.surveyCount}件）`
    );
    if (trainer.taskBreakdown) lines.push(`  ${trainer.taskBreakdown}`);
  }

  const joiners = cur.stores.flatMap((store) => store.joiners);
  const leavers = cur.stores.flatMap((store) => store.leavers);
  lines.push("", joiners.length ? "入会" : "入会なし");
  for (const person of joiners) lines.push(personLine(person, "join"));
  lines.push("", leavers.length ? "退会" : "退会なし");
  for (const person of leavers) lines.push(personLine(person, "leave"));
  lines.push("", "在籍は休会を除いた人数。総会員は在籍と休会の合計。率は月初在籍に対する割合。");
  return lines.join("\n");
}
