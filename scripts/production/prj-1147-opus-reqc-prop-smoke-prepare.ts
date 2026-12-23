/** Smoke re-QC: phone + cassette player with fixed prop packets. */
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { claudeOpusDryRuntime, prepareReQcEvaluation } from "../../src/qc/reqc-batch.ts";

const PROPS = ["PROP_ANANYA_PHONE", "PROP_OLD_CASSETTE_PLAYER"] as const;
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const batchId = `prj_1147_opus_reqc_prop_smoke_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
const runtime = claudeOpusDryRuntime();

const evaluations = PROPS.map((code) => {
  const asset = store.listAssets(project.projectId).find((a) => a.entityCode === code && a.lineage === "current")!;
  const prep = prepareReQcEvaluation({
    store,
    project,
    asset,
    claudeRuntimeReady: runtime.ready,
    budgetAuthorized: true,
    priorSubmissionIds: [],
    reviewerModel: runtime.model,
  });
  return { ...prep, dryRunReady: prep.status === "ready", sourceSha256: prep.targetSha256 };
});

const manifest = { batchId, packetRevision: "entity_code_fix_v1", scope: "prop_smoke", projectId: project.projectId, evaluations, claudeRuntime: runtime };
const batchDir = join(projectDir, "claude-opus-reqc", batchId);
mkdirSync(batchDir, { recursive: true });
writeFileSync(join(batchDir, "batch-manifest.json"), JSON.stringify(manifest, null, 2));
console.log(JSON.stringify({ batchId, manifestPath: join(batchDir, "batch-manifest.json") }, null, 2));