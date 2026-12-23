/**
 * Build dry/live manifest for append-only Claude Opus re-QC on existing PRJ_1147_CALL images.
 */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import {
  claudeOpusDryRuntime,
  historicalIntegritySnapshot,
  listEligibleImageAssets,
  prepareReQcEvaluation,
} from "../../src/qc/reqc-batch.ts";

process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";

const budgetAuthorized = process.argv.includes("--budget-authorized");
const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const batchId = process.env.EROS_QC_LIVE_BATCH_ID
  ?? `prj_1147_opus_reqc_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
const runtime = claudeOpusDryRuntime();
const integrityBefore = historicalIntegritySnapshot(projectDir);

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

const evaluations = listEligibleImageAssets(store, project.projectId).map((asset) => {
  const prep = prepareReQcEvaluation({
    store,
    project,
    asset,
    claudeRuntimeReady: runtime.ready,
    budgetAuthorized,
    priorSubmissionIds: priorByAsset.get(asset.assetId) ?? [],
    reviewerModel: runtime.model,
  });
  return {
    ...prep,
    dryRunReady: prep.status === "ready",
    sourceSha256: prep.targetSha256,
  };
});

const manifest = {
  batchId,
  projectId: project.projectId,
  createdAt: new Date().toISOString(),
  worldHandoffBinding: project.worldHandoffBinding,
  dryRun: !budgetAuthorized,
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
    eligible: evaluations.filter((e) => e.dryRunReady).length,
    blocked: evaluations.filter((e) => !e.dryRunReady).length,
    total: evaluations.length,
  },
  evaluations,
};

const batchDir = join(projectDir, "claude-opus-reqc", batchId);
mkdirSync(batchDir, { recursive: true });
writeFileSync(join(batchDir, "batch-manifest.json"), JSON.stringify(manifest, null, 2));
writeFileSync(
  join(batchDir, "dashboard-binding.json"),
  JSON.stringify({ liveBatchId: batchId, projectId: project.projectId, preparedAt: manifest.createdAt }, null, 2),
);
console.log(JSON.stringify({ batchId, batchDir, manifestPath: join(batchDir, "batch-manifest.json"), counts: manifest.counts }, null, 2));