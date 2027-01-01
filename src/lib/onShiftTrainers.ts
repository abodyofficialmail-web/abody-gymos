import { DateTime } from "luxon";

export type ShiftForOnShift = {
  id: string;
  trainer_id: string;
  start_local: string;
  end_local: string;
  is_break?: boolean | null;
};

export function parseLocalTimeToMinutes(t: string): number {
  const [hh, mm] = String(t ?? "").split(":");
  const h = Number(hh);
  const m = Number(mm ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return NaN;
  return h * 60 + m;
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && aEnd > bStart;
}

/** 休憩を除かず、出勤時間の内側にいるトレーナー。 */
export function trainerIdsInShiftWindow(params: {
  shifts: Array<Pick<ShiftForOnShift, "trainer_id" | "start_local" | "end_local" | "is_break">>;
  slotStartMin: number;
  slotEndMin: number;
}): string[] {
  const { shifts, slotStartMin, slotEndMin } = params;
  if (!(slotEndMin > slotStartMin) || Number.isNaN(slotStartMin) || Number.isNaN(slotEndMin)) return [];
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const shift of shifts) {
    if (shift.is_break) continue;
    const trainerId = String(shift.trainer_id ?? "").trim();
    if (!trainerId || seen.has(trainerId)) continue;
    const shiftStart = parseLocalTimeToMinutes(shift.start_local);
    const shiftEnd = parseLocalTimeToMinutes(shift.end_local);
    if (!(shiftEnd > shiftStart) || Number.isNaN(shiftStart) || Number.isNaN(shiftEnd)) continue;
    if (slotStartMin < shiftStart || slotEndMin > shiftEnd) continue;
    seen.add(trainerId);
    ids.push(trainerId);
  }
  return ids;
}

/** 体験の確定に使う。休憩で誰も空いていなくても、出勤時間の内側なら店舗は開いている。 */
export function shiftWindowCoversSlot(params: {
  shifts: Array<Pick<ShiftForOnShift, "start_local" | "end_local" | "is_break">>;
  slotStartMin: number;
  slotEndMin: number;
}): boolean {
  const { shifts, slotStartMin, slotEndMin } = params;
  if (!(slotEndMin > slotStartMin) || Number.isNaN(slotStartMin) || Number.isNaN(slotEndMin)) return false;
  return shifts.some((shift) => {
    if (shift.is_break) return false;
    const shiftStart = parseLocalTimeToMinutes(shift.start_local);
    const shiftEnd = parseLocalTimeToMinutes(shift.end_local);
    if (!(shiftEnd > shiftStart) || Number.isNaN(shiftStart) || Number.isNaN(shiftEnd)) return false;
    return slotStartMin >= shiftStart && slotEndMin <= shiftEnd;
  });
}

/** その時間枠にシフトが入っているトレーナー（休憩中は除く。予約の有無は見ない） */
export function trainerIdsOnShiftForSlot(params: {
  shifts: ShiftForOnShift[];
  breaksByShiftId: Map<string, Array<{ start_time: string; end_time: string }>>;
  slotStartMin: number;
  slotEndMin: number;
}): string[] {
  const { shifts, breaksByShiftId, slotStartMin, slotEndMin } = params;
  if (!(slotEndMin > slotStartMin) || Number.isNaN(slotStartMin) || Number.isNaN(slotEndMin)) return [];

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const shift of shifts) {
    if (shift.is_break) continue;
    const trainerId = String(shift.trainer_id ?? "").trim();
    if (!trainerId || seen.has(trainerId)) continue;

    const shiftStart = parseLocalTimeToMinutes(shift.start_local);
    const shiftEnd = parseLocalTimeToMinutes(shift.end_local);
    if (!(shiftEnd > shiftStart) || Number.isNaN(shiftStart) || Number.isNaN(shiftEnd)) continue;
    if (slotStartMin < shiftStart || slotEndMin > shiftEnd) continue;

    const breaks = breaksByShiftId.get(shift.id) ?? [];
    const onBreak = breaks.some((b) => {
      const bs = parseLocalTimeToMinutes(String(b.start_time));
      const be = parseLocalTimeToMinutes(String(b.end_time));
      if (!Number.isFinite(bs) || !Number.isFinite(be) || be <= bs) return false;
      return rangesOverlap(slotStartMin, slotEndMin, bs, be);
    });
    if (onBreak) continue;

    seen.add(trainerId);
    ids.push(trainerId);
  }
  return ids;
}

export function formatOnShiftTrainerNames(trainers: Array<{ display_name: string }>): string {
  return trainers
    .map((t) => String(t.display_name ?? "").trim())
    .filter(Boolean)
    .join(" / ");
}

async function loadShiftsForStoreDate(supabase: any, storeId: string, ymd: string): Promise<ShiftForOnShift[]> {
  const mapA = (rows: any[]): ShiftForOnShift[] =>
    (rows ?? []).map((s) => ({
      id: String(s.id),
      trainer_id: String(s.trainer_id),
      start_local: String(s.start_local ?? s.start_time ?? ""),
      end_local: String(s.end_local ?? s.end_time ?? ""),
      is_break: s.is_break ?? null,
    }));

  const first = await supabase
    .from("trainer_shifts")
    .select("id, trainer_id, start_local, end_local, status, is_break")
    .eq("store_id", storeId)
    .eq("shift_date", ymd)
    .neq("status", "draft");
  if (!first.error && Array.isArray(first.data) && first.data.length > 0) {
    return mapA(first.data);
  }

  const second = await supabase
    .from("trainer_shifts")
    .select("id, trainer_id, start_time, end_time, status, is_break")
    .eq("store_id", storeId)
    .eq("date", ymd)
    .neq("status", "draft");
  if (!second.error) return mapA(second.data ?? []);
  return [];
}

async function loadBreaksByShiftId(supabase: any, shiftIds: string[]): Promise<Map<string, Array<{ start_time: string; end_time: string }>>> {
  const map = new Map<string, Array<{ start_time: string; end_time: string }>>();
  if (shiftIds.length === 0) return map;
  const chunkSize = 200;
  for (let i = 0; i < shiftIds.length; i += chunkSize) {
    const chunk = shiftIds.slice(i, i + chunkSize);
    const { data, error } = await supabase.from("trainer_shift_breaks").select("shift_id, start_time, end_time").in("shift_id", chunk);
    if (error) return map;
    for (const b of data ?? []) {
      const id = String((b as any).shift_id ?? "");
      if (!id) continue;
      const arr = map.get(id) ?? [];
      arr.push({ start_time: String((b as any).start_time ?? ""), end_time: String((b as any).end_time ?? "") });
      map.set(id, arr);
    }
  }
  return map;
}

async function loadShiftRowsPaged(
  supabase: any,
  storeIds: string[],
  fromYmd: string,
  toYmd: string,
  dateColumn: "shift_date" | "date",
  select: string
): Promise<{ error: { message?: string } | null; rows: any[] }> {
  const rows: any[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from("trainer_shifts")
      .select(select)
      .in("store_id", storeIds)
      .gte(dateColumn, fromYmd)
      .lte(dateColumn, toYmd)
      .neq("status", "draft")
      .range(from, from + pageSize - 1);
    if (error) return { error, rows: [] };
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) break;
  }
  return { error: null, rows };
}

async function loadShiftsForStoreDateRange(
  supabase: any,
  storeIds: string[],
  fromYmd: string,
  toYmd: string
): Promise<Map<string, ShiftForOnShift[]>> {
  const map = new Map<string, ShiftForOnShift[]>();
  if (storeIds.length === 0 || !fromYmd || !toYmd) return map;

  const mapRow = (row: any, ymd: string): ShiftForOnShift => ({
    id: String(row.id),
    trainer_id: String(row.trainer_id),
    start_local: String(row.start_local ?? row.start_time ?? ""),
    end_local: String(row.end_local ?? row.end_time ?? ""),
    is_break: row.is_break ?? null,
  });

  let dateColumn: "shift_date" | "date" = "shift_date";
  let loaded = await loadShiftRowsPaged(
    supabase,
    storeIds,
    fromYmd,
    toYmd,
    "shift_date",
    "id, trainer_id, store_id, shift_date, start_local, end_local, status, is_break"
  );
  if (loaded.error || loaded.rows.length === 0) {
    const legacy = await loadShiftRowsPaged(
      supabase,
      storeIds,
      fromYmd,
      toYmd,
      "date",
      "id, trainer_id, store_id, date, start_time, end_time, status, is_break"
    );
    if (!legacy.error) {
      loaded = legacy;
      dateColumn = "date";
    } else if (loaded.error) {
      return map;
    }
  }

  for (const row of loaded.rows) {
    const storeId = String(row.store_id ?? "");
    const ymd = String(row[dateColumn] ?? "").slice(0, 10);
    if (!storeId || !ymd) continue;
    const key = `${storeId}|${ymd}`;
    const list = map.get(key) ?? [];
    list.push(mapRow(row, ymd));
    map.set(key, list);
  }
  return map;
}

export type TrialOfferShiftContext = {
  /** 出勤時間の内側。休憩中でも含む。 */
  windowTrainerIds: string[];
  /** 枠の全体が休憩と重ならないトレーナー。 */
  freeTrainerIds: string[];
};

/** 体験カードの確定で、休憩中かどうかと出勤の有無を一度に見る。 */
export async function trialOfferShiftContext(
  supabase: any,
  storeId: string,
  startAt: string,
  endAt: string
): Promise<TrialOfferShiftContext> {
  const start = DateTime.fromISO(startAt).setZone("Asia/Tokyo");
  const end = DateTime.fromISO(endAt).setZone("Asia/Tokyo");
  const ymd = start.toISODate() || "";
  if (!storeId || !ymd || !start.isValid || !end.isValid) return { windowTrainerIds: [], freeTrainerIds: [] };
  const shifts = await loadShiftsForStoreDate(supabase, storeId, ymd);
  const breaks = await loadBreaksByShiftId(
    supabase,
    shifts.map((shift) => shift.id)
  );
  const slotStartMin = start.hour * 60 + start.minute;
  const slotEndMin = end.hour * 60 + end.minute;
  return {
    windowTrainerIds: trainerIdsInShiftWindow({ shifts, slotStartMin, slotEndMin }),
    freeTrainerIds: trainerIdsOnShiftForSlot({ shifts, breaksByShiftId: breaks, slotStartMin, slotEndMin }),
  };
}

/** 出勤時間の内側か。休憩では落とさない。 */
export async function storeShiftWindowCoversSlot(
  supabase: any,
  storeId: string,
  startAt: string,
  endAt: string
): Promise<boolean> {
  const start = DateTime.fromISO(startAt).setZone("Asia/Tokyo");
  const end = DateTime.fromISO(endAt).setZone("Asia/Tokyo");
  const ymd = start.toISODate() || "";
  if (!storeId || !ymd || !start.isValid || !end.isValid) return false;
  const shifts = await loadShiftsForStoreDate(supabase, storeId, ymd);
  return shiftWindowCoversSlot({
    shifts,
    slotStartMin: start.hour * 60 + start.minute,
    slotEndMin: end.hour * 60 + end.minute,
  });
}

/** その時間に出勤しているトレーナーID（休憩中は除く。予約の有無は見ない） */
export async function trainerIdsForStoreSlot(
  supabase: any,
  storeId: string,
  startAt: string,
  endAt: string
): Promise<string[]> {
  const start = DateTime.fromISO(startAt).setZone("Asia/Tokyo");
  const end = DateTime.fromISO(endAt).setZone("Asia/Tokyo");
  const ymd = start.toISODate() || "";
  if (!storeId || !ymd || !start.isValid || !end.isValid) return [];
  const shifts = await loadShiftsForStoreDate(supabase, storeId, ymd);
  const breaks = await loadBreaksByShiftId(
    supabase,
    shifts.map((shift) => shift.id)
  );
  return trainerIdsOnShiftForSlot({
    shifts,
    breaksByShiftId: breaks,
    slotStartMin: start.hour * 60 + start.minute,
    slotEndMin: end.hour * 60 + end.minute,
  });
}

/** 予約枠ごとに、その時間の出勤トレーナー名を返す（休憩中は除く） */
export async function fetchOnShiftTrainerNamesBySlots(
  supabase: any,
  slots: Array<{ store_id: string; start_at: string; end_at: string }>,
  zoneByStoreId?: Map<string, string>
): Promise<string[]> {
  const out = slots.map(() => "");
  if (slots.length === 0) return out;

  const storeIds = Array.from(new Set(slots.map((s) => String(s.store_id ?? "")).filter(Boolean)));
  const zones = new Map<string, string>(zoneByStoreId ?? []);
  if (storeIds.length > 0) {
    const missing = storeIds.filter((id) => !zones.has(id));
    if (missing.length > 0) {
      const { data } = await supabase.from("stores").select("id, timezone").in("id", missing);
      for (const s of data ?? []) {
        zones.set(String(s.id), String(s.timezone ?? "").trim() || "Asia/Tokyo");
      }
    }
  }

  type DayKey = string;
  const byDay = new Map<DayKey, { storeId: string; ymd: string; zone: string }>();
  const slotMeta = slots.map((slot) => {
    const storeId = String(slot.store_id ?? "");
    const zone = zones.get(storeId) || "Asia/Tokyo";
    const start = DateTime.fromISO(slot.start_at).setZone(zone);
    const end = DateTime.fromISO(slot.end_at).setZone(zone);
    const ymd = start.toISODate() || "";
    const key = `${storeId}|${ymd}`;
    if (storeId && ymd && !byDay.has(key)) byDay.set(key, { storeId, ymd, zone });
    return {
      storeId,
      zone,
      ymd,
      startMin: start.hour * 60 + start.minute,
      endMin: end.hour * 60 + end.minute,
    };
  });

  const days = Array.from(byDay.values());
  const fromYmd = days.map((day) => day.ymd).sort()[0] ?? "";
  const toYmd = days.map((day) => day.ymd).sort().at(-1) ?? "";
  const shiftsByDay = await loadShiftsForStoreDateRange(supabase, storeIds, fromYmd, toYmd);
  const allShiftIds = Array.from(shiftsByDay.values()).flatMap((shifts) => shifts.map((shift) => shift.id));
  const breaksByShiftId = await loadBreaksByShiftId(supabase, allShiftIds);
  const breaksByDay = new Map<DayKey, Map<string, Array<{ start_time: string; end_time: string }>>>();
  const allTrainerIds = new Set<string>();
  for (const [key, shifts] of shiftsByDay) {
    const dayBreaks = new Map<string, Array<{ start_time: string; end_time: string }>>();
    for (const shift of shifts) {
      if (shift.trainer_id) allTrainerIds.add(shift.trainer_id);
      const breaks = breaksByShiftId.get(shift.id);
      if (breaks) dayBreaks.set(shift.id, breaks);
    }
    breaksByDay.set(key, dayBreaks);
  }

  const nameById = new Map<string, string>();
  if (allTrainerIds.size > 0) {
    const { data } = await supabase.from("trainers").select("id, display_name").in("id", Array.from(allTrainerIds));
    for (const t of data ?? []) {
      nameById.set(String(t.id), String(t.display_name ?? "").trim());
    }
  }

  return slotMeta.map((meta, i) => {
    if (!meta.storeId || !meta.ymd) return out[i];
    const key = `${meta.storeId}|${meta.ymd}`;
    const ids = trainerIdsOnShiftForSlot({
      shifts: shiftsByDay.get(key) ?? [],
      breaksByShiftId: breaksByDay.get(key) ?? new Map(),
      slotStartMin: meta.startMin,
      slotEndMin: meta.endMin,
    });
    const trainers = ids
      .map((id) => ({ display_name: nameById.get(id) ?? "" }))
      .filter((t) => t.display_name)
      .sort((a, b) => a.display_name.localeCompare(b.display_name, "ja"));
    return formatOnShiftTrainerNames(trainers);
  });
}
