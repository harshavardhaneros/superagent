/** Re-QC PRJ_1147 costumes after g1_only reference attachment fix in qcApprovedReferences. */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { claudeOpusDryRuntime, listEligibleImageAssets, prepareReQcEvaluation } from "../../src/qc/reqc-batch.ts";

process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const batchId = process.env.EROS_QC_LIVE_BATCH_ID
  ?? `prj_1147_opus_reqc_corrected_costumes_v2_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
const runtime = claudeOpusDryRuntime();

const evaluations = listEligibleImageAssets(store, project.projectId)
  .filter((a) => a.deliverableType === "costume_reference")
  .map((asset) =>
    prepareReQcEvaluation({
      store,
      project,
      asset,
      claudeRuntimeReady: runtime.ready,
      budgetAuthorized: process.argv.includes("--budget-authorized"),
      priorSubmissionIds: [],
      reviewerModel: runtime.model,
    }),
  )
  .map((prep) => ({ ...prep, dryRunReady: prep.status === "ready", sourceSha256: prep.targetSha256 }));

const manifest = {
  batchId,
  packetRevision: "costume_refs_g1_qc_v2",
  scope: "costume_reqc_with_attached_reference_views",
  projectId: project.projectId,
  createdAt: new Date().toISOString(),
  budgetAuthorized: process.argv.includes("--budget-authorized"),
  claudeRuntime: runtime,
  counts: {
    total: evaluations.length,
    eligible: evaluations.filter((e) => e.dryRunReady).length,
    blocked: evaluations.filter((e) => !e.dryRunReady).length,
  },
  evaluations,
};

const batchDir = join(projectDir, "claude-opus-reqc", batchId);
mkdirSync(batchDir, { recursive: true });
writeFileSync(join(batchDir, "batch-manifest.json"), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ batchId, batchDir, counts: manifest.counts }, null, 2));