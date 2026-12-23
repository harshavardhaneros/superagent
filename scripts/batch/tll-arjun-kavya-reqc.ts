/**
 * Targeted THE LAST LETTER re-QC: latest Kavya + Arjun expression images only.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { QcBudgetReservationLedger } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc, PILOT_BUDGET_USD } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { reviewerHostStatus } from "../../src/qc/reviewer-host.ts";
import { prepareReQcEvaluation, historicalIntegritySnapshot } from "../../src/qc/reqc-batch.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { TLL_TARGET_ASSETS } from "./tll-target-assets.ts";

async function main() {
const args = process.argv.slice(2);
const execute = args.includes("--execute");
const fixturePath = "fixtures/the-last-letter/project.json";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync(fixturePath, "utf8")));
const batchId = `tll_ak_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`;
const batchDir = join(store.projectDir(project.projectId), "claude-opus-reqc", batchId);

const budgetUsd = Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? "3");
const authorized = process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED === "1";
const host = reviewerHostStatus({ ...process.env, EROS_ALLOW_CLAUDE_CODE_QC: "1" });

const assetIds = Object.values(TLL_TARGET_ASSETS);
const evaluations = assetIds.map((assetId) => {
  const asset = store.getAsset(project.projectId, assetId);
  return prepareReQcEvaluation({
    store,
    project,
    asset,
    claudeRuntimeReady: host.state === "claude_code_opus_ready",
    budgetAuthorized: authorized || !execute,
    reviewerModel: host.state === "claude_code_opus_ready" ? host.model : undefined,
  });
});

const manifest = {
  batchId,
  scope: "THE_LAST_LETTER Arjun Dev + Kavya Raman only",
  assetIds,
  budgetUsd,
  budgetAuthorized: authorized,
  claudeRuntime: host,
  integrityBefore: historicalIntegritySnapshot(store.projectDir(project.projectId)),
  evaluations,
};

mkdirSync(batchDir, { recursive: true });
writeFileSync(join(batchDir, "batch-manifest.json"), JSON.stringify(manifest, null, 2));

if (!execute) {
  console.log(JSON.stringify({
    dryRun: true,
    batchId,
    batchDir,
    budgetUsd,
    authorized,
    host,
    evaluations: evaluations.map((e) => ({
      assetId: e.assetId,
      status: e.status,
      packetId: e.packetId,
      pictures: e.pictureDelivery.length,
    })),
  }, null, 2));
  process.exit(0);
}

if (!authorized) {
  console.error("Set EROS_CLAUDE_QC_BUDGET_AUTHORIZED=1 for live execution.");
  process.exit(1);
}

if (host.state !== "claude_code_opus_ready") {
  console.error("Claude Opus reviewer not ready:", host);
  process.exit(1);
}

const budgetLedger = new QcBudgetReservationLedger(budgetUsd);
let spent = 0;
const results: unknown[] = [];
mkdirSync(join(batchDir, "live"), { recursive: true });

for (const ev of evaluations) {
  if (ev.status !== "ready") {
    results.push({ assetId: ev.assetId, skipped: true, reason: ev.status });
    continue;
  }
  if (budgetLedger.snapshot().remainingUsd <= 0) {
    results.push({ assetId: ev.assetId, skipped: true, reason: "budget_exhausted" });
    break;
  }
  const asset = store.getAsset(project.projectId, ev.assetId);
  if (asset.sha256 !== ev.targetSha256) {
    results.push({ assetId: ev.assetId, ok: false, blocker: "hash_mismatch" });
    break;
  }
  const result = await runOpusImageQc({
    store,
    project,
    assetId: ev.assetId,
    persistAssetQc: false,
    budgetUsd,
    budgetLedger,
    spentUsd: () => budgetLedger.snapshot().spentUsd,
    addSpend: (usd) => { spent += usd; },
  });
  results.push(result);
  writeFileSync(join(batchDir, "live", `${ev.assetId}.json`), JSON.stringify(result, null, 2));
  if (!result.ok) break;
}

const integrityAfter = historicalIntegritySnapshot(store.projectDir(project.projectId));
writeFileSync(join(batchDir, "execution-summary.json"), JSON.stringify({
  batchId,
  spentUsd: spent,
  budgetUsd,
  results,
  integrityAfter,
  integrityBefore: manifest.integrityBefore,
  integrityBatchHash: createHash("sha256").update(JSON.stringify(manifest.integrityBefore)).digest("hex"),
}, null, 2));

console.log(JSON.stringify({ batchId, spentUsd: spent, budgetUsd, results }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});