import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cleaningPhotoSlots } from "./uenoOpenSlotCleaning.ts";
import {
  SHINJUKU_CLEANING_AREAS,
  isShinjukuStoreName,
  showsShinjukuOpenSlotReview,
  validateShinjukuCleaningSubmission,
} from "./shinjukuOpenSlotCleaning.ts";

const SLOT = "2026-12-15T05:00:00.000Z";

describe("shinjuku open slot cleaning", () => {
  it("recognizes the Shinjuku store name", () => {
    assert.equal(isShinjukuStoreName("新宿"), true);
    assert.equal(isShinjukuStoreName("新宿店"), true);
    assert.equal(isShinjukuStoreName("上野"), false);
  });

  it("shows the open-slot task column on December 16 for Shinjuku only", () => {
    assert.equal(showsShinjukuOpenSlotReview("新宿", "2026-12-16"), true);
    assert.equal(showsShinjukuOpenSlotReview("新宿店", "2026-12-16"), true);
    assert.equal(showsShinjukuOpenSlotReview("新宿", "2026-12-17"), false);
    assert.equal(showsShinjukuOpenSlotReview("上野", "2026-12-16"), false);
  });

  it("asks the sink for three step photos and the drain for one photo", () => {
    const sink = cleaningPhotoSlots(SHINJUKU_CLEANING_AREAS, "sink", SLOT);
    assert.equal(sink.length, 3);
    assert.ok(sink.every((slot) => slot.placeKey === "sink" && slot.stepKey !== "place"));

    const drain = cleaningPhotoSlots(SHINJUKU_CLEANING_AREAS, "drain", SLOT);
    assert.deepEqual(drain, [{ placeKey: "drain", stepKey: "place", label: "排水溝" }]);
  });

  it("rejects a sink report until the checks and picked photos are attached", () => {
    const slots = cleaningPhotoSlots(SHINJUKU_CLEANING_AREAS, "sink", SLOT);
    const checks = ["wet", "citric", "scrub", "rinse", "wipe"].map((stepKey) => ({
      placeKey: "sink",
      stepKey,
      done: true,
    }));
    const missing = validateShinjukuCleaningSubmission({ areaKey: "sink", slotStart: SLOT, checks, photos: [] });
    assert.equal(missing.ok, false);

    const ready = validateShinjukuCleaningSubmission({
      areaKey: "sink",
      slotStart: SLOT,
      checks,
      photos: slots.map((slot) => ({ placeKey: slot.placeKey, stepKey: slot.stepKey })),
      note: "水気なし",
    });
    assert.equal(ready.ok, true);
    if (ready.ok) {
      assert.equal(ready.taskLabel, "掃除（シンク周り）");
      assert.match(ready.detail, /今回の写真:/);
      assert.match(ready.detail, /水気なし/);
    }
  });

  it("does not accept an Ueno area on the Shinjuku list", () => {
    const rejected = validateShinjukuCleaningSubmission({ areaKey: "booth", slotStart: SLOT, checks: [], photos: [] });
    assert.equal(rejected.ok, false);
  });

  it("asks for one photo per part of the shorter jobs", () => {
    const toilet = cleaningPhotoSlots(SHINJUKU_CLEANING_AREAS, "toilet", SLOT);
    assert.deepEqual(
      toilet.map((slot) => slot.placeKey),
      ["seat", "bowl", "floor"]
    );
    assert.ok(toilet.every((slot) => slot.stepKey === "place"));

    const pilates = cleaningPhotoSlots(SHINJUKU_CLEANING_AREAS, "pilates", SLOT);
    assert.deepEqual(
      pilates.map((slot) => slot.placeKey),
      ["inside", "seat"]
    );

    for (const key of ["frame", "mirror", "floor-wipe"]) {
      const slots = cleaningPhotoSlots(SHINJUKU_CLEANING_AREAS, key, SLOT);
      assert.equal(slots.length, 1);
      assert.equal(slots[0]?.stepKey, "place");
    }
  });

  it("rejects a mirror report until both checks and the photo are attached", () => {
    const missing = validateShinjukuCleaningSubmission({
      areaKey: "mirror",
      slotStart: SLOT,
      checks: [
        { placeKey: "mirror", stepKey: "spray", done: true },
        { placeKey: "mirror", stepKey: "wipe", done: false },
      ],
      photos: [{ placeKey: "mirror", stepKey: "place" }],
    });
    assert.equal(missing.ok, false);

    const ready = validateShinjukuCleaningSubmission({
      areaKey: "mirror",
      slotStart: SLOT,
      checks: [
        { placeKey: "mirror", stepKey: "spray", done: true },
        { placeKey: "mirror", stepKey: "wipe", done: true },
      ],
      photos: [{ placeKey: "mirror", stepKey: "place" }],
    });
    assert.equal(ready.ok, true);
    if (ready.ok) assert.equal(ready.taskLabel, "掃除（鏡清掃）");
  });
});
