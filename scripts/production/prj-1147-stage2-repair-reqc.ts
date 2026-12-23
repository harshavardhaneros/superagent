/**
 * Repair Stage 2 reference-view FAILs (orientation/identity) and re-QC children with Opus.
 * Usage: npx tsx scripts/production/prj-1147-stage2-repair-reqc.ts <stage2LiveBatchId> [--dry-run]
 */
process.env.EROS_PRJ_1147_FULL_LOOKDEV = "1";
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
process.env.NANO_BANANA_ALLOW_PAID = process.env.NANO_BANANA_ALLOW_PAID ?? "true";

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { prj1147ApprovedDesignAssetId } from "../../src/qc/prj-1147-approved-designs.ts";
import { runOpusImageQc } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { runRepairLadderForSlot, type WorkflowDeps } from "../../src/workflows/run.ts";

const batchId = process.argv[2];
const dryRun = process.argv.includes("--dry-run");
if (!batchId) {
  console.error("Usage: prj-1147-stage2-repair-reqc.ts <stage2LiveBatchId> [--dry-run]");
  process.exit(1);
}

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const liveDir = join(store.projectDir(project.projectId), "claude-opus-reqc", batchId, "live");
if (!existsSync(liveDir)) process.exit(1);

const failures: Array<{ assetId: string; entityCode: string; view: string; answers: unknown[] }> = [];
for (const name of readdirSync(liveDir).filter((f) => f.endsWith(".json"))) {
  const row = JSON.parse(readFileSync(join(liveDir, name), "utf8")) as {
    assetId: string;
    verdict?: string;
    answers?: Array<{ item: string; answer: string; evidence: string }>;
  };
  if (row.verdict !== "fail") continue;
  const asset = store.getAsset(project.projectId, row.assetId);
  failures.push({
    assetId: row.assetId,
    entityCode: asset.entityCode,
    view: asset.view ?? "front",
    answers: row.answers ?? [],
  });
}

console.log(JSON.stringify({ batchId, failureCount: failures.length }, null, 2));
if (dryRun || failures.length === 0) process.exit(0);

if (!config.apiKey) {
  console.error("NANO_BANANA_API_KEY required for repairs.");
  process.exit(1);
}

const deps: WorkflowDeps = {
  store,
  imageSize: "2K",
  nano: new NanoBananaClient(config.apiKey),
  vision: null,
};

const ledger = new QcBudgetReservationLedger(Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? 200));
const reserve = qcReviewReserveUsd();
const repairBatchId = `${batchId}_repairs`;
process.env.EROS_QC_LIVE_BATCH_ID = repairBatchId;

const results: unknown[] = [];
for (const fail of failures) {
  const designId = prj1147ApprovedDesignAssetId(fail.entityCode);
  if (!designId) {
    results.push({ slot: fail, status: "blocked", reason: "No Stage 1 approved design mapping." });
    continue;
  }
  console.error(`[stage2-repair] ${fail.entityCode} ${fail.view} parent=${fail.assetId}`);
  const repaired = await runRepairLadderForSlot(deps, project, fail.entityCode, fail.view, {
    authorizeRepair: true,
  });
  const child = repaired.assets.at(-1);
  if (!child || child.assetId === fail.assetId) {
    results.push({ slot: fail, status: repaired.status, message: repaired.message });
    continue;
  }
  const qc = await runOpusImageQc({
    store,
    project,
    assetId: child.assetId,
    persistAssetQc: false,
    skipCache: true,
    budgetLedger: ledger,
    reviewReserveUsd: reserve,
  });
  results.push({
    parentAssetId: fail.assetId,
    childAssetId: child.assetId,
    repairStatus: repaired.status,
    opusOk: qc.ok,
    entityCode: fail.entityCode,
    view: fail.view,
  });
}

writeFileSync(join(store.projectDir(project.projectId), "stage2-repair-results.json"), JSON.stringify({ repairBatchId, results }, null, 2));
console.log(JSON.stringify({ repairBatchId, repaired: results.length }, null, 2));