import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { loadConfig } from "../../src/config.ts";
import { encodeRgbPng, decodePng } from "../../src/image/png.ts";
import {
  analyzeCornerWatermark,
  cornerWatermark,
  cornerWatermarkV1,
  WATERMARK_DETECTOR_VERSION,
} from "../../src/qc/pixels.ts";
import { measureImage } from "../../src/qc/review.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { needsLocalData } from "../helpers/local-data.ts";

function watermarkPng(): Buffer {
  return encodeRgbPng(864, 1152, (x, y) => {
    if (x > 854 && y > 1142) return (x + y) % 2 ? [0, 0, 0] : [240, 240, 240];
    return [175, 175, 175];
  });
}

function portraitWithCornerMark(): Buffer {
  const width = 90;
  const height = 120;
  return encodeRgbPng(width, height, (x, y) => {
    if (x > width - 10 && y > height - 10) return (x + y) % 2 ? [0, 0, 0] : [240, 240, 240];
    return [214, 214, 210];
  });
}

test("watermark detector version is v2", () => {
  assert.equal(WATERMARK_DETECTOR_VERSION, "v2");
});

test("synthetic corner checkerboard is detected by v2 (integration watermarkPng fixture)", () => {
  const bytes = watermarkPng();
  const decoded = decodePng(bytes);
  assert.equal(cornerWatermark(decoded), true);
});

test("portrait unit-test watermark corner passes v2", () => {
  const bytes = portraitWithCornerMark();
  const decoded = decodePng(bytes);
  assert.equal(cornerWatermark(decoded), true);
  const measured = measureImage(bytes, "image/png");
  assert.equal(measured.watermark, true);
  assert.equal(measured.watermarkDetectorVersion, "v2");
});

test("Kavya false-positive corners stay negative under v2 while v1 would flag mid-tone hair texture", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  const store = new FileAssetStore(loadConfig().outputRoot);
  const bytes = readFileSync(
    join(store.projectDir("THE_LAST_LETTER"), "assets", "ast_1fec3a06-8271-4556-84d4-f2dfa502a696", "image.png"),
  );
  const decoded = decodePng(bytes);
  assert.equal(cornerWatermarkV1(decoded), true);
  assert.equal(cornerWatermark(decoded), false);
  const analysis = analyzeCornerWatermark(decoded);
  assert.equal(analysis.detectorVersion, "v2");
  const br = analysis.corners.find((c) => c.name === "br");
  assert.equal(br?.flagged, false);
  assert.equal(br?.reason, "excluded_mid_tone_texture");
});

test("TLL Kavya excluded assets are clean under v2", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  const store = new FileAssetStore(loadConfig().outputRoot);
  const projectDir = store.projectDir("THE_LAST_LETTER");
  const ids = [
    "ast_1fec3a06-8271-4556-84d4-f2dfa502a696",
    "ast_071b82de-0812-42e6-b94a-32443c48cb05",
    "ast_251a555c-db75-4bf3-92ce-c37c45712663",
  ];
  for (const assetId of ids) {
    const bytes = readFileSync(join(projectDir, "assets", assetId, "image.png"));
    assert.equal(cornerWatermark(decodePng(bytes)), false, assetId);
  }
});

test("Arjun design pass control stays clean under v2", needsLocalData("outputs/THE_LAST_LETTER"), () => {
  const store = new FileAssetStore(loadConfig().outputRoot);
  const bytes = readFileSync(
    join(store.projectDir("THE_LAST_LETTER"), "assets", "ast_7fc24432-6ce5-405a-bea2-bdc8b6b98709", "image.png"),
  );
  assert.equal(cornerWatermark(decodePng(bytes)), false);
});