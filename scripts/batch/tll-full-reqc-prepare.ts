/** Prepare manifest for all eligible THE_LAST_LETTER image assets. */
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
} from "../../src/qc/reqc-batch.ts";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const batchId = `tll_full_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`;
const projectDir = store.projectDir(project.projectId);
const batchDir = join(projectDir, "claude-opus-reqc", batchId);
const runtime = claudeOpusDryRuntime();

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
    budgetAuthorized: true,
    priorSubmissionIds: priorByAsset.get(asset.assetId) ?? [],
    reviewerModel: runtime.model,
  });
  return {
    projectId: project.projectId,
    assetId: asset.assetId,
    entityCode: asset.entityCode,
    deliverableType: asset.deliverableType,
    stage: asset.view ?? asset.deliverableType,
    ...prep,
  };
});

mkdirSync(batchDir, { recursive: true });
const manifest = {
  batchId,
  projectId: project.projectId,
  scope: "THE_LAST_LETTER all current image assets",
  createdAt: new Date().toISOString(),
  claudeRuntime: runtime,
  integrityBefore: historicalIntegritySnapshot(projectDir),
  evaluations,
};
writeFileSync(join(batchDir, "batch-manifest.json"), JSON.stringify(manifest, null, 2));
writeFileSync(join(config.outputRoot, "claude-opus-reqc", `${batchId}-manifest-path.txt`), batchDir);

console.log(JSON.stringify({
  batchId,
  manifestPath: join(batchDir, "batch-manifest.json"),
  total: evaluations.length,
  ready: evaluations.filter((e) => e.status === "ready").length,
}, null, 2));