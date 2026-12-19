import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  defaultOpenSlotIntro,
  expandSlotStarts,
  inviteExclusionReason,
  normalizeMemberCodes,
  normalizeSlotStarts,
  openSlotInviteBodySchema,
  renderOpenSlotIntro,
  selectLowBookingRecipients,
  validateInviteDate,
} from "./museOpenSlotInvite.ts";

describe("openSlotInviteBodySchema", () => {
  it("defaults to dry_run with low_booking_max 4 and limit 50", () => {
    const parsed = openSlotInviteBodySchema.parse({ store_name: "新宿" });
    assert.equal(parsed.dry_run, true);
    assert.equal(parsed.low_booking_max, 4);
    assert.equal(parsed.limit, 50);
  });

  it("requires store and idempotency_key when sending", () => {
    assert.equal(openSlotInviteBodySchema.safeParse({}).success, false);
    assert.equal(
      openSlotInviteBodySchema.safeParse({ store_name: "新宿", dry_run: false }).success,
      false
    );
    assert.equal(
      openSlotInviteBodySchema.safeParse({
        store_name: "新宿",
        dry_run: false,
        idempotency_key: "2026-12-19-shinjuku-open",
      }).success,
      true
    );
  });

  it("accepts slot_starts and an invite-only shift", () => {
    const parsed = openSlotInviteBodySchema.parse({
      store_name: "新宿",
      date: "2026-12-20",
      slot_starts: ["15:00", "15:30", "16:00", "16:30", "17:00", "17:30"],
      invite_shift: { trainer_name: "だいき", start: "15:00", end: "18:00" },
    });
    assert.equal(parsed.invite_shift?.trainer_name, "だいき");
    assert.deepEqual(parsed.slot_starts?.length, 6);
  });

  it("rejects slot_starts outside the invite shift and non-half-hour starts", () => {
    assert.equal(
      openSlotInviteBodySchema.safeParse({
        store_name: "新宿",
        slot_starts: ["14:30"],
        invite_shift: { trainer_name: "だいき", start: "15:00", end: "18:00" },
      }).success,
      false
    );
    assert.equal(
      openSlotInviteBodySchema.safeParse({ store_name: "新宿", slot_starts: ["15:15"] }).success,
      false
    );
    assert.equal(
      openSlotInviteBodySchema.safeParse({
        store_name: "新宿",
        invite_shift: { trainer_name: "だいき", start: "18:00", end: "15:00" },
      }).success,
      false
    );
  });

  it("rejects out-of-range values", () => {
    assert.equal(
      openSlotInviteBodySchema.safeParse({ store_name: "新宿", low_booking_max: 32 }).success,
      false
    );
    assert.equal(
      openSlotInviteBodySchema.safeParse({ store_name: "新宿", limit: 101 }).success,
      false
    );
    assert.equal(
      openSlotInviteBodySchema.safeParse({ store_name: "新宿", date: "2026/12/19" }).success,
      false
    );
  });
});

describe("validateInviteDate", () => {
  it("accepts today through 14 days ahead", () => {
    assert.equal(validateInviteDate("2026-12-19", "2026-12-19").ok, true);
    assert.equal(validateInviteDate("2027-01-02", "2026-12-19").ok, true);
  });
  it("rejects past, far future, and unreal dates", () => {
    assert.equal(validateInviteDate("2026-12-18", "2026-12-19").ok, false);
    assert.equal(validateInviteDate("2027-01-03", "2026-12-19").ok, false);
    assert.equal(validateInviteDate("2026-02-30", "2026-12-19").ok, false);
  });
});

describe("selectLowBookingRecipients", () => {
  const candidates = [
    { memberCode: "SHI001", name: "A", count: 0, hasLine: true },
    { memberCode: "SHI002", name: "B", count: 1, hasLine: false },
    { memberCode: "SHI003", name: "C", count: 2, hasLine: true },
    { memberCode: "SHI004", name: "D", count: 4, hasLine: true },
    { memberCode: "SHI005", name: "E", count: 5, hasLine: true },
    { memberCode: "SHI006", name: "F", count: 9, hasLine: true },
  ];

  it("skips trainer and test accounts without consuming the automatic limit", () => {
    const r = selectLowBookingRecipients([
      { ...candidates[0], memberCode: " yut001 " },
      { ...candidates[0], memberCode: "EBI020" },
      candidates[0],
    ], { lowBookingMax: 4, excludeCodes: [], limit: 1 });
    assert.deepEqual(r.recipients, [candidates[0]]);
    assert.deepEqual(r.skipped.map((x) => [x.member_code, x.reason]), [
      [" yut001 ", "trainer_account"],
      ["EBI020", "test_account"],
    ]);
  });

  it("reports special accounts above threshold and preserves explicit exclusions", () => {
    const r = selectLowBookingRecipients([
      { ...candidates[5], memberCode: "YUT001" },
      { ...candidates[5], memberCode: "EBI020" },
      candidates[5],
    ], { lowBookingMax: 4, excludeCodes: ["ebi020"], limit: 50 });
    assert.equal(r.overThresholdCount, 3);
    assert.deepEqual(r.skipped.map((x) => x.reason), ["trainer_account", "excluded"]);
  });

  it("allows explicitly requested accounts unless excluded by the caller", () => {
    for (const code of ["YUT001", "EBI020"]) {
      assert.equal(inviteExclusionReason(code, new Set(), "explicit"), null);
      assert.equal(inviteExclusionReason(code, new Set([code]), "explicit"), "excluded");
    }
  });

  it("filters by threshold, LINE, and exclusions", () => {
    const r = selectLowBookingRecipients(candidates, {
      lowBookingMax: 4,
      excludeCodes: ["shi004"],
      limit: 50,
    });
    assert.deepEqual(r.recipients.map((x) => x.memberCode), ["SHI001", "SHI003"]);
    assert.deepEqual(
      r.skipped.map((x) => `${x.member_code}:${x.reason}`),
      ["SHI002:no_line", "SHI004:excluded"]
    );
    assert.equal(r.overThresholdCount, 2);
  });

  it("caps recipients at limit and reports over_limit", () => {
    const r = selectLowBookingRecipients(candidates, {
      lowBookingMax: 4,
      excludeCodes: [],
      limit: 1,
    });
    assert.deepEqual(r.recipients.map((x) => x.memberCode), ["SHI001"]);
    assert.equal(r.skipped.some((x) => x.reason === "over_limit"), true);
  });
});

describe("intro rendering", () => {
  const params = {
    storeName: "新宿",
    dateLabel: "12月19日（土）",
    slotStarts: ["14:30", "16:30"],
    isToday: true,
  };

  it("builds the default soft intro with actual times", () => {
    const text = defaultOpenSlotIntro(params);
    assert.match(text, /本日（12月19日（土））新宿店に空きがあります。/);
    assert.match(text, /14:30と16:30です。/);
    assert.match(text, /どちらも30分です。/);
    assert.match(text, /下のカードから予約してください。/);
  });

  it("renders custom placeholders", () => {
    const text = renderOpenSlotIntro(
      "{store_name}店 {date_label} 空き{slot_count}枠: {slots}",
      params
    );
    assert.equal(text, "新宿店 12月19日（土） 空き2枠: 14:30 / 16:30");
  });

  it("falls back to default intro without a template", () => {
    assert.equal(renderOpenSlotIntro(undefined, params), defaultOpenSlotIntro(params));
  });
});

describe("normalizeMemberCodes", () => {
  it("uppercases, trims, and dedupes", () => {
    assert.deepEqual(normalizeMemberCodes([" shi001 ", "SHI001", "shi002"]), [
      "SHI001",
      "SHI002",
    ]);
    assert.deepEqual(normalizeMemberCodes(undefined), []);
  });
});

describe("slot starts helpers", () => {
  it("expands an invite shift into half-hour starts", () => {
    assert.deepEqual(expandSlotStarts("15:00", "18:00"), [
      "15:00",
      "15:30",
      "16:00",
      "16:30",
      "17:00",
      "17:30",
    ]);
  });

  it("dedupes and sorts slot starts", () => {
    assert.deepEqual(normalizeSlotStarts(["11:00", "09:00", "11:00"]), ["09:00", "11:00"]);
    assert.deepEqual(normalizeSlotStarts(undefined), []);
  });
});

describe("slot_labels", () => {
  it("accepts per-slot card labels within slot_starts", () => {
    const parsed = openSlotInviteBodySchema.parse({
      store_name: "新宿",
      slot_starts: ["15:00", "16:00"],
      slot_labels: { "15:00": "トレーニング", "16:00": "ピラティスかストレッチ" },
    });
    assert.equal(parsed.slot_labels?.["16:00"], "ピラティスかストレッチ");
  });

  it("rejects labels for starts not in slot_starts", () => {
    assert.equal(
      openSlotInviteBodySchema.safeParse({
        store_name: "新宿",
        slot_starts: ["15:00"],
        slot_labels: { "16:00": "ピラティスかストレッチ" },
      }).success,
      false
    );
  });
});
