import assert from "node:assert/strict";
import test from "node:test";
import { fitInsideReviewPicture, maxPxForQcPicture, QC_PICTURES } from "../../src/image/review-picture.ts";
import { patternedPng } from "../../src/image/png.ts";

test("v2multi QC_PICTURES constants", () => {
  assert.equal(QC_PICTURES.keyPx, 768);
  assert.equal(QC_PICTURES.refPx, 512);
});

test("fitInsideReviewPicture returns JPEG within max edge for patterned PNG", () => {
  const source = patternedPng(864, 1152, 3);
  const copy = fitInsideReviewPicture(source, QC_PICTURES.keyPx, "jpeg");
  assert.equal(copy.mimeType, "image/jpeg");
  assert.ok(copy.width <= QC_PICTURES.keyPx);
  assert.ok(copy.height <= QC_PICTURES.keyPx);
  assert.ok(copy.bytes.length < 400_000, "JPEG review copy should stay under typical MCP inline budget");
});

test("maxPxForQcPicture respects role and crop labels", () => {
  assert.equal(maxPxForQcPicture("target", "target:expression_set"), QC_PICTURES.keyPx);
  assert.equal(maxPxForQcPicture("reference", "reference:front:x"), QC_PICTURES.refPx);
  assert.equal(maxPxForQcPicture("target", "crop:screen-left-face"), QC_PICTURES.facePx);
});