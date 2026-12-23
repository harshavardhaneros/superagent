/**
 * Prepare a NEW dry-run re-QC manifest for TLL look-dev images (v2_simple family).
 * Does NOT call Claude Opus or modify historical qc.json / submissions.
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../apps/production/src/config.ts";
import {
  CHECKLIST_VERSION_CHARACTER_DESIGN,
  CHECKLIST_VERSION_REFERENCE_VIEW,
} from "../../apps/production/src/qc/task-qc-registry.ts";
import { EXPRESSION_QC_CHECKLIST_VERSION } from "../../apps/production/src/qc/expression-checklist.ts";
import {
  claudeOpusDryRuntime,
  historicalIntegritySnapshot,
  prepareReQcEvaluation,
} from "../../apps/production/src/qc/reqc-batch.ts";
import { resolveTaskQcMetadata } from "../../apps/production/src/qc/task-qc-registry.ts";
import { projectFixtureSchema, type AssetRecord } from "../../apps/production/src/schemas.ts";
import { FileAssetStore } from "../../apps/production/src/storage/fs-store.ts";

const LOOK_DEV_TYPES = new Set(["character_design", "character_reference_sheet", "expression_set"]);

const EXPECTED_ITEMS: Record<string, string[]> = {
  character_design: ["design_matches_character_brief", "no_major_visual_defects"],
  character_reference_sheet: ["requested_view_match", "character_identity"],
  expression_set: ["character_identity", "requested_expression_present"],
};

const EXPECTED_VERSION: Record<string, string> = {
  character_design: CHECKLIST_VERSION_CHARACTER_DESIGN,
  character_reference_sheet: CHECKLIST_VERSION_REFERENCE_VIEW,
  expression_set: EXPRESSION_QC_CHECKLIST_VERSION,
};

function characterName(project: ReturnType<typeof projectFixtureSchema.parse>, code: string): string {
  return project.characters.find((c) => c.code === code)?.name ?? code;
}

function stageLabel(asset: AssetRecord): string {
  if (asset.deliverableType === "character_reference_sheet") return asset.view ?? "reference_view";
  if (asset.deliverableType === "expression_set") return asset.view ?? "expression";
  return "design";
}

function checklistBlockingReason(
  project: ReturnType<typeof projectFixtureSchema.parse>,
  asset: AssetRecord,
): string | undefined {
  const meta = resolveTaskQcMetadata(asset.deliverableType);
  const version = meta.checklistVersion;
  const expected = EXPECTED_VERSION[asset.deliverableType];
  if (!expected || version !== expected) {
    return `Wrong checklist version: expected ${expected}, registry ${version}`;
  }
  return undefined;
}

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const batchId = `tll_v2_simple_reqc_dry_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`;
const batchDir = join(projectDir, "claude-opus-reqc", batchId);
const runtime = claudeOpusDryRuntime();

const assets = store
  .listAssets(project.projectId)
  .filter((a) => a.lineage === "current" && LOOK_DEV_TYPES.has(a.deliverableType))
  .sort((a, b) => a.deliverableType.localeCompare(b.deliverableType) || a.entityCode.localeCompare(b.entityCode) || (a.view ?? "").localeCompare(b.view ?? ""));

const byType = {
  character_design: assets.filter((a) => a.deliverableType === "character_design"),
  character_reference_sheet: assets.filter((a) => a.deliverableType === "character_reference_sheet"),
  expression_set: assets.filter((a) => a.deliverableType === "expression_set"),
};

const evaluations = assets.map((asset) => {
  const checklistBlock = checklistBlockingReason(project, asset);
  const prep = prepareReQcEvaluation({
    store,
    project,
    asset,
    claudeRuntimeReady: true,
    budgetAuthorized: true,
    priorSubmissionIds: [],
    reviewerModel: runtime.model || "claude-opus-5-5",
  });
  const versionBlock = checklistBlock;
  const status = versionBlock ? "blocked_invalid_checklist" : prep.status === "ready" ? "ready_dry_run" : prep.status;
  const statusReason = versionBlock ?? prep.statusReason;
  const dryRunReady = Boolean(!versionBlock && prep.packetId.length > 0 && prep.status === "ready");
  return {
    assetId: asset.assetId,
    characterCode: asset.entityCode,
    characterName: characterName(project, asset.entityCode),
    stage: stageLabel(asset),
    deliverableType: asset.deliverableType,
    sourceSha256: asset.sha256,
    referenceAssetIds: asset.referenceAssetIds,
    referenceSha256: prep.referenceSha256,
    checklistVersion: prep.checklistVersion,
    checklistId: prep.checklistId,
    expectedSemanticItems: EXPECTED_ITEMS[asset.deliverableType],
    packetId: prep.packetId,
    expectedReviewerModel: prep.expectedReviewerModel,
    expectedMcpTools: ["eros_qc_get_packet", "eros_qc_submit_verdict"],
    dryRunReady,
    liveExecutionEligible: dryRunReady && runtime.ready,
    blockingReasons: [versionBlock, prep.status !== "ready" ? prep.statusReason : undefined].filter(Boolean),
    status,
    statusReason,
    pictureDelivery: prep.pictureDelivery,
    technicalHardFailures: prep.technicalHardFailures,
    priorQcVerdict: asset.qcStatus,
  };
});

mkdirSync(batchDir, { recursive: true });
const manifest = {
  batchId,
  kind: "dry_run_manifest",
  executeAuthorized: false,
  projectId: project.projectId,
  scope: "THE_LAST_LETTER look-dev v2_simple re-QC (design + reference views + expressions)",
  createdAt: new Date().toISOString(),
  inventoryCounts: {
    character_design: byType.character_design.length,
    character_reference_sheet: byType.character_reference_sheet.length,
    expression_set: byType.expression_set.length,
    total: assets.length,
  },
  expectedTotals: { character_design: 6, reference_views: 9, expressions: 10, total: 25 },
  claudeRuntime: runtime,
  integrityBefore: historicalIntegritySnapshot(projectDir),
  evaluations,
};

const manifestPath = join(batchDir, "batch-manifest.json");
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
writeFileSync(join(config.outputRoot, "claude-opus-reqc", `${batchId}-manifest-path.txt`), batchDir);
writeFileSync(
  join(batchDir, "integrity-after-prepare.sha256"),
  createHash("sha256").update(JSON.stringify(historicalIntegritySnapshot(projectDir))).digest("hex"),
);

console.log(
  JSON.stringify(
    {
      batchId,
      manifestPath,
      inventory: manifest.inventoryCounts,
      dryRunReady: evaluations.filter((e) => e.dryRunReady).length,
      liveBlocked: evaluations.filter((e) => !e.liveExecutionEligible).length,
    },
    null,
    2,
  ),
);