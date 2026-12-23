/**
 * Round 2: repair remaining FAIL slots from latest canonical failure + Opus evidence.
 */
process.env.EROS_PRJ_1147_FULL_LOOKDEV = "1";
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
process.env.EROS_CLAUDE_QC_SKIP_CACHE = "1";
process.env.NANO_BANANA_ALLOW_PAID = "true";
process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";

import { existsSync, readFileSync, readdirSync, writeFileSync, appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { loadConfig, ledgerPolicy } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";
import { computeOpusTokenCost } from "../../src/qc/claude-code/opus-pricing.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc, assertClaudeCodeReady } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import {
  executePrj1147Stage2EvidenceRepair,
  type Stage2OpusFailureEvidence,
} from "../../src/qc/prj-1147-stage2-evidence-repair.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import type { WorkflowDeps } from "../../src/workflows/run.ts";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const reconPath = join(config.outputRoot, "PRJ_1147_CALL", "STAGE_02_SLOT_RECONCILIATION.json");
const recon = JSON.parse(readFileSync(reconPath, "utf8")) as {
  rows: Array<{
    entityCode: string;
    view: string;
    finalStatus: string;
    repairClassification: string;
    canonicalAssetId: string;
    canonicalOpusBatch: string | null;
    canonicalAnswers: Array<{ item: string; answer: string; evidence: string }>;
  }>;
};

function latestFailSubmission(assetId: string, sha256: string): Stage2OpusFailureEvidence | null {
  const dir = join(projectDir, "qc-verdict-submissions");
  if (!existsSync(dir)) return null;
  const sub = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Record<string, unknown>)
    .filter((s) => {
      const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
      return snap?.targetId === assetId && snap?.asset?.sha256 === sha256 && s.verdict === "fail";
    })
    .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)))[0];
  if (!sub) return null;
  const answers = (sub.answers as Array<{ item: string; answer: string; evidence: string }>) ?? [];
  return {
    assetId,
    verdict: "fail",
    answers: answers.map((a) => ({
      item: a.item,
      answer: a.answer as "pass" | "fail" | "not_visible",
      evidence: a.evidence,
    })),
  };
}

async function deps(): Promise<WorkflowDeps> {
  const ledger = openCallBook(config.outputRoot, project.projectId, ledgerPolicy(config, project.projectId));
  const provider = new NanoBananaClient({
    modelId: config.model,
    apiKey: config.apiKey!,
    apiBase: config.apiBase,
    apiVersion: config.apiVersion,
    timeoutMs: config.timeoutMs,
    allowPaid: true,
    confirmPaid: true,
    estimateUsd: config.estimateUsd,
    imageSize: config.imageSize,
  });
  return { store, provider, imageSize: config.imageSize, ledger, catalog: loadPricingCatalog() };
}

const targets = recon.rows.filter((r) => r.finalStatus === "FAIL" && r.repairClassification.startsWith("repair_"));
console.log(JSON.stringify({ targets: targets.map((t) => `${t.entityCode}/${t.view}`) }, null, 2));
if (dryRun || !targets.length) process.exit(0);

assertClaudeCodeReady();
const workflow = await deps();
const qcBatchId = `prj_1147_opus_reqc_stage_reference-views_repairs_r2_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
const ledger = new QcBudgetReservationLedger(Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? 200));
const results: unknown[] = [];

for (const slot of targets) {
  const asset = store.getAsset(project.projectId, slot.canonicalAssetId);
  const failure = latestFailSubmission(asset.assetId, asset.sha256);
  if (!failure) {
    results.push({ slot, ok: false, blocker: "no_fail_submission" });
    continue;
  }
  console.error(`[r2] ${slot.entityCode} ${slot.view} parent=${asset.assetId}`);
  const repair = await executePrj1147Stage2EvidenceRepair({
    deps: workflow,
    project,
    failure,
    sourceOpusBatchId: slot.canonicalOpusBatch ?? qcBatchId,
  });
  if (!repair.ok || !repair.childAssetId) {
    results.push({ slot, repair });
    continue;
  }
  process.env.EROS_QC_LIVE_BATCH_ID = qcBatchId;
  const qc = await runOpusImageQc({
    store,
    project,
    assetId: repair.childAssetId,
    persistAssetQc: false,
    skipCache: true,
    budgetLedger: ledger,
    reviewReserveUsd: qcReviewReserveUsd(),
  });
  const child = store.getAsset(project.projectId, repair.childAssetId);
  const submissionDir = join(projectDir, "qc-verdict-submissions");
  let submission: Record<string, unknown> | null = null;
  if (existsSync(submissionDir)) {
    submission = readdirSync(submissionDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as Record<string, unknown>)
      .filter((s) => {
        const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
        return snap?.targetId === repair.childAssetId && snap?.asset?.sha256 === child.sha256 && s.batchId === qcBatchId;
      })
      .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)))[0] ?? null;
  }
  mkdirSync(join(projectDir, "claude-opus-reqc", qcBatchId, "live"), { recursive: true });
  writeFileSync(
    join(projectDir, "claude-opus-reqc", qcBatchId, "live", `${repair.childAssetId}.json`),
    JSON.stringify({ ...qc, verdict: submission?.verdict, answers: submission?.answers, cost: computeOpusTokenCost(qc.usage) }, null, 2),
  );
  results.push({
    slot: `${slot.entityCode}/${slot.view}`,
    parentAssetId: asset.assetId,
    childAssetId: repair.childAssetId,
    repairPrompt: repair.repairPromptFull.slice(0, 500),
    childVerdict: submission?.verdict,
    opusOk: qc.ok,
  });
}

const out = join(projectDir, "stage2-repair-round2.json");
writeFileSync(out, JSON.stringify({ qcBatchId, results }, null, 2));
appendFileSync(join(projectDir, "stage2-completion.jsonl"), `${JSON.stringify({ at: new Date().toISOString(), phase: "round2", qcBatchId, results })}\n`);
console.log(JSON.stringify({ qcBatchId, out, results }, null, 2));