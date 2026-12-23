/**
 * Offline watermark detector evaluation (no paid API). Writes investigation artifacts only.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../apps/production/src/config.ts";
import { decodePng, encodeRgbPng } from "../../apps/production/src/image/png.ts";
import {
  analyzeCornerWatermark,
  cornerWatermark,
  cornerWatermarkV1,
  WATERMARK_DETECTOR_VERSION,
} from "../../apps/production/src/qc/pixels.ts";
import { FileAssetStore } from "../../apps/production/src/storage/fs-store.ts";

const outDir =
  "outputs/THE_LAST_LETTER/claude-opus-reqc/investigations/watermark-v2-calibration-2026-12-18";
mkdirSync(outDir, { recursive: true });

const store = new FileAssetStore(loadConfig().outputRoot);
const projectDir = store.projectDir("THE_LAST_LETTER");

type GroundTruth = "clean" | "watermark";

interface SampleRow {
  assetId: string;
  label: string;
  groundTruth: GroundTruth;
  width: number;
  height: number;
  sha256: string;
  v1: boolean;
  v2: boolean;
  analysis: ReturnType<typeof analyzeCornerWatermark>;
}

const samples: SampleRow[] = [];

function addAsset(assetId: string, label: string, groundTruth: GroundTruth): void {
  const imagePath = join(projectDir, "assets", assetId, "image.png");
  if (!existsSync(imagePath)) return;
  const bytes = readFileSync(imagePath);
  const decoded = decodePng(bytes);
  samples.push({
    assetId,
    label,
    groundTruth,
    width: decoded.width,
    height: decoded.height,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    v1: cornerWatermarkV1(decoded),
    v2: cornerWatermark(decoded),
    analysis: analyzeCornerWatermark(decoded),
  });
}

const wmBytes = encodeRgbPng(864, 1152, (x, y) => {
  if (x > 854 && y > 1142) return (x + y) % 2 ? [0, 0, 0] : [240, 240, 240];
  return [175, 175, 175];
});
const wmDecoded = decodePng(wmBytes);
samples.push({
  assetId: "synthetic:watermarkPng",
  label: "synthetic_positive",
  groundTruth: "watermark",
  width: wmDecoded.width,
  height: wmDecoded.height,
  sha256: createHash("sha256").update(wmBytes).digest("hex"),
  v1: cornerWatermarkV1(wmDecoded),
  v2: cornerWatermark(wmDecoded),
  analysis: analyzeCornerWatermark(wmDecoded),
});

for (const [assetId, groundTruth, label] of [
  ["ast_1fec3a06-8271-4556-84d4-f2dfa502a696", "clean", "kavya_design_excluded"],
  ["ast_071b82de-0812-42e6-b94a-32443c48cb05", "clean", "kavya_design_excluded"],
  ["ast_251a555c-db75-4bf3-92ce-c37c45712663", "clean", "kavya_3q_excluded"],
  ["ast_7fc24432-6ce5-405a-bea2-bdc8b6b98709", "clean", "arjun_design_pass_control"],
  ["ast_860f31c6-7367-4af0-8751-16f5d96c0112", "clean", "arjun_design_control"],
  ["ast_e285c481-1f15-4283-9f45-a92c8775a322", "clean", "kavya_design_control"],
] as const) {
  addAsset(assetId, label, groundTruth);
}

function metrics(version: "v1" | "v2") {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (const row of samples) {
    const pred = version === "v1" ? row.v1 : row.v2;
    const pos = row.groundTruth === "watermark";
    if (pred && pos) tp += 1;
    else if (pred && !pos) fp += 1;
    else if (!pred && pos) fn += 1;
    else tn += 1;
  }
  return {
    tp,
    fp,
    tn,
    fn,
    precision: tp + fp ? tp / (tp + fp) : null,
    recall: tp + fn ? tp / (tp + fn) : null,
    specificity: tn + fp ? tn / (tn + fp) : null,
    n: samples.length,
  };
}

const payload = {
  createdAt: new Date().toISOString(),
  detectorVersion: WATERMARK_DETECTOR_VERSION,
  limitation:
    "Only one confirmed synthetic watermark positive; TLL Kavya exclusions labelled clean after visual corner audit. No additional labelled production watermarks in repo.",
  samples,
  metrics: { v1: metrics("v1"), v2: metrics("v2") },
};

writeFileSync(join(outDir, "eval-matrix.json"), `${JSON.stringify(payload, null, 2)}\n`);
console.log(JSON.stringify(payload.metrics, null, 2));