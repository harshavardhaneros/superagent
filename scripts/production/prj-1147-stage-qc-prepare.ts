/**
 * Stage-specific Opus re-QC manifest (controlled pipeline).
 * Usage: npx tsx scripts/production/prj-1147-stage-qc-prepare.ts --stage character_design [--budget-authorized]
 */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema, type AssetRecord } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import {
  claudeOpusDryRuntime,
  historicalIntegritySnapshot,
  listEligibleImageAssets,
  prepareReQcEvaluation,
} from "../../src/qc/reqc-batch.ts";
import type { GalleryStageId } from "../../src/review/prj-1147-gallery-data.ts";
import { qcCategoryToStageId } from "../../src/review/prj-1147-gallery-data.ts";

const STAGE_ALIASES: Record<string, GalleryStageId> = {
  character_design: "character_design",
  character_designs: "character_design",
  reference_views: "character_reference",
  character_reference: "reference_views",
  reference_views: "reference_views",
  expressions: "expressions",
  expression: "expressions",
  costumes: "costumes",
  costume: "costumes",
  props: "props",
  prop: "props",
  locations: "locations",
  location: "locations",
  scene_keys: "scene_keys",
  scene_key: "scene_keys",
};

/** Do not re-queue Opus for assets already frozen in these batches (same sha256). */
const FROZEN_BATCHES_BY_STAGE: Partial<Record<GalleryStageId, string[]>> = {
  costumes: ["prj_1147_opus_reqc_corrected_costumes_v2_2026-12-21_cc36e6e8"],
  props: ["prj_1147_opus_reqc_prop_smoke_2026-12-21_50da9331"],
};

const args = process.argv.slice(2);
const stageArg = args.find((_, i, a) => a[i - 1] === "--stage");
if (!stageArg || !STAGE_ALIASES[stageArg]) {
  console.error("Usage: --stage character_design|character_reference|expressions|costumes|props|locations|scene_keys");
  process.exit(1);
}
const stageId = STAGE_ALIASES[stageArg]!;
const budgetAuthorized = args.includes("--budget-authorized");
const smokeEntity = args.find((_, i, a) => a[i - 1] === "--smoke-entity");
const manifestSlotsOnly = args.includes("--manifest-slots") || stageId === "reference_views";
const smokeStage2 = args.includes("--smoke-stage2");

const STAGE2_SMOKE: Array<{ entityCode: string; view: string }> = [
  { entityCode: "ANANYA", view: "front" },
  { entityCode: "ANANYA", view: "profile" },
  { entityCode: "DOCTOR", view: "back" },
];

process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const stageSlug = stageId.replace(/_/g, "-");
const envBatch = (process.env.EROS_QC_LIVE_BATCH_ID ?? "").trim();
const batchId =
  envBatch && envBatch.includes(`_${stageSlug}_`)
    ? envBatch
    : `prj_1147_opus_reqc_stage_${stageSlug}_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
const runtime = claudeOpusDryRuntime();

function frozenForAsset(asset: AssetRecord): boolean {
  const batches = FROZEN_BATCHES_BY_STAGE[stageId];
  if (!batches?.length) return false;
  const submissionDir = join(projectDir, "qc-verdict-submissions");
  if (!existsSync(submissionDir)) return false;
  return readdirSync(submissionDir)
    .filter((f) => f.endsWith(".json"))
    .some((f) => {
      const sub = JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as {
        batchId?: string;
        verdict?: string;
        packetSnapshot?: { targetId?: string; asset?: { sha256?: string } };
      };
      const snap = sub.packetSnapshot;
      return (
        batches.includes(sub.batchId ?? "")
        && snap?.targetId === asset.assetId
        && snap?.asset?.sha256 === asset.sha256
        && sub.verdict === "pass"
      );
    });
}

function inStage(asset: AssetRecord): boolean {
  return qcCategoryToStageId(asset.deliverableType) === stageId;
}

function pickCanonicalAsset(candidates: AssetRecord[]): AssetRecord | undefined {
  if (!candidates.length) return undefined;
  const current = candidates.filter((a) => a.lineage === "current");
  const pool = current.length ? current : candidates;
  return [...pool].sort((a, b) => b.revision - a.revision || String(b.createdAt).localeCompare(String(a.createdAt)))[0];
}

function assetsFromManifestSlots(): AssetRecord[] {
  const manifestPath = join(projectDir, "deliverable-manifest.json");
  if (!existsSync(manifestPath)) return [];
  const rows = (JSON.parse(readFileSync(manifestPath, "utf8")) as { manifest?: Array<{
    qcCategory: string;
    entityCode: string;
    lookOrViewOrScene: string;
  }> }).manifest ?? [];
  const all = listEligibleImageAssets(store, project.projectId);
  const picked: AssetRecord[] = [];
  for (const row of rows) {
    if (qcCategoryToStageId(row.qcCategory) !== stageId) continue;
    const candidates = all.filter((asset) => {
      if (row.qcCategory === "character_reference_sheet") {
        return asset.deliverableType === "character_reference_sheet"
          && asset.entityCode === row.entityCode
          && asset.view === row.lookOrViewOrScene;
      }
      if (row.qcCategory === "character_design") return asset.entityCode === row.entityCode;
      if (row.qcCategory === "costume_reference") return asset.entityCode === row.lookOrViewOrScene;
      if (row.qcCategory === "prop_reference") return asset.entityCode === row.entityCode;
      if (row.qcCategory === "location_design") return asset.entityCode === row.entityCode;
      return false;
    });
    const canon = pickCanonicalAsset(candidates);
    if (canon) picked.push(canon);
  }
  return picked;
}

let assets = manifestSlotsOnly ? assetsFromManifestSlots() : listEligibleImageAssets(store, project.projectId).filter(inStage);
if (smokeStage2 && stageId === "reference_views") {
  assets = assets.filter((a) => STAGE2_SMOKE.some((s) => s.entityCode === a.entityCode && s.view === a.view));
}
if (smokeEntity) {
  assets = assets.filter((a) => a.entityCode === smokeEntity);
}

const evaluations = assets.map((asset) => {
  if (frozenForAsset(asset)) {
    return {
      evaluationId: `skip_${asset.assetId.slice(4, 12)}`,
      assetId: asset.assetId,
      status: "reviewed" as const,
      statusReason: "Frozen pass from authoritative prior batch; excluded from stage re-run.",
      dryRunReady: false,
      sourceSha256: asset.sha256,
      stageFrozen: true,
    };
  }
  const prep = prepareReQcEvaluation({
    store,
    project,
    asset,
    claudeRuntimeReady: runtime.ready,
    budgetAuthorized,
    priorSubmissionIds: [],
    reviewerModel: runtime.model,
  });
  return {
    ...prep,
    dryRunReady: prep.status === "ready",
    sourceSha256: prep.targetSha256,
    stageFrozen: false,
  };
});

const manifest = {
  batchId,
  packetRevision: "stage_by_stage_v1",
  scope: `stage_${stageId}`,
  stageId,
  projectId: project.projectId,
  createdAt: new Date().toISOString(),
  worldHandoffBinding: project.worldHandoffBinding,
  dryRun: !budgetAuthorized,
  budgetAuthorized,
  claudeRuntime: runtime,
  integrityBefore: historicalIntegritySnapshot(projectDir),
  counts: {
    total: evaluations.length,
    ready: evaluations.filter((e) => e.dryRunReady).length,
    blocked: evaluations.filter((e) => !e.dryRunReady && !("stageFrozen" in e && e.stageFrozen)).length,
    frozen: evaluations.filter((e) => "stageFrozen" in e && e.stageFrozen).length,
  },
  evaluations,
};

const batchDir = join(projectDir, "claude-opus-reqc", batchId);
mkdirSync(batchDir, { recursive: true });
const manifestPath = join(batchDir, "batch-manifest.json");
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ batchId, manifestPath, counts: manifest.counts }, null, 2));