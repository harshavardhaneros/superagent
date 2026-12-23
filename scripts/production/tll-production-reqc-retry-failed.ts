/**
 * Retry production batch assets where ok !== true.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { computeOpusTokenCost } from "../../src/qc/claude-code/opus-pricing.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc, assertClaudeCodeReady } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { resolveTaskQcMetadata } from "../../src/qc/task-qc-registry.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { PRODUCTION_REQC_BATCH } from "./tll-production-constants.ts";

process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_CLAUDE_QC_SKIP_CACHE = "1";
process.env.EROS_QC_LIVE_BATCH_ID = PRODUCTION_REQC_BATCH;
process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
const liveDir = join(store.projectDir(project.projectId), "claude-opus-reqc", PRODUCTION_REQC_BATCH, "live");
const ledger = new QcBudgetReservationLedger(5000);

const failed = readdirSync(liveDir)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(join(liveDir, f), "utf8")) as { ok?: boolean; assetId: string })
  .filter((j) => j.ok !== true)
  .map((j) => j.assetId);

assertClaudeCodeReady();
const subDir = join(store.projectDir(project.projectId), "qc-verdict-submissions");

for (const assetId of failed) {
  console.error(`[retry] ${assetId}`);
  const asset = store.getAsset(project.projectId, assetId);
  const result = await runOpusImageQc({
    store,
    project,
    assetId,
    persistAssetQc: false,
    skipCache: true,
    budgetUsd: 5000,
    budgetLedger: ledger,
    reviewReserveUsd: qcReviewReserveUsd(),
    spentUsd: () => ledger.snapshot().spentUsd,
    addSpend: () => {},
  });
  const subs = existsSync(subDir)
    ? readdirSync(subDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(subDir, f), "utf8")))
      .filter((s: { packetSnapshot?: { targetId?: string; asset?: { sha256?: string } }; batchId?: string }) =>
        s.packetSnapshot?.targetId === assetId && s.packetSnapshot?.asset?.sha256 === asset.sha256 && s.batchId === PRODUCTION_REQC_BATCH)
      .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)))
    : [];
  const submission = subs[0];
  const cost = computeOpusTokenCost(result.usage);
  writeFileSync(
    join(liveDir, `${assetId}.json`),
    JSON.stringify({
      ...result,
      liveBatchId: PRODUCTION_REQC_BATCH,
      checklistVersion: resolveTaskQcMetadata(asset.deliverableType).checklistVersion,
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
    }, null, 2),
  );
  console.error(`[retry] done ${assetId} ok=${result.ok} verdict=${submission?.verdict}`);
  await new Promise((r) => setTimeout(r, 8000));
}