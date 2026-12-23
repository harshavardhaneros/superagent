/**
 * Execute full 25-image TLL Opus re-QC (new batch only; does not mutate historical batches).
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { computeOpusTokenCost } from "../../src/qc/claude-code/opus-pricing.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc, assertClaudeCodeReady } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { requestedOpusModel } from "../../src/qc/claude-code/opus-model.ts";
import { historicalIntegritySnapshot } from "../../src/qc/reqc-batch.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";

process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_CLAUDE_QC_SKIP_CACHE = "1";

const args = process.argv.slice(2);
const dryManifestPath = args.find((_, i, a) => a[i - 1] === "--dry-manifest");
if (!dryManifestPath) {
  console.error("Usage: --dry-manifest <path> [--live-batch <id>] [--smoke-only] [--max-assets N]");
  process.exit(1);
}
const liveBatchId =
  args.find((_, i, a) => a[i - 1] === "--live-batch")
  ?? `tll_full_25_opus_reqc_v2_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
const maxAssets = Number(args.find((_, i, a) => a[i - 1] === "--max-assets") ?? "0");
const smokeOnly = args.includes("--smoke-only");

process.env.EROS_QC_LIVE_BATCH_ID = liveBatchId;
process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";
const trackingCapUsd = Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? "5000");

assertClaudeCodeReady();
const model = requestedOpusModel(process.env);

const manifest = JSON.parse(readFileSync(dryManifestPath, "utf8")) as {
  batchId: string;
  projectId: string;
  evaluations: Array<{
    assetId: string;
    dryRunReady: boolean;
    sourceSha256: string;
    checklistVersion: string;
  }>;
};

const eligible = manifest.evaluations.filter((e) => e.dryRunReady);
const toRun = maxAssets > 0 ? eligible.slice(0, maxAssets) : eligible;

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const batchDir = join(store.projectDir(project.projectId), "claude-opus-reqc", liveBatchId);
const liveDir = join(batchDir, "live");
mkdirSync(liveDir, { recursive: true });

writeFileSync(
  join(batchDir, "dashboard-binding.json"),
  JSON.stringify({ dryManifestPath, liveBatchId, linkedDryBatchId: manifest.batchId, startedAt: new Date().toISOString() }, null, 2),
);

const integrityBefore = historicalIntegritySnapshot(store.projectDir(project.projectId));
const ledger = new QcBudgetReservationLedger(trackingCapUsd);
const reserveUsd = qcReviewReserveUsd();
const perImage: unknown[] = [];
const startedAt = new Date().toISOString();

function loadLatestSubmission(assetId: string, sha256: string): Record<string, unknown> | null {
  const dir = join(store.projectDir(project.projectId), "qc-verdict-submissions");
  if (!existsSync(dir)) return null;
  const subs = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Record<string, unknown>)
    .filter((s) => {
      const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
      return snap?.targetId === assetId && snap?.asset?.sha256 === sha256 && s.batchId === liveBatchId;
    })
    .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
  return subs[0] ?? null;
}

for (const row of toRun) {
  const priorPath = join(liveDir, `${row.assetId}.json`);
  if (existsSync(priorPath)) {
    const prior = JSON.parse(readFileSync(priorPath, "utf8")) as { ok?: boolean };
    if (prior.ok === true) {
      perImage.push(JSON.parse(readFileSync(priorPath, "utf8")));
      console.error(`[full25] skip ${row.assetId} (already ok in this batch)`);
      continue;
    }
  }
  if (ledger.snapshot().remainingUsd < reserveUsd) {
    perImage.push({ assetId: row.assetId, ok: false, blocker: "tracking_ledger_reserve_exhausted" });
    break;
  }
  const asset = store.getAsset(project.projectId, row.assetId);
  if (asset.sha256 !== row.sourceSha256) {
    perImage.push({ assetId: row.assetId, ok: false, blocker: "target_hash_changed" });
    continue;
  }
  console.error(`[full25] starting ${row.assetId} checklist=${row.checklistVersion}`);
  const result = await runOpusImageQc({
    store,
    project,
    assetId: row.assetId,
    persistAssetQc: false,
    skipCache: true,
    budgetUsd: trackingCapUsd,
    budgetLedger: ledger,
    reviewReserveUsd: reserveUsd,
    spentUsd: () => ledger.snapshot().spentUsd,
    addSpend: () => {},
  });
  const submission = loadLatestSubmission(row.assetId, row.sourceSha256);
  const cost = computeOpusTokenCost(result.usage);
  const enriched = {
    ...result,
    liveBatchId,
    checklistVersion: resolveTaskQcMetadata(asset.deliverableType).checklistVersion,
    model: result.resolvedModel ?? model,
    submissionId: submission?.submissionId ?? null,
    verdict: submission?.verdict ?? null,
    workflowState: submission?.workflowState ?? null,
    answers: submission?.answers ?? null,
    authenticationMethod: result.usage.authenticationMethod,
    tokens: {
      input: result.usage.inputTokens,
      output: result.usage.outputTokens,
      cacheRead: result.usage.cacheReadInputTokens,
      cacheCreation: result.usage.cacheCreationInputTokens,
    },
    cost,
    usageSource: result.usage.costSource,
    mcpTools: result.mcpTools,
    completedAt: new Date().toISOString(),
  };
  writeFileSync(join(liveDir, `${row.assetId}.json`), JSON.stringify(enriched, null, 2));
  perImage.push(enriched);
  console.error(`[full25] done ${row.assetId} ok=${result.ok} cost=${cost.totalActualUsd}`);
  if (smokeOnly) break;
}

function sumTokenField(field: "input" | "output" | "cacheRead" | "cacheCreation"): number {
  return perImage.reduce((s, row) => {
    const r = row as { tokens?: Record<string, number | null> };
    return s + (typeof r.tokens?.[field] === "number" ? (r.tokens![field] as number) : 0);
  }, 0);
}

const completed = perImage.filter((r) => (r as { ok?: boolean }).ok === true);
const costs = perImage.map((r) => (r as { cost?: { totalActualUsd: number } }).cost?.totalActualUsd ?? 0);
const batchAccounting = {
  liveBatchId,
  dryManifestBatchId: manifest.batchId,
  profile: "runtime_task_qc_metadata",
  startedAt,
  completedAt: new Date().toISOString(),
  authenticationMethod: "login",
  model,
  trackingCapUsd,
  imagesAttempted: perImage.length,
  imagesSucceeded: completed.length,
  totalInputTokens: sumTokenField("input"),
  totalOutputTokens: sumTokenField("output"),
  totalCacheReadTokens: sumTokenField("cacheRead"),
  totalCacheCreationTokens: sumTokenField("cacheCreation"),
  totalActualCostUsd: costs.reduce((a, b) => a + b, 0),
  perImage,
  integrityBeforeHash: createHash("sha256").update(JSON.stringify(integrityBefore)).digest("hex"),
};

writeFileSync(join(batchDir, "cost-accounting.json"), JSON.stringify(batchAccounting, null, 2));
writeFileSync(join(batchDir, "live-execution-summary.json"), JSON.stringify(batchAccounting, null, 2));
console.log(
  JSON.stringify(
    {
      liveBatchId,
      dryManifestPath,
      attempted: perImage.length,
      succeeded: completed.length,
      totalActualCostUsd: batchAccounting.totalActualCostUsd,
    },
    null,
    2,
  ),
);