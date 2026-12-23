/**
 * Prepare dry-run manifest for full 25-image TLL Opus re-QC (watermark v2 + canonical design refs).
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../apps/production/src/config.ts";
import { CHARACTER_DESIGN_QC_CHECKLIST_VERSION } from "../../apps/production/src/qc/character-design-checklist.ts";
import { EXPRESSION_QC_CHECKLIST_VERSION } from "../../apps/production/src/qc/expression-checklist.ts";
import { analyzeCornerWatermark } from "../../apps/production/src/qc/pixels.ts";
import {
  claudeOpusDryRuntime,
  historicalIntegritySnapshot,
  prepareReQcEvaluation,
} from "../../apps/production/src/qc/reqc-batch.ts";
import { REFERENCE_VIEW_QC_CHECKLIST_VERSION } from "../../apps/production/src/qc/reference-view-semantic.ts";
import {
  QC_CHECKLIST_PROFILE_FULL_25_OPUS_REQC,
  resolveCharacterDesignChecklistVersion,
} from "../../apps/production/src/qc/task-qc-registry.ts";
import { TLL_CANONICAL_APPROVED_DESIGN } from "../../apps/production/src/qc/tll-canonical-design.ts";
import { decodePng } from "../../apps/production/src/image/png.ts";
import { measureImage } from "../../apps/production/src/qc/review.ts";
import { technicalChecks } from "../../apps/production/src/qc/technical-v2.ts";
import { projectFixtureSchema, type AssetRecord } from "../../apps/production/src/schemas.ts";
import { FileAssetStore } from "../../apps/production/src/storage/fs-store.ts";

process.env.EROS_QC_CHECKLIST_PROFILE = QC_CHECKLIST_PROFILE_FULL_25_OPUS_REQC;
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";

const EXPECTED_ITEMS: Record<string, string[]> = {
  character_design: ["character_traits_and_marks", "character_design_consistency"],
  character_reference_sheet: ["requested_view_match", "character_identity"],
  expression_set: ["character_identity", "requested_expression_present"],
};

const LOOK_DEV_TYPES = new Set(["character_design", "character_reference_sheet", "expression_set"]);

function characterName(project: ReturnType<typeof projectFixtureSchema.parse>, code: string): string {
  return project.characters.find((c) => c.code === code)?.name ?? code;
}

function stageLabel(asset: AssetRecord): string {
  if (asset.deliverableType === "character_reference_sheet") return asset.view ?? "reference_view";
  if (asset.deliverableType === "expression_set") return asset.view ?? "expression";
  return "design";
}

function sortAssets(assets: AssetRecord[]): AssetRecord[] {
  const order = (a: AssetRecord) => {
    if (a.deliverableType === "character_design") return `0:${a.entityCode}:${a.assetId}`;
    if (a.deliverableType === "character_reference_sheet") return `1:${a.entityCode}:${a.view ?? ""}`;
    return `2:${a.entityCode}:${a.view ?? ""}`;
  };
  return [...assets].sort((a, b) => order(a).localeCompare(order(b)));
}

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);

let batchId = `tll_full_25_opus_reqc_v2_2026-12-18`;
if (existsSync(join(projectDir, "claude-opus-reqc", batchId))) {
  batchId = `${batchId}_${randomUUID().slice(0, 8)}`;
}
const batchDir = join(projectDir, "claude-opus-reqc", batchId);
const runtime = claudeOpusDryRuntime();

const assets = sortAssets(
  store.listAssets(project.projectId).filter((a) => a.lineage === "current" && LOOK_DEV_TYPES.has(a.deliverableType)),
);

if (assets.length !== 25) {
  console.error(JSON.stringify({ error: "inventory_mismatch", count: assets.length }));
  process.exit(1);
}

const canonicalDesign: Record<string, { assetId: string; sha256: string; approval: string }> = {};
for (const [code, id] of Object.entries(TLL_CANONICAL_APPROVED_DESIGN)) {
  const a = store.getAsset(project.projectId, id);
  canonicalDesign[code] = { assetId: id, sha256: a.sha256, approval: a.approval.state };
}

const evaluations = assets.map((asset) => {
  const bytes = store.readBytes(asset);
  const measured = measureImage(bytes, asset.mimeType);
  const technical = technicalChecks({ measured, aspectRatio: "3:4", sceneMean: null });
  let watermarkEvidence: ReturnType<typeof analyzeCornerWatermark> | undefined;
  try {
    if (asset.mimeType === "image/png") watermarkEvidence = analyzeCornerWatermark(decodePng(bytes));
  } catch {
    /* optional */
  }
  const prep = prepareReQcEvaluation({
    store,
    project,
    asset,
    claudeRuntimeReady: true,
    budgetAuthorized: true,
    priorSubmissionIds: [],
    reviewerModel: runtime.model || "claude-opus-5-5",
  });
  const version = resolveCharacterDesignChecklistVersion();
  const expectedItems = EXPECTED_ITEMS[asset.deliverableType];
  const versionOk =
    asset.deliverableType === "character_design"
      ? version === CHARACTER_DESIGN_QC_CHECKLIST_VERSION
      : asset.deliverableType === "character_reference_sheet"
        ? prep.checklistVersion === REFERENCE_VIEW_QC_CHECKLIST_VERSION
        : prep.checklistVersion === EXPRESSION_QC_CHECKLIST_VERSION;
  const versionBlock = versionOk ? undefined : `Checklist version mismatch for ${asset.assetId}`;
  const dryRunReady = Boolean(!versionBlock && prep.packetId && prep.status === "ready");
  return {
    assetId: asset.assetId,
    characterCode: asset.entityCode,
    characterName: characterName(project, asset.entityCode),
    stage: stageLabel(asset),
    deliverableType: asset.deliverableType,
    sourceSha256: asset.sha256,
    canonicalIdentityDesignId: TLL_CANONICAL_APPROVED_DESIGN[asset.entityCode] ?? null,
    referenceAssetIds: asset.referenceAssetIds,
    referenceSha256: prep.referenceSha256,
    checklistVersion: prep.checklistVersion,
    checklistId: prep.checklistId,
    expectedSemanticItems: expectedItems,
    packetId: prep.packetId,
    expectedReviewerModel: prep.expectedReviewerModel,
    dryRunReady,
    liveExecutionEligible: dryRunReady && runtime.ready,
    blockingReasons: [versionBlock, prep.status !== "ready" ? prep.statusReason : undefined].filter(Boolean),
    status: versionBlock ? "blocked_invalid_checklist" : prep.status === "ready" ? "ready_dry_run" : prep.status,
    statusReason: versionBlock ?? prep.statusReason,
    pictureDelivery: prep.pictureDelivery,
    technicalHardFailures: prep.technicalHardFailures,
    technicalMeasurement: {
      watermarkDetectorVersion: measured.watermarkDetectorVersion ?? null,
      watermark: measured.watermark ?? null,
      corners: watermarkEvidence?.corners ?? null,
      technical,
    },
    priorQcVerdict: asset.qcStatus,
  };
});

mkdirSync(batchDir, { recursive: true });
const manifest = {
  batchId,
  kind: "dry_run_manifest",
  profile: QC_CHECKLIST_PROFILE_FULL_25_OPUS_REQC,
  executeAuthorized: false,
  projectId: project.projectId,
  scope: "THE_LAST_LETTER full 25 Opus re-QC (v2 watermark + opus design checklist + canonical identity)",
  createdAt: new Date().toISOString(),
  canonicalApprovedDesign: canonicalDesign,
  inventoryCounts: {
    character_design: assets.filter((a) => a.deliverableType === "character_design").length,
    character_reference_sheet: assets.filter((a) => a.deliverableType === "character_reference_sheet").length,
    expression_set: assets.filter((a) => a.deliverableType === "expression_set").length,
    total: assets.length,
  },
  expectedTotals: { character_design: 6, reference_views: 9, expressions: 10, total: 25 },
  claudeRuntime: runtime,
  integrityBefore: historicalIntegritySnapshot(projectDir),
  evaluations,
};

writeFileSync(join(batchDir, "batch-manifest.json"), JSON.stringify(manifest, null, 2));
writeFileSync(join(batchDir, "technical-v2-preread.json"), JSON.stringify(evaluations.map((e) => ({
  assetId: e.assetId,
  technicalHardFailures: e.technicalHardFailures,
  watermarkDetectorVersion: e.technicalMeasurement.watermarkDetectorVersion,
  watermark: e.technicalMeasurement.watermark,
})), null, 2));
writeFileSync(join(config.outputRoot, "claude-opus-reqc", `${batchId}-manifest-path.txt`), batchDir);

console.log(
  JSON.stringify(
    {
      batchId,
      manifestPath: join(batchDir, "batch-manifest.json"),
      dryRunReady: evaluations.filter((e) => e.dryRunReady).length,
      excluded: evaluations.filter((e) => !e.dryRunReady).length,
      canonicalDesign,
    },
    null,
    2,
  ),
);