/** Continue Arjun + Kavya re-QC after successful smoke (skips smoke). */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { TLL_TARGET_ASSETS } from "./tll-target-assets.ts";

const batchDir = process.argv.find((_, i, a) => a[i - 1] === "--batch");
if (!batchDir || !process.argv.includes("--execute")) {
  console.error("Usage: --batch <claude-opus-reqc/batchDir> --execute");
  process.exit(1);
}

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const summary = JSON.parse(readFileSync(join(batchDir, "execution-summary.json"), "utf8")) as { ledger: { spentUsd: number; capUsd: number } };
const ledger = new QcBudgetReservationLedger(summary.ledger.capUsd);
ledger.restoreSpent(summary.ledger.spentUsd);

const assets = [TLL_TARGET_ASSETS.CHAR_ARJUN];
const results = [];

for (const assetId of assets) {
  const r = await runOpusImageQc({
    store,
    project,
    assetId,
    persistAssetQc: false,
    budgetLedger: ledger,
    reviewReserveUsd: qcReviewReserveUsd(process.env),
  });
  results.push({ assetId, ...r });
  writeFileSync(join(batchDir, "live", `continue-${assetId}.json`), JSON.stringify(r, null, 2));
  if (!r.ok) break;
}

writeFileSync(join(batchDir, "continue-summary.json"), JSON.stringify({ ledger: ledger.snapshot(), results }, null, 2));
console.log(JSON.stringify({ ledger: ledger.snapshot(), results: results.map((r) => ({ assetId: r.assetId, ok: r.ok, submission: r.ok })) }, null, 2));