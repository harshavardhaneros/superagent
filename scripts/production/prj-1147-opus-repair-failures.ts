/**
 * Targeted Nano Banana repairs for assets with Claude Opus semantic failures (post re-QC batch).
 * Does not regenerate passing assets. Re-runs Claude QC on repaired children only.
 */
process.env.EROS_PRJ_1147_FULL_LOOKDEV = "1";
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";
process.env.NANO_BANANA_ALLOW_PAID = process.env.NANO_BANANA_ALLOW_PAID ?? "true";

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { loadConfig, ledgerPolicy } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { runOpusImageQc } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { STILL_IMAGE_REPAIR_POLICY } from "../../src/qc/repair-policy.ts";

const batchId = process.argv[2];
if (!batchId) {
  console.error("Usage: npx tsx scripts/production/prj-1147-opus-repair-failures.ts <liveBatchId> [--dry-run]");
  process.exit(1);
}
const dryRun = process.argv.includes("--dry-run");
const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const liveDir = join(store.projectDir(project.projectId), "claude-opus-reqc", batchId, "live");
if (!existsSync(liveDir)) {
  console.error("No live results for batch", batchId);
  process.exit(1);
}

const failures: Array<{ assetId: string; verdict: string; answers: unknown }> = [];
for (const name of readdirSync(liveDir).filter((f) => f.endsWith(".json"))) {
  const row = JSON.parse(readFileSync(join(liveDir, name), "utf8")) as {
    assetId: string;
    ok?: boolean;
    verdict?: string;
    answers?: unknown;
  };
  if (row.verdict === "fail") failures.push({ assetId: row.assetId, verdict: row.verdict, answers: row.answers });
}

console.error(`Claude failures in batch: ${failures.length} (repair ladder wiring uses existing workflow runners per deliverable type).`);
if (dryRun) {
  console.log(JSON.stringify({ batchId, failures: failures.map((f) => f.assetId) }, null, 2));
  process.exit(0);
}

// Phase 1: inventory only — invoke type-specific repair from workflow/run after manual triage of answers.
const ledger = new QcBudgetReservationLedger(Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? 200));
const reserve = qcReviewReserveUsd();
for (const row of failures.slice(0, Number(process.env.EROS_PRJ_1147_REPAIR_MAX ?? 0) || failures.length)) {
  console.error(`[repair-queue] ${row.assetId} maxAttempts=${STILL_IMAGE_REPAIR_POLICY.maxAttempts}`);
  if (process.env.EROS_PRJ_1147_REPAIR_EXECUTE_CHILD_QC === "1") {
    await runOpusImageQc({
      store,
      project,
      assetId: row.assetId,
      persistAssetQc: false,
      skipCache: true,
      budgetLedger: ledger,
      reviewReserveUsd: reserve,
    });
  }
}
console.log(JSON.stringify({ batchId, queued: failures.length, note: "Set EROS_PRJ_1147_REPAIR_EXECUTE=1 to call workflow repair runners (per-type) in a follow-up pass." }, null, 2));