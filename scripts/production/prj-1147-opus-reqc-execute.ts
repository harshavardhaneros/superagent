/**
 * Claude Opus re-QC on existing PRJ_1147_CALL images (append-only; Gemini qc.json preserved).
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
import { reviewerHostStatus } from "../../src/qc/reviewer-host.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { acquireLiveQcLock } from "../../src/qc/live-qc-lock.ts";

process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";
process.env.EROS_CLAUDE_QC_SKIP_CACHE = "1";
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";

function appendLog(path: string, line: Record<string, unknown>) {
  writeFileSync(path, `${JSON.stringify({ at: new Date().toISOString(), ...line })}\n`, { flag: "a" });
}

const args = process.argv.slice(2);
const manifestPath = args.find((_, i, a) => a[i - 1] === "--manifest");
if (!manifestPath) {
  console.error("Usage: --manifest outputs/PRJ_1147_CALL/claude-opus-reqc/<batch>/batch-manifest.json [--max-assets N] [--smoke-only]");
  process.exit(1);
}
const maxAssets = Number(args.find((_, i, a) => a[i - 1] === "--max-assets") ?? "0");
const smokeOnly = args.includes("--smoke-only");

const host = reviewerHostStatus(process.env);
if (host.state !== "claude_code_opus_ready") {
  console.error(JSON.stringify({ ok: false, reason: host.state === "reviewer_unavailable" ? host.reason : host }, null, 2));
  process.exit(1);
}

assertClaudeCodeReady();
const model = requestedOpusModel(process.env);
process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";
const trackingCapUsd = Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? "500");

const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
  batchId: string;
  projectId: string;
  integrityBefore: ReturnType<typeof historicalIntegritySnapshot>;
  evaluations: Array<{ assetId: string; dryRunReady: boolean; sourceSha256: string; checklistVersion: string }>;
};

const liveBatchId = process.env.EROS_QC_LIVE_BATCH_ID ?? manifest.batchId;
process.env.EROS_QC_LIVE_BATCH_ID = liveBatchId;

const eligible = manifest.evaluations.filter((e) => e.dryRunReady);
const toRun = maxAssets > 0 ? eligible.slice(0, maxAssets) : eligible;

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
acquireLiveQcLock(store.projectDir(project.projectId), liveBatchId);
const batchDir = join(store.projectDir(project.projectId), "claude-opus-reqc", liveBatchId);
const liveDir = join(batchDir, "live");
mkdirSync(liveDir, { recursive: true });

writeFileSync(
  join(batchDir, "dashboard-binding.json"),
  JSON.stringify({ liveBatchId, manifestPath, authenticationMethod: host.authenticationMethod, model, startedAt: new Date().toISOString() }, null, 2),
);

const ledger = new QcBudgetReservationLedger(trackingCapUsd);
const reserveUsd = qcReviewReserveUsd();
const perImage: unknown[] = [];
const startedAt = new Date().toISOString();

function loadLatestSubmission(assetId: string, sha256: string) {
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
      console.error(`[prj1147-opus] skip ${row.assetId} (already ok)`);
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
  console.error(`[prj1147-opus] starting ${row.assetId}`);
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
    authenticationMethod: result.usage.authenticationMethod,
    submissionId: submission?.submissionId ?? null,
    verdict: submission?.verdict ?? null,
    workflowState: submission?.workflowState ?? null,
    answers: submission?.answers ?? null,
    tokens: {
      input: result.usage.inputTokens,
      output: result.usage.outputTokens,
      cacheRead: result.usage.cacheReadInputTokens,
      cacheCreation: result.usage.cacheCreationInputTokens,
    },
    cost,
    completedAt: new Date().toISOString(),
  };
  writeFileSync(priorPath, JSON.stringify(enriched, null, 2));
  perImage.push(enriched);
  console.error(`[prj1147-opus] done ${row.assetId} ok=${result.ok} verdict=${String(submission?.verdict ?? "?")}`);
  if (smokeOnly) break;
}

const integrityAfter = historicalIntegritySnapshot(store.projectDir(project.projectId));
const qcStable = manifest.integrityBefore?.qcJson
  ? Object.entries(manifest.integrityBefore.qcJson).every(([id, hash]) => integrityAfter.qcJson[id] === hash)
  : true;

const completed = perImage.filter((r) => (r as { ok?: boolean }).ok === true);
const costs = perImage.map((r) => (r as { cost?: { totalActualUsd: number } }).cost?.totalActualUsd ?? 0);
const summary = {
  liveBatchId,
  authenticationMethod: host.authenticationMethod,
  model,
  startedAt,
  completedAt: new Date().toISOString(),
  imagesAttempted: perImage.length,
  imagesSucceeded: completed.length,
  totalActualCostUsd: costs.reduce((a, b) => a + b, 0),
  historicalQcJsonUnchanged: qcStable,
  perImage,
};
writeFileSync(join(batchDir, "live-execution-summary.json"), JSON.stringify(summary, null, 2));
appendLog(join(store.projectDir(project.projectId), "prj-1147-opus-reqc-execution.jsonl"), { event: "batch_complete", ...summary });

console.log(JSON.stringify({ liveBatchId, attempted: perImage.length, succeeded: completed.length, qcStable, totalActualCostUsd: summary.totalActualCostUsd }, null, 2));