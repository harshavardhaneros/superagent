/**
 * Prepare append-only Claude Opus re-QC batch (dry-run by default; no paid calls).
 *
 *   node --experimental-strip-types scripts/eros-existing-image-reqc-batch.ts --prepare
 *   node --experimental-strip-types scripts/eros-existing-image-reqc-batch.ts --prepare --budget-authorized
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import {
  claudeOpusDryRuntime,
  historicalIntegritySnapshot,
  listEligibleImageAssets,
  prepareReQcEvaluation,
  type ReQcEvaluationPrep,
} from "../../src/qc/reqc-batch.ts";

const FIXTURES: Array<{ label: string; fixture: string }> = [
  { label: "The Last Letter", fixture: "fixtures/the-last-letter/project.json" },
  { label: "First Light Demo", fixture: "fixtures/first-light-demo/project.json" },
  { label: "Aarav Demo", fixture: "fixtures/aarav-demo/project.json" },
  { label: "Meera Demo", fixture: "fixtures/meera-demo/project.json" },
  { label: "Meera Gating", fixture: "fixtures/meera-gating/project.json" },
];

const args = process.argv.slice(2);
const prepare = args.includes("--prepare") || args.length === 0;
const budgetAuthorized = args.includes("--budget-authorized");

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const batchId = `reqc_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`;
const runtime = claudeOpusDryRuntime();

interface InventoryRow extends ReQcEvaluationPrep {
  filePath: string;
  width: number;
  height: number;
  byteLength: number;
  modelId: string;
  generationStage: string;
}

const inventory: InventoryRow[] = [];
const excluded: Array<{ projectId: string; assetId?: string; reason: string }> = [];
const integrityBefore: Record<string, ReturnType<typeof historicalIntegritySnapshot>> = {};

for (const entry of FIXTURES) {
  if (!existsSync(entry.fixture)) continue;
  const project = projectFixtureSchema.parse(JSON.parse(readFileSync(entry.fixture, "utf8")));
  const projectDir = store.projectDir(project.projectId);
  if (!existsSync(projectDir)) {
    excluded.push({ projectId: project.projectId, reason: "No outputs directory for project." });
    continue;
  }
  integrityBefore[project.projectId] = historicalIntegritySnapshot(projectDir);
  const submissionDir = join(projectDir, "qc-verdict-submissions");
  const priorByAsset = new Map<string, string[]>();
  if (existsSync(submissionDir)) {
    for (const name of readdirSync(submissionDir).filter((f) => f.endsWith(".json"))) {
      const sub = JSON.parse(readFileSync(join(submissionDir, name), "utf8")) as { packetSnapshot?: { targetId?: string } };
      const aid = sub.packetSnapshot?.targetId;
      if (aid) {
        const list = priorByAsset.get(aid) ?? [];
        list.push(name.replace(/\.json$/, ""));
        priorByAsset.set(aid, list);
      }
    }
  }

  for (const asset of listEligibleImageAssets(store, project.projectId)) {
    const assetDir = join(projectDir, "assets", asset.assetId);
    const imagePath = existsSync(join(assetDir, "image.png"))
      ? join(assetDir, "image.png")
      : existsSync(join(assetDir, "image.jpg"))
        ? join(assetDir, "image.jpg")
        : null;
    if (!imagePath) {
      excluded.push({ projectId: project.projectId, assetId: asset.assetId, reason: "Missing image.png/jpg." });
      continue;
    }
    const bytes = readFileSync(imagePath);
    const onDiskHash = createHash("sha256").update(bytes).digest("hex");
    if (onDiskHash !== asset.sha256) {
      excluded.push({ projectId: project.projectId, assetId: asset.assetId, reason: "On-disk hash does not match manifest sha256." });
      continue;
    }

    let prep = prepareReQcEvaluation({
      store,
      project,
      asset,
      claudeRuntimeReady: runtime.ready,
      budgetAuthorized,
      priorSubmissionIds: priorByAsset.get(asset.assetId) ?? [],
      reviewerModel: runtime.model,
    });

    if (!budgetAuthorized && prep.status === "ready") {
      prep = { ...prep, status: "pending_budget_authorization", statusReason: "Batch prepared; live run requires --budget-authorized and execute script." };
    }

    inventory.push({
      ...prep,
      filePath: imagePath,
      width: asset.width,
      height: asset.height,
      byteLength: bytes.length,
      modelId: asset.modelId,
      generationStage: asset.view ?? asset.deliverableType,
    });
  }
}

const manifest = {
  batchId,
  createdAt: new Date().toISOString(),
  dryRun: true,
  budgetAuthorized,
  claudeRuntime: runtime,
  reviewerEnv: {
    EROS_CLAUDE_AUTH: "login",
    EROS_ALLOW_CLAUDE_CODE_QC: "1",
    EROS_SEMANTIC_REVIEWER: "claude_code_opus",
    EROS_CLAUDE_QC_MODEL: runtime.model || "claude-opus-5-5",
  },
  integrityBefore,
  counts: {
    eligible: inventory.length,
    ready: inventory.filter((r) => r.status === "ready").length,
    pending_budget_authorization: inventory.filter((r) => r.status === "pending_budget_authorization").length,
    blocked: inventory.filter((r) => r.status.startsWith("blocked_")).length,
    reviewed: inventory.filter((r) => r.status === "reviewed").length,
    excluded: excluded.length,
  },
  evaluations: inventory,
  excluded,
};

const outRoots = new Set(inventory.map((r) => r.projectId));
for (const projectId of outRoots) {
  const dir = join(store.projectDir(projectId), "claude-opus-reqc", batchId);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "batch-manifest.json"), JSON.stringify({ ...manifest, evaluations: inventory.filter((r) => r.projectId === projectId) }, null, 2));
}
const globalDir = join(config.outputRoot, "claude-opus-reqc", batchId);
mkdirSync(globalDir, { recursive: true });
writeFileSync(join(globalDir, "batch-manifest.json"), JSON.stringify(manifest, null, 2));
writeFileSync(join(globalDir, "integrity-snapshot-before.json"), JSON.stringify(integrityBefore, null, 2));

if (prepare) {
  console.log(JSON.stringify({ batchId, globalDir, counts: manifest.counts, claudeRuntime: runtime }, null, 2));
}