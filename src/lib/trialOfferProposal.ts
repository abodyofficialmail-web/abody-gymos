import { DateTime } from "luxon";
import { effectiveBookingCapacity } from "./bookingStoreCapacity";

const TZ = "Asia/Tokyo";
const SLOT_MINUTES = 60;
const STEP_MINUTES = 30;

export type ProposalShift = {
  date: string;
  startLocal: string;
  endLocal: string;
};

export type ProposalBusy = {
  startAt: string;
  endAt: string;
};

export type ProposalChoice = {
  rank: number;
  startAt: string;
  endAt: string;
};

export type ProposalSlot = {
  startAt: string;
  endAt: string;
  dateKey: string;
  dateLabel: string;
  timeLabel: string;
  open: boolean;
};

export type ProposalChoiceStatus = {
  rank: number;
  whenLabel: string;
  state: "open" | "busy" | "closed";
};

function localMinutes(value: string): number {
  const [hh, mm] = String(value ?? "").slice(0, 5).split(":");
  const h = Number(hh);
  const m = Number(mm ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return NaN;
  return h * 60 + m;
}

function overlaps(startAt: string, endAt: string, busy: ProposalBusy): boolean {
  const start = Date.parse(startAt);
  const end = Date.parse(endAt);
  const busyStart = Date.parse(busy.startAt);
  const busyEnd = Date.parse(busy.endAt);
  return Number.isFinite(start) && Number.isFinite(end) && start < busyEnd && end > busyStart;
}

function at(date: string, minutes: number): DateTime {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return DateTime.fromISO(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`, {
    zone: TZ,
  });
}

function coveringCount(shifts: ProposalShift[], date: string, startMin: number, endMin: number): number {
  return shifts.filter((shift) => {
    if (shift.date !== date) return false;
    const shiftStart = localMinutes(shift.startLocal);
    const shiftEnd = localMinutes(shift.endLocal);
    return shiftEnd > shiftStart && startMin >= shiftStart && endMin <= shiftEnd;
  }).length;
}

function slotOpen(storeName: string, trainerCount: number, startAt: string, endAt: string, busy: ProposalBusy[]): boolean {
  if (trainerCount <= 0) return false;
  const capacity = effectiveBookingCapacity({ storeName, trainerCount });
  const used = busy.filter((item) => overlaps(startAt, endAt, item)).length;
  return used < capacity;
}

export function buildTrialOfferSlots(input: {
  storeName: string;
  shifts: ProposalShift[];
  busy: ProposalBusy[];
  dates: string[];
}): ProposalSlot[] {
  const slots: ProposalSlot[] = [];
  const seen = new Set<string>();
  for (const date of input.dates) {
    const dayShifts = input.shifts.filter((shift) => shift.date === date);
    const windows = dayShifts
      .map((shift) => ({ start: localMinutes(shift.startLocal), end: localMinutes(shift.endLocal) }))
      .filter((window) => window.end > window.start);
    if (windows.length === 0) continue;
    const startMin = Math.min(...windows.map((window) => window.start));
    const endMin = Math.max(...windows.map((window) => window.end));
    for (let minute = startMin; minute + SLOT_MINUTES <= endMin; minute += STEP_MINUTES) {
      const trainers = coveringCount(input.shifts, date, minute, minute + SLOT_MINUTES);
      if (trainers <= 0) continue;
      const start = at(date, minute);
      const end = start.plus({ minutes: SLOT_MINUTES });
      const startAt = start.toUTC().toISO() ?? "";
      const endAt = end.toUTC().toISO() ?? "";
      if (!startAt || seen.has(startAt)) continue;
      seen.add(startAt);
      slots.push({
        startAt,
        endAt,
        dateKey: date,
        dateLabel: start.setLocale("ja").toFormat("M月d日（ccc）"),
        timeLabel: `${start.toFormat("HH:mm")}〜${end.toFormat("HH:mm")}`,
        open: slotOpen(input.storeName, trainers, startAt, endAt, input.busy),
      });
    }
  }
  return slots;
}

export function describeTrialOfferChoices(input: {
  storeName: string;
  shifts: ProposalShift[];
  busy: ProposalBusy[];
  choices: ProposalChoice[];
}): ProposalChoiceStatus[] {
  return input.choices.map((choice) => {
    const start = DateTime.fromISO(choice.startAt, { setZone: true }).setZone(TZ);
    const end = DateTime.fromISO(choice.endAt, { setZone: true }).setZone(TZ);
    const whenLabel = start.isValid
      ? `${start.setLocale("ja").toFormat("M月d日（ccc）")}${start.toFormat("HH:mm")}`
      : choice.startAt;
    const date = start.toISODate() ?? "";
    const startMin = start.hour * 60 + start.minute;
    const endMin = end.hour * 60 + end.minute;
    const trainers = date ? coveringCount(input.shifts, date, startMin, endMin) : 0;
    if (trainers <= 0) return { rank: choice.rank, whenLabel, state: "closed" };
    return {
      rank: choice.rank,
      whenLabel,
      state: slotOpen(input.storeName, trainers, choice.startAt, choice.endAt, input.busy) ? "open" : "busy",
    };
  });
}

function guestLabel(name: string): string {
  const text = name.trim() || "お客";
  return text.endsWith("様") ? text : `${text}様`;
}

export function buildTrialOfferDraft(input: {
  name: string;
  storeName: string;
  choices: ProposalChoiceStatus[];
  slots: ProposalSlot[];
}): { text: string; altText: string } {
  const name = guestLabel(input.name);
  const store = input.storeName.trim() || "店舗";
  const selected = input.slots.filter((slot) => slot.open);
  const lines = [
    name,
    "",
    "ご予約フォームをお送りいただき、ありがとうございます😊",
    `Abody${store}店です！`,
    "",
  ];
  const blocked = input.choices.filter((choice) => choice.state !== "open");
  if (blocked.length > 0) {
    lines.push("大変申し訳ございませんが、下記のご希望はご案内できません🙇‍♂️", "");
    for (const choice of blocked) {
      const reason = choice.state === "closed" ? "店舗の営業がありません" : "すでにご予約が埋まっております";
      lines.push(`第${choice.rank}希望の${choice.whenLabel}は、${reason}。`);
    }
    lines.push("");
  }
  const byDate = new Map<string, ProposalSlot[]>();
  for (const slot of selected) {
    const list = byDate.get(slot.dateKey) ?? [];
    list.push(slot);
    byDate.set(slot.dateKey, list);
  }
  if (selected.length > 0) {
    lines.push("下記のお時間で、60分間のご案内が可能です！", "");
    for (const group of byDate.values()) {
      lines.push(`【${group[0]?.dateLabel ?? ""}】`);
      for (const slot of group) lines.push(`・${slot.timeLabel}`);
      lines.push("");
    }
  }
  lines.push("お手数をおかけいたしますが、下記のカードよりご都合のよい日時をお選びいただき、ご予約をお願いいたします😊");
  const text = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  return {
    text,
    altText: `【ご予約の案内】${name}　ご予約フォームをお送りいただきありがとうございます！Abody${store}店です☺️`.slice(0, 400),
  };
}
