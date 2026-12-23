/**
 * Stage 2 completion: MEERA re-QC → smoke orientation repair → batch repairs → child Opus QC.
 * Usage:
 *   npx tsx scripts/production/prj-1147-stage2-complete.ts --phase meera-reqc
 *   npx tsx scripts/production/prj-1147-stage2-complete.ts --phase smoke-repair
 *   npx tsx scripts/production/prj-1147-stage2-complete.ts --phase remaining-repairs
 *   npx tsx scripts/production/prj-1147-stage2-complete.ts --phase freeze-report
 */
process.env.EROS_PRJ_1147_FULL_LOOKDEV = "1";
process.env.EROS_ALLOW_CLAUDE_CODE_QC = "1";
process.env.EROS_CLAUDE_AUTH = process.env.EROS_CLAUDE_AUTH ?? "login";
process.env.EROS_SEMANTIC_REVIEWER = "claude_code_opus";
process.env.EROS_QC_CANONICAL_DESIGN_IDENTITY = "1";
process.env.EROS_CLAUDE_QC_SKIP_CACHE = "1";
process.env.NANO_BANANA_ALLOW_PAID = process.env.NANO_BANANA_ALLOW_PAID ?? "true";

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { loadConfig, ledgerPolicy } from "../../src/config.ts";
import { openCallBook } from "../../src/cost/ledger.ts";
import { computeOpusTokenCost } from "../../src/qc/claude-code/opus-pricing.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc, assertClaudeCodeReady } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { prj1147ApprovedDesignAssetId } from "../../src/qc/prj-1147-approved-designs.ts";
import {
  executePrj1147Stage2EvidenceRepair,
  loadOpusFailureFromLiveBatch,
} from "../../src/qc/prj-1147-stage2-evidence-repair.ts";
import { NanoBananaClient } from "../../src/providers/nano-banana.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import type { WorkflowDeps } from "../../src/workflows/run.ts";
import { loadPricingCatalog } from "../../src/cost/pricing.ts";

const SOURCE_BATCH = process.env.EROS_STAGE2_SOURCE_BATCH ?? "prj_1147_opus_reqc_stage_reference-views_2026-12-21_ab459f77";
const SMOKE_ASSET = process.env.EROS_STAGE2_SMOKE_ASSET ?? "ast_3b4cc95f-7d83-4730-b958-961402046c7d"; // ANANYA profile

const args = process.argv.slice(2);
const phase = args.find((_, i, a) => a[i - 1] === "--phase");
if (!phase) {
  console.error("Usage: --phase meera-reqc|validate-meera|smoke-repair|remaining-repairs|freeze-report");
  process.exit(1);
}

const config = loadConfig();
const store = new FileAssetStore(config.outputRoot);
const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/PRJ_1147_CALL/project.json", "utf8")));
const projectDir = store.projectDir(project.projectId);
const statePath = join(projectDir, "stage2-completion-state.json");
const logPath = join(projectDir, "stage2-completion.jsonl");

function loadState(): Record<string, unknown> {
  if (!existsSync(statePath)) return { sourceBatch: SOURCE_BATCH };
  return JSON.parse(readFileSync(statePath, "utf8")) as Record<string, unknown>;
}
function saveState(patch: Record<string, unknown>) {
  const next = { ...loadState(), ...patch, updatedAt: new Date().toISOString() };
  writeFileSync(statePath, JSON.stringify(next, null, 2));
  return next;
}
function log(event: Record<string, unknown>) {
  appendFileSync(logPath, `${JSON.stringify({ at: new Date().toISOString(), ...event })}\n`);
}

function meeraAssets() {
  const manifest = JSON.parse(readFileSync(join(projectDir, "deliverable-manifest.json"), "utf8")) as {
    manifest: Array<{ entityCode: string; lookOrViewOrScene: string; qcCategory: string }>;
  };
  const views = ["back", "front", "profile", "three_quarter"];
  const all = store.listAssets(project.projectId);
  const picked: ReturnType<typeof store.getAsset>[] = [];
  for (const view of views) {
    const row = manifest.manifest.find(
      (m) => m.qcCategory === "character_reference_sheet" && m.entityCode === "MEERA" && m.lookOrViewOrScene === view,
    );
    if (!row) continue;
    const candidates = all.filter(
      (a) =>
        a.deliverableType === "character_reference_sheet"
        && a.entityCode === "MEERA"
        && a.view === view
        && a.lineage === "current",
    );
    const canon = [...candidates].sort((a, b) => b.revision - a.revision || String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    if (canon) picked.push(canon);
  }
  return picked;
}

async function workflowDeps(): Promise<WorkflowDeps> {
  if (!config.apiKey) throw new Error("NANO_BANANA_API_KEY required for repairs.");
  const ledger = openCallBook(config.outputRoot, project.projectId, ledgerPolicy(config, project.projectId));
  const provider = new NanoBananaClient({
    modelId: config.model,
    apiKey: config.apiKey,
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

async function opusQcAsset(assetId: string, liveBatchId: string, ledger: QcBudgetReservationLedger) {
  const reserve = qcReviewReserveUsd();
  process.env.EROS_QC_LIVE_BATCH_ID = liveBatchId;
  const result = await runOpusImageQc({
    store,
    project,
    assetId,
    persistAssetQc: false,
    skipCache: true,
    budgetLedger: ledger,
    reviewReserveUsd: reserve,
  });
  const submissionDir = join(projectDir, "qc-verdict-submissions");
  const asset = store.getAsset(project.projectId, assetId);
  let submission: Record<string, unknown> | null = null;
  if (existsSync(submissionDir)) {
    const subs = readdirSync(submissionDir)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(readFileSync(join(submissionDir, f), "utf8")) as Record<string, unknown>)
      .filter((s) => {
        const snap = s.packetSnapshot as { targetId?: string; asset?: { sha256?: string } } | undefined;
        return snap?.targetId === assetId && snap?.asset?.sha256 === asset.sha256 && s.batchId === liveBatchId;
      })
      .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
    submission = subs[0] ?? null;
  }
  const liveDir = join(projectDir, "claude-opus-reqc", liveBatchId, "live");
  mkdirSync(liveDir, { recursive: true });
  const enriched = {
    ...result,
    liveBatchId,
    verdict: submission?.verdict ?? null,
    workflowState: submission?.workflowState ?? null,
    answers: submission?.answers ?? null,
    submissionId: submission?.submissionId ?? null,
    cost: computeOpusTokenCost(result.usage),
  };
  writeFileSync(join(liveDir, `${assetId}.json`), JSON.stringify(enriched, null, 2));
  return enriched;
}

if (phase === "validate-meera") {
  const freeze = prj1147ApprovedDesignAssetId("MEERA");
  const rows = meeraAssets().map((asset) => {
    const built = getQcPacketForAsset({ store, project, asset, semanticReviewerMode: "claude_code_opus" });
    const designInPacket = built.images.filter((i) => i.label.includes("character_design"));
    return {
      assetId: asset.assetId,
      view: asset.view,
      freezeDesignId: freeze,
      metadataParent: asset.parentAssetId,
      packetOk: true,
      designImages: designInPacket.map((i) => ({ assetId: i.assetId, sha256: i.sha256.slice(0, 12) })),
      pictureLabels: built.images.map((i) => i.label),
    };
  });
  console.log(JSON.stringify({ freeze, rows }, null, 2));
  process.exit(0);
}

if (phase === "meera-reqc") {
  assertClaudeCodeReady();
  process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";
  const batchId =
    (loadState().meeraReqcBatchId as string | undefined)
    ?? `prj_1147_opus_reqc_stage_reference-views_meera_corrected_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
  saveState({ meeraReqcBatchId: batchId });
  const ledger = new QcBudgetReservationLedger(Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? 200));
  const results: unknown[] = [];
  for (const asset of meeraAssets()) {
    const built = getQcPacketForAsset({ store, project, asset, semanticReviewerMode: "claude_code_opus" });
    const freeze = prj1147ApprovedDesignAssetId("MEERA");
    if (!built.images.some((i) => i.assetId === freeze)) {
      results.push({ assetId: asset.assetId, ok: false, blocker: "freeze_design_not_in_packet" });
      continue;
    }
    console.error(`[meera-reqc] ${asset.view} ${asset.assetId}`);
    const row = await opusQcAsset(asset.assetId, batchId, ledger);
    results.push(row);
    log({ phase: "meera-reqc", assetId: asset.assetId, batchId, verdict: row.verdict });
  }
  saveState({ meeraReqcResults: results });
  console.log(JSON.stringify({ batchId, results }, null, 2));
  process.exit(0);
}

if (phase === "smoke-repair" || phase === "smoke-retry") {
  const deps = await workflowDeps();
  const st = loadState();
  const retryParent = phase === "smoke-retry" ? (st.smokeChildAssetId as string | undefined) : undefined;
  const retryBatch = phase === "smoke-retry" ? (st.smokeChildQcBatchId as string | undefined) : undefined;
  const failure = retryParent && retryBatch
    ? loadOpusFailureFromLiveBatch({ projectDir, batchId: retryBatch, assetId: retryParent })
    : loadOpusFailureFromLiveBatch({ projectDir, batchId: SOURCE_BATCH, assetId: SMOKE_ASSET });
  if (!failure) {
    console.error("No failure evidence for smoke asset", SMOKE_ASSET);
    process.exit(1);
  }
  const repairParentId = retryParent ?? SMOKE_ASSET;
  console.error(`[smoke-repair] parent=${repairParentId} retry=${Boolean(retryParent)}`);
  const repair = await executePrj1147Stage2EvidenceRepair({
    deps,
    project,
    failure: failure ?? {
      assetId: repairParentId,
      verdict: "fail",
      answers: [{ item: "requested_view_match", answer: "fail", evidence: "Orientation not true profile." }],
    },
    sourceOpusBatchId: retryBatch ?? SOURCE_BATCH,
  });
  log({ phase: "smoke-repair", ...repair });
  if (!repair.ok || !repair.childAssetId) {
    console.log(JSON.stringify(repair, null, 2));
    process.exit(1);
  }
  assertClaudeCodeReady();
  process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";
  const qcBatchId = `prj_1147_opus_reqc_stage_reference-views_repairs_smoke_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
  const ledger = new QcBudgetReservationLedger(Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? 200));
  const childQc = await opusQcAsset(repair.childAssetId, qcBatchId, ledger);
  const state = saveState({
    smokeParentAssetId: SMOKE_ASSET,
    smokeChildAssetId: repair.childAssetId,
    smokeRepairPrompt: repair.repairPromptFull,
    smokeChildQcBatchId: qcBatchId,
    smokeChildVerdict: childQc.verdict,
    smokeAttempt: phase === "smoke-retry" ? 2 : 1,
  });
  console.log(JSON.stringify({ repair, childQc, state }, null, 2));
  if (childQc.verdict !== "pass") process.exit(2);
  process.exit(0);
}

if (phase === "remaining-repairs") {
  const st = loadState();
  const force = args.includes("--force-remaining");
  const smokePass = st.smokeChildVerdict === "pass" || st.smokeProceedDespiteFail === true || force;
  if (!smokePass) {
    console.error("Smoke child did not pass; add --force-remaining after pipeline review, or run smoke-retry.");
    process.exit(1);
  }
  const queue = JSON.parse(
    readFileSync(join(config.outputRoot, "PRJ_1147_CALL", "STAGE_02_REPAIR_DRY_RUN_QUEUE.json"), "utf8"),
  ) as { rows: Array<{ assetId: string; classification: string }> };
  const candidates = queue.rows.filter(
    (r) => r.classification === "repair_orientation" && r.assetId !== SMOKE_ASSET,
  );
  const deps = await workflowDeps();
  assertClaudeCodeReady();
  process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED = "1";
  const repairLedger = new QcBudgetReservationLedger(Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? 200));
  const repairQcBatchId = `prj_1147_opus_reqc_stage_reference-views_repairs_${new Date().toISOString().slice(0, 10)}_${randomUUID().slice(0, 8)}`;
  const repairs: unknown[] = [];
  for (const row of candidates) {
    const asset = store.getAsset(project.projectId, row.assetId);
    const meeraBatch = st.meeraReqcBatchId as string | undefined;
    const batchForFailure =
      asset.entityCode === "MEERA" && meeraBatch
        ? meeraBatch
        : SOURCE_BATCH;
    const failure = loadOpusFailureFromLiveBatch({ projectDir, batchId: batchForFailure, assetId: row.assetId });
    if (!failure) {
      repairs.push({ assetId: row.assetId, ok: false, blocker: "no_failure_evidence" });
      continue;
    }
    console.error(`[repair] ${row.assetId}`);
    const repair = await executePrj1147Stage2EvidenceRepair({ deps, project, failure, sourceOpusBatchId: SOURCE_BATCH });
    if (!repair.ok || !repair.childAssetId) {
      repairs.push(repair);
      continue;
    }
    const childQc = await opusQcAsset(repair.childAssetId, repairQcBatchId, repairLedger);
    repairs.push({ ...repair, childQc: { verdict: childQc.verdict, workflowState: childQc.workflowState } });
    log({ phase: "remaining-repair", parentAssetId: row.assetId, childAssetId: repair.childAssetId, verdict: childQc.verdict });
  }
  saveState({ remainingRepairs: repairs, repairQcBatchId });
  writeFileSync(join(projectDir, "stage2-repair-results.json"), JSON.stringify({ repairQcBatchId, repairs }, null, 2));
  console.log(JSON.stringify({ repairQcBatchId, count: repairs.length }, null, 2));
  process.exit(0);
}

if (phase === "freeze-report") {
  const { execSync } = await import("node:child_process");
  execSync("npx vitest run tests/unit/qc-reference-view-stage2.test.ts", { stdio: "inherit", cwd: process.cwd() });
  execSync("npx tsx scripts/production/prj-1147-stage2-repair-dry-run.ts", { stdio: "inherit" });
  // aggregate written by separate helper - import inline
  const { writeStage2FreezeArtifacts } = await import("./prj-1147-stage2-freeze-writer.ts");
  await writeStage2FreezeArtifacts(store, project, SOURCE_BATCH);
  process.exit(0);
}

console.error("Unknown phase", phase);
process.exit(1);