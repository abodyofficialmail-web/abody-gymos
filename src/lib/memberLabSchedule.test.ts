import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DateTime } from "luxon";
import {
  historyReservations,
  historyStatus,
  mondayCalendarCells,
  reservedDatesInMonth,
  sameSlot,
  upcomingReservations,
  type LabScheduleReservation,
} from "./memberLabSchedule.ts";

const row = (partial: Partial<LabScheduleReservation> & Pick<LabScheduleReservation, "id" | "start_at" | "end_at">): LabScheduleReservation => ({
  session_type: "store",
  store_id: "store",
  store_name: "桜木町",
  trainer_name: "",
  status: "confirmed",
  reschedule_count: 0,
  ...partial,
});

describe("memberLabSchedule", () => {
  const now = "2026-12-22T12:00:00+09:00";
  const rows = [
    row({ id: "later", start_at: "2026-12-25T19:00:00+09:00", end_at: "2026-12-25T19:30:00+09:00" }),
    row({ id: "next", start_at: "2026-12-23T21:00:00+09:00", end_at: "2026-12-23T21:30:00+09:00" }),
    row({ id: "done", start_at: "2026-12-20T10:00:00+09:00", end_at: "2026-12-20T10:30:00+09:00" }),
    row({
      id: "cancel",
      start_at: "2026-12-18T10:00:00+09:00",
      end_at: "2026-12-18T10:30:00+09:00",
      status: "cancelled",
    }),
  ];

  it("lists upcoming reservations from the nearest one", () => {
    assert.deepEqual(
      upcomingReservations(rows, now).map((item) => item.id),
      ["next", "later"]
    );
  });

  it("keeps past and cancelled reservations in history", () => {
    assert.deepEqual(
      historyReservations(rows, now).map((item) => item.id),
      ["done", "cancel"]
    );
    assert.equal(historyStatus(rows[2]!, ["2026-12-20"], now), "visited");
    assert.equal(historyStatus(rows[3]!, ["2026-12-18"], now), "cancelled");
  });

  it("marks reserved days and builds a Monday calendar", () => {
    assert.deepEqual(reservedDatesInMonth(rows, "2026-12"), ["2026-12-20", "2026-12-23", "2026-12-25"]);
    const cells = mondayCalendarCells(DateTime.fromISO("2026-12-01", { zone: "Asia/Tokyo" }));
    assert.equal(cells[0], null);
    assert.equal(cells[1], "2026-12-01");
    assert.equal(cells.filter(Boolean).length, 31);
  });

  it("treats the same instant written with different offsets as one slot", () => {
    assert.equal(
      sameSlot(
        { start_at: "2026-12-24T10:00:00.000Z", end_at: "2026-12-24T10:30:00.000Z" },
        { start_at: "2026-12-24T19:00:00+09:00", end_at: "2026-12-24T19:30:00+09:00" }
      ),
      true
    );
  });
});
