import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import {
  OPEN_SLOT_PHOTO_BASE64_MAX,
  OPEN_SLOT_PHOTO_REQUEST_BASE64_BUDGET,
  openSlotBodyError,
  openSlotPhotoBudget,
} from "./openSlotPhoto.ts";

describe("open slot photo payload", () => {
  it("accepts a photo that used to fail the 700k character cap", () => {
    const schema = z.string().min(100).max(OPEN_SLOT_PHOTO_BASE64_MAX);
    const photo = "A".repeat(1_000_000);
    assert.equal(z.string().max(700_000).safeParse(photo).success, false);
    assert.equal(schema.safeParse(photo).success, true);
  });

  it("gives a two-photo report the full size, about 1MB per photo", () => {
    assert.equal(openSlotPhotoBudget(2), OPEN_SLOT_PHOTO_BASE64_MAX);
    assert.ok(OPEN_SLOT_PHOTO_BASE64_MAX > 1_000_000);
    assert.ok(OPEN_SLOT_PHOTO_BASE64_MAX <= 1_250_000);
  });

  it("splits the request budget when many photos are attached", () => {
    const each = openSlotPhotoBudget(6);
    assert.ok(each < OPEN_SLOT_PHOTO_BASE64_MAX);
    assert.ok(each * 6 <= OPEN_SLOT_PHOTO_REQUEST_BASE64_BUDGET);
  });

  it("names an oversized photo instead of a generic validation error", () => {
    const schema = z.object({
      cleaning: z.object({
        photos: z.array(z.object({ data_base64: z.string().max(OPEN_SLOT_PHOTO_BASE64_MAX) })),
      }),
    });
    const parsed = schema.safeParse({
      cleaning: { photos: [{ data_base64: "A".repeat(OPEN_SLOT_PHOTO_BASE64_MAX + 1) }] },
    });
    assert.equal(parsed.success, false);
    if (!parsed.success) {
      assert.equal(openSlotBodyError(parsed.error.issues), "写真が大きすぎます。付け直してください");
    }
  });
});
