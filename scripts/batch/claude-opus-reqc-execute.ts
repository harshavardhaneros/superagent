/**
 * Execute an authorized Claude Opus re-QC batch (paid calls).
 *
 * Requires:
 *   EROS_CLAUDE_QC_BUDGET_AUTHORIZED=1
 *   EROS_CLAUDE_QC_BUDGET_USD=<amount>  (default 2)
 *
 *   node --experimental-strip-types scripts/claude-opus-reqc-execute.ts \
 *     --manifest outputs/claude-opus-reqc/<batchId>/batch-manifest.json \
 *     --execute --max-assets 3
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { QcBudgetReservationLedger } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc, PILOT_BUDGET_USD } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { requestedOpusModel } from "../../src/qc/claude-code/opus-model.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { createHash } from "node:crypto";

const args = process.argv.slice(2);
const execute = args.includes("--execute");
const manifestPath = args.find((_, i, a) => a[i - 1] === "--manifest");
const maxAssets = Number(args.find((_, i, a) => a[i - 1] === "--max-assets") ?? "0");

if (!manifestPath) {
  console.error("Usage: --manifest <path> [--execute] [--max-assets N]");
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  batchId: string;
  projectId?: string;
  kind?: string;
  evaluations: Array<{
    projectId?: string;
    assetId: string;
    status: string;
    dryRunReady?: boolean;
    sourceSha256?: string;
    targetSha256?: string;
    referenceSha256: Record<string, string>;
    expectedReviewerModel: string;
  }>;
};

const budgetUsd = Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? PILOT_BUDGET_USD);
const authorized = process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED === "1";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const fixtureByProject = new Map<string, ReturnType<typeof projectFixtureSchema.parse>>();
for (const path of [
  "fixtures/the-last-letter/project.json",
  "fixtures/first-light-demo/project.json",
  "fixtures/aarav-demo/project.json",
  "fixtures/meera-demo/project.json",
  "fixtures/meera-gating/project.json",
]) {
  try {
    const p = projectFixtureSchema.parse(JSON.parse(readFileSync(path, "utf8")));
    fixtureByProject.set(p.projectId, p);
  } catch {
    // skip
  }
}

const model = requestedOpusModel(process.env);
const budgetLedger = new QcBudgetReservationLedger(budgetUsd);
let spent = 0;
const results: unknown[] = [];

const ready = manifest.evaluations.filter((e) => {
  if (e.status === "ready") return true;
  if (e.dryRunReady && e.status === "ready_dry_run") return true;
  return false;
}).map((e) => ({
  ...e,
  projectId: e.projectId ?? manifest.projectId ?? "THE_LAST_LETTER",
  targetSha256: e.targetSha256 ?? e.sourceSha256 ?? "",
}));
const slice = maxAssets > 0 ? ready.slice(0, maxAssets) : ready;

if (!execute) {
  console.log(JSON.stringify({ dryRun: true, batchId: manifest.batchId, ready: ready.length, wouldRun: slice.length, budgetUsd, authorized }, null, 2));
  process.exit(0);
}

if (!authorized) {
  console.error("Set EROS_CLAUDE_QC_BUDGET_AUTHORIZED=1 before live execution.");
  process.exit(1);
}

for (const row of slice) {
  if (budgetLedger.snapshot().remainingUsd <= 0) {
    results.push({ assetId: row.assetId, skipped: true, reason: "budget_exhausted" });
    break;
  }
  const project = fixtureByProject.get(row.projectId);
  if (!project) {
    results.push({ assetId: row.assetId, ok: false, blocker: "unknown_project_fixture" });
    continue;
  }
  const asset = store.getAsset(row.projectId, row.assetId);
  if (asset.sha256 !== row.targetSha256) {
    results.push({ assetId: row.assetId, ok: false, blocker: "target_hash_changed_since_batch" });
    continue;
  }
  for (const [refId, hash] of Object.entries(row.referenceSha256)) {
    const ref = store.getAsset(row.projectId, refId);
    if (ref.sha256 !== hash) {
      results.push({ assetId: row.assetId, ok: false, blocker: `reference_hash_changed:${refId}` });
      continue;
    }
  }
  if (row.expectedReviewerModel !== model) {
    results.push({ assetId: row.assetId, ok: false, blocker: `model_mismatch_expected_${row.expectedReviewerModel}_got_${model}` });
    continue;
  }

  const result = await runOpusImageQc({
    store,
    project,
    assetId: row.assetId,
    persistAssetQc: false,
    skipCache: process.env.EROS_CLAUDE_QC_SKIP_CACHE === "1",
    budgetUsd,
    budgetLedger,
    spentUsd: () => budgetLedger.snapshot().spentUsd,
    addSpend: (usd) => { spent += usd; },
  });
  results.push(result);
  const runDir = join(store.projectDir(row.projectId), "claude-opus-reqc", manifest.batchId, "live");
  mkdirSync(runDir, { recursive: true });
  writeFileSync(join(runDir, `${row.assetId}.json`), JSON.stringify(result, null, 2));
  if (budgetLedger.snapshot().remainingUsd <= 0) break;
}

const summaryDir = join(config.outputRoot, "claude-opus-reqc", manifest.batchId);
mkdirSync(summaryDir, { recursive: true });
const summaryPath = join(summaryDir, "live-execution-summary.json");
writeFileSync(summaryPath, JSON.stringify({
  batchId: manifest.batchId,
  executedAt: new Date().toISOString(),
  budgetUsd,
  spentUsd: spent,
  results,
  integrityBatchHash: createHash("sha256").update(JSON.stringify(results)).digest("hex"),
}, null, 2));
console.log(JSON.stringify({ summaryPath, spentUsd: spent, ok: results.filter((r) => (r as { ok?: boolean }).ok).length }, null, 2));