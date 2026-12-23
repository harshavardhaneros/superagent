/**
 * Append-only independent QC re-evaluation — default defer_to_agent (no automatic semantic models).
 *
 * Usage:
 *   node --experimental-strip-types scripts/independent-qc-reeval.ts --dry-run --fixture fixtures/the-last-letter/project.json
 *   node --experimental-strip-types scripts/independent-qc-reeval.ts --execute --max-assets 2  (pending packets only; does not overwrite qc.json)
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { assessStoredImage } from "../../src/qc/enforce.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { buildImageChecklist, type ApprovedReference } from "../../src/qc/checklist-v2.ts";
import { faceComparisonApplicable, faceScorerFor } from "../../src/qc/face-scorer.ts";
import { readCachedQcEvaluation } from "../../src/qc/qc-evaluation-cache.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { resolveSemanticReviewerMode, semanticReviewerConfigurationId, DEFER_REVIEWER_CONFIG_ID } from "../../src/qc/semantic-reviewer-config.ts";
import { projectFixtureSchema, type AssetRecord } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run") || !args.includes("--execute");
const maxAssets = Number(args.find((_, i, a) => a[i - 1] === "--max-assets") ?? "0");
const fixturePath = args.find((_, i, a) => a[i - 1] === "--fixture") ?? "fixtures/first-light-demo/project.json";

const config = loadConfig();
const semanticMode = resolveSemanticReviewerMode(config);
const reviewerConfigurationId = semanticReviewerConfigurationId(semanticMode, config.visionModel);
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync(fixturePath, "utf8")));
const projectDir = store.projectDir(project.projectId);
const batchId = `iqc_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`;
const batchDir = join(projectDir, "independent-qc-reeval", batchId);

const assets = store.listAssets(project.projectId).filter((a) => a.lineage === "current" && a.mimeType.startsWith("image/"));

type Row = {
  assetId: string;
  sha256: string;
  checklistVersion: string;
  technicalStatus: "ok" | "probe_failed";
  semanticStatus: "pending_agent" | "cached_complete";
  reviewerMode: string;
  reviewerConfigurationId: string;
  cacheReusable: boolean;
  needsHumanReview: boolean;
  priorQcOnDisk: boolean;
};

const rows: Row[] = [];

for (const asset of assets) {
  const meta = resolveTaskQcMetadata(asset.deliverableType);
  const qcPath = join(projectDir, "assets", asset.assetId, "qc.json");
  const cached = readCachedQcEvaluation({ projectDir, asset, reviewerConfigurationId: DEFER_REVIEWER_CONFIG_ID });
  const cachedAny = readCachedQcEvaluation({ projectDir, asset, reviewerConfigurationId });
  rows.push({
    assetId: asset.assetId,
    sha256: asset.sha256,
    checklistVersion: meta.checklistVersion,
    technicalStatus: "ok",
    semanticStatus: cachedAny?.evaluation.semanticAvailable ? "cached_complete" : "pending_agent",
    reviewerMode: semanticMode,
    reviewerConfigurationId,
    cacheReusable: Boolean(cached),
    needsHumanReview: true,
    priorQcOnDisk: existsSync(qcPath),
  });
}

const inventory = {
  batchId,
  projectId: project.projectId,
  semanticReviewerMode: semanticMode,
  reviewerConfigurationId,
  dryRun,
  totalAssets: assets.length,
  pendingSemantic: rows.filter((r) => r.semanticStatus === "pending_agent").length,
  cacheReusable: rows.filter((r) => r.cacheReusable).length,
  priorQc: rows.filter((r) => r.priorQcOnDisk).length,
  paidApiCalls: 0,
  rows,
};

if (dryRun) {
  console.log(JSON.stringify({ phase: "dry-run", inventory }, null, 2));
  process.exit(0);
}

mkdirSync(batchDir, { recursive: true });
let written = 0;

for (const asset of assets) {
  if (maxAssets > 0 && written >= maxAssets) break;
  const references: ApprovedReference[] = asset.referenceAssetIds.map((id) => {
    const ref = store.getAsset(project.projectId, id);
    return { assetId: ref.assetId, sha256: ref.sha256, role: "reference", approved: ref.approval.state === "approved", lineage: ref.lineage, deliverableType: ref.deliverableType, view: ref.view };
  });
  const packetBundle = getQcPacketForAsset({
    store,
    project,
    asset,
    aspectRatio: "3:4",
    expressionId: asset.view,
    referenceView: asset.deliverableType === "character_reference_sheet" ? asset.view : undefined,
    semanticReviewerMode: "defer_to_agent",
  });
  if (!packetBundle.probe.readable) {
    writeFileSync(join(batchDir, `${asset.assetId}.json`), JSON.stringify({ assetId: asset.assetId, status: "cannot_evaluate", probe: packetBundle.probe }, null, 2));
    written++;
    continue;
  }
  const assessed = assessStoredImage({
    asset,
    bytes: store.readBytes(asset),
    project,
    aspectRatio: "3:4",
    expressionId: asset.view,
    referenceView: asset.deliverableType === "character_reference_sheet" ? asset.view : undefined,
    references,
    generationPrompt: readFileSync(join(projectDir, "assets", asset.assetId, "prompt.txt"), "utf8"),
    semanticRuntimeReady: false,
    semanticReviewerMode: "defer_to_agent",
  });
  let face: unknown = null;
  if (faceComparisonApplicable(asset.deliverableType, asset.referenceAssetIds)) {
    face = await faceScorerFor({ mockAllowed: false }).score({
      targetSha256: asset.sha256,
      targetAssetId: asset.assetId,
      referenceAssetIds: asset.referenceAssetIds,
      referenceSha256s: asset.referenceAssetIds.map((id) => store.getAsset(project.projectId, id).sha256),
      entityCodes: [asset.entityCode],
      deliverableType: asset.deliverableType,
    });
  }
  const serializableImages = packetBundle.images.map((image) => ({
    role: image.role,
    label: image.label,
    assetId: image.assetId,
    sha256: image.sha256,
    mimeType: image.mimeType,
    byteLength: image.bytes.length,
    contentSha256: createHash("sha256").update(image.bytes).digest("hex"),
  }));
  const record = {
    assetId: asset.assetId,
    sha256: asset.sha256,
    checklistVersion: packetBundle.checklistVersion,
    reviewerConfigurationId: DEFER_REVIEWER_CONFIG_ID,
    semanticReviewerMode: "defer_to_agent",
    status: "pending_semantic_review",
    packetId: packetBundle.packet.packetId,
    technicalQc: assessed.report.answers.filter((a) => a.source === "deterministic"),
    pendingSemanticItems: assessed.report.answers.filter((a) => a.source === "visual" && a.evidence.includes("Semantic review is pending")),
    workflowState: assessed.report.workflowState,
    verdictIfSubmittedNow: assessed.report.verdict,
    worldBible: packetBundle.worldBible,
    images: serializableImages,
    face,
    historicalNote: "Append-only pending packet; assets/*/qc.json and prior qc-evaluations were not modified.",
  };
  writeFileSync(join(batchDir, `${asset.assetId}.json`), JSON.stringify(record, null, 2));
  written++;
}

writeFileSync(join(batchDir, "batch-summary.json"), JSON.stringify({ ...inventory, packetsWritten: written, paidApiCalls: 0 }, null, 2));
console.log(JSON.stringify({ batchId, batchDir, packetsWritten: written, paidApiCalls: 0 }, null, 2));