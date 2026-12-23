/**
 * Append-only Claude Opus re-QC for PRJ_1147 later-stage deliverables after packet-identity fix.
 * Does not overlap the original ref/design batch on the same batch id; uses batch id containing `corrected`.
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
  ?? `prj_1147_opus_reqc_corrected_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
const runtime = claudeOpusDryRuntime();
const integrityBefore = historicalIntegritySnapshot(projectDir);

const LATER_STAGE = new Set(["prop_reference", "costume_reference", "location_design", "scene_key"]);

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

const evaluations = listEligibleImageAssets(store, project.projectId)
  .filter((asset) => LATER_STAGE.has(asset.deliverableType))
  .map((asset) => {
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
  packetRevision: "entity_code_fix_v1",
  scope: "later_stage_post_packet_fix",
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
  JSON.stringify({ liveBatchId: batchId, packetRevision: manifest.packetRevision, port: 4210, preparedAt: new Date().toISOString() }, null, 2),
);

console.log(JSON.stringify({ batchId, batchDir, counts: manifest.counts, dryRun: manifest.dryRun }, null, 2));