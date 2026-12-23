/**
 * Authorized: 1 smoke Opus QC + (if gate passes) Arjun + Kavya re-QC.
 * Generation not included.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../src/config.ts";
import { buildGetQcPictureContent } from "../../src/mcp/eros-qc-mcp.ts";
import { getQcPacketForAsset } from "../../src/qc/get-qc-packet-for-asset.ts";
import { QcBudgetReservationLedger, qcReviewReserveUsd } from "../../src/qc/claude-code/qc-budget-reservation.ts";
import { runOpusImageQc } from "../../src/qc/claude-code/run-opus-image-qc.ts";
import { reviewerHostStatus } from "../../src/qc/reviewer-host.ts";
import { prepareReQcEvaluation, historicalIntegritySnapshot } from "../../src/qc/reqc-batch.ts";
import { reviewerDeliveryFailureEvidence } from "../../src/qc/verdict-evidence.ts";
import { EXPRESSION_QC_CHECKLIST_VERSION } from "../../src/qc/expression-checklist.ts";
import { projectFixtureSchema } from "../../src/schemas.ts";
import { FileAssetStore } from "../../src/storage/fs-store.ts";
import { TLL_TARGET_ASSETS } from "./tll-target-assets.ts";

const SMOKE_ASSET = TLL_TARGET_ASSETS.CHAR_KAVYA;

function latestSubmission(projectDir: string, assetId: string, afterMs: number) {
  const dir = join(projectDir, "qc-verdict-submissions");
  if (!existsSync(dir)) return null;
  const candidates = readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as Record<string, unknown>)
    .filter((s) => {
      const snap = s.packetSnapshot as { targetId?: string } | undefined;
      return snap?.targetId === assetId && s.reviewerMode === "claude_code_opus";
    })
  .filter((s) => Number(new Date(String(s.recordedAt)).getTime()) >= afterMs - 5000)
    .sort((a, b) => String(b.recordedAt).localeCompare(String(a.recordedAt)));
  return candidates[0] ?? null;
}

function visualEvidenceOk(evidence: string): boolean {
  if (reviewerDeliveryFailureEvidence(evidence)) return false;
  if (evidence.trim().length < 16) return false;
  const visual =
    /\b(face|eyes?|brow|mouth|hair|skin|cheek|jaw|nose|expression|surprised|neutral|smile|frown|gasp|wide|open|reference|character|same person|consistent|distinct)\b/i;
  return visual.test(evidence);
}

export function evaluateSmokeAcceptance(sub: Record<string, unknown>, runMeta: {
  ok: boolean;
  mcpTools: string[];
  resolvedModel: string | null;
  checklistVersion: string;
  pictureContentProbe: boolean;
}): { pass: boolean; failures: string[] } {
  const failures: string[] = [];
  if (!runMeta.ok) failures.push("runOpusImageQc reported ok:false");
  if (runMeta.resolvedModel !== "claude-opus-5-5") failures.push(`model not claude-opus-5-5: ${runMeta.resolvedModel}`);
  if (!runMeta.mcpTools.includes("get_qc_packet")) failures.push("get_qc_packet not called");
  const pictureCalls = runMeta.mcpTools.filter((t) => t === "get_qc_picture").length;
  if (pictureCalls < 1) failures.push("get_qc_picture not called");
  if (!runMeta.pictureContentProbe) failures.push("MCP picture content probe failed");
  if (runMeta.checklistVersion !== EXPRESSION_QC_CHECKLIST_VERSION) {
    failures.push(`checklist not v2_simple: ${runMeta.checklistVersion}`);
  }
  if (!sub) {
    failures.push("no append-only submission recorded");
    return { pass: false, failures };
  }
  const answers = (sub.answers as Array<{ item: string; answer: string; evidence: string }>) ?? [];
  for (const id of ["character_identity", "requested_expression_present"]) {
    const row = answers.find((a) => a.item === id);
    if (!row) failures.push(`missing answer: ${id}`);
    else if (!visualEvidenceOk(row.evidence)) failures.push(`${id} evidence not image-grounded or delivery failure`);
  }
  if (!sub.submissionId) failures.push("missing submissionId");
  return { pass: failures.length === 0, failures };
}

async function runOne(input: {
  store: FileAssetStore;
  project: ReturnType<typeof projectFixtureSchema.parse>;
  assetId: string;
  ledger: QcBudgetReservationLedger;
  batchDir: string;
  label: string;
}) {
  const startedAt = Date.now();
  const asset = input.store.getAsset(input.project.projectId, input.assetId);
  const built = getQcPacketForAsset({
    store: input.store,
    project: input.project,
    asset,
    expressionId: asset.view,
    semanticReviewerMode: "defer_to_agent",
  });
  const pictureProbe = buildGetQcPictureContent(0, built.images[0]!);
  const hasImageBlock = pictureProbe.content.some((c) => c.type === "image");
  const reserveUsd = qcReviewReserveUsd(process.env);
  const reserveBefore = input.ledger.snapshot();
  const result = await runOpusImageQc({
    store: input.store,
    project: input.project,
    assetId: input.assetId,
    persistAssetQc: false,
    budgetLedger: input.ledger,
    reviewReserveUsd: reserveUsd,
  });
  const reserveAfter = input.ledger.snapshot();
  const projectDir = input.store.projectDir(input.project.projectId);
  const sub = latestSubmission(projectDir, input.assetId, startedAt);
  const acceptance = evaluateSmokeAcceptance(sub ?? {}, {
    ok: result.ok,
    mcpTools: result.mcpTools,
    resolvedModel: result.resolvedModel,
    checklistVersion: built.checklistVersion,
    pictureContentProbe: hasImageBlock,
  });
  const record = {
    label: input.label,
    assetId: input.assetId,
    entityCode: asset.entityCode,
    expression: asset.view,
    targetSha256: asset.sha256,
    referenceIds: asset.referenceAssetIds,
    packetId: built.packet.packetId,
    checklistVersion: built.checklistVersion,
    pictureCount: built.images.length,
    reserveUsd,
    budgetBefore: reserveBefore,
    budgetAfter: reserveAfter,
    result,
    submission: sub,
    acceptance,
  };
  writeFileSync(join(input.batchDir, "live", `${input.label}-${input.assetId}.json`), JSON.stringify(record, null, 2));
  return record;
}

async function main() {
  const execute = process.argv.includes("--execute");
  const config = loadConfig();
  const store = new FileAssetStore(config.outputRoot);
  const project = projectFixtureSchema.parse(JSON.parse(readFileSync("fixtures/the-last-letter/project.json", "utf8")));
  const batchId = `tll_smoke_reqc_${new Date().toISOString().replace(/[:.]/g, "-")}_${randomUUID().slice(0, 8)}`;
  const batchDir = join(store.projectDir(project.projectId), "claude-opus-reqc", batchId);
  const budgetUsd = Number(process.env.EROS_CLAUDE_QC_BUDGET_USD ?? "8");
  const reserveUsd = qcReviewReserveUsd(process.env);
  const authorized = process.env.EROS_CLAUDE_QC_BUDGET_AUTHORIZED === "1";
  const host = reviewerHostStatus(process.env);

  if (reserveUsd * 3 > budgetUsd + 1e-9) {
    console.error(JSON.stringify({
      blocked: true,
      reason: "Three review reservations exceed cap",
      reserveUsd,
      budgetUsd,
      need: reserveUsd * 3,
    }, null, 2));
    process.exit(1);
  }

  const integrityBefore = historicalIntegritySnapshot(store.projectDir(project.projectId));
  const histHashes = {
    qcsub_1797505136801_ast_d305: createHash("sha256").update(readFileSync(join(store.projectDir(project.projectId), "qc-verdict-submissions/qcsub_1797505136801_ast_d305.json"))).digest("hex"),
    qcsub_1797505171558_ast_661f: createHash("sha256").update(readFileSync(join(store.projectDir(project.projectId), "qc-verdict-submissions/qcsub_1797505171558_ast_661f.json"))).digest("hex"),
  };

  mkdirSync(join(batchDir, "live"), { recursive: true });
  const manifest = {
    batchId,
    scope: "smoke + arjun/kavya reqc",
    smokeAssetId: SMOKE_ASSET,
    budgetUsd,
    reserveUsdPerReview: reserveUsd,
    maxReviewsAuthorized: 3,
    host,
    authorized,
    integrityBefore,
    historicalSubmissionHashes: histHashes,
  };
  writeFileSync(join(batchDir, "batch-manifest.json"), JSON.stringify(manifest, null, 2));

  if (!execute) {
    console.log(JSON.stringify({ dryRun: true, manifest, smokeAssetId: SMOKE_ASSET }, null, 2));
    process.exit(0);
  }

  if (!authorized || host.state !== "claude_code_opus_ready") {
    console.error("Need EROS_CLAUDE_QC_BUDGET_AUTHORIZED=1 and claude_code_opus_ready");
    process.exit(1);
  }

  const ledger = new QcBudgetReservationLedger(budgetUsd);
  const outcomes: unknown[] = [];

  const smoke = await runOne({
    store,
    project,
    assetId: SMOKE_ASSET,
    ledger,
    batchDir,
    label: "smoke",
  });
  outcomes.push(smoke);
  if (!smoke.acceptance.pass) {
    writeFileSync(join(batchDir, "execution-summary.json"), JSON.stringify({
      batchId,
      stoppedAfter: "smoke",
      smokeAcceptance: smoke.acceptance,
      ledger: ledger.snapshot(),
      outcomes,
      integrityBefore,
    }, null, 2));
    console.log(JSON.stringify({ batchId, smokeAcceptance: "FAIL", failures: smoke.acceptance.failures }, null, 2));
    process.exit(2);
  }

  for (const [label, assetId] of [
    ["arjun", TLL_TARGET_ASSETS.CHAR_ARJUN],
    ["kavya", TLL_TARGET_ASSETS.CHAR_KAVYA],
  ] as const) {
    if (ledger.snapshot().remainingUsd < reserveUsd) {
      outcomes.push({ skipped: label, reason: "budget_insufficient" });
      break;
    }
    const ev = prepareReQcEvaluation({
      store,
      project,
      asset: store.getAsset(project.projectId, assetId),
      claudeRuntimeReady: true,
      budgetAuthorized: true,
      reviewerModel: host.model,
    });
    if (ev.status !== "ready") {
      outcomes.push({ assetId, skipped: true, reason: ev.status });
      continue;
    }
    const rec = await runOne({ store, project, assetId, ledger, batchDir, label });
    outcomes.push(rec);
    if (!rec.submission && !rec.result.ok) break;
  }

  const integrityAfter = historicalIntegritySnapshot(store.projectDir(project.projectId));
  writeFileSync(join(batchDir, "execution-summary.json"), JSON.stringify({
    batchId,
    smokeAcceptance: smoke.acceptance,
    ledger: ledger.snapshot(),
    outcomes,
    integrityBefore,
    integrityAfter,
    historicalSubmissionHashesAfter: histHashes,
  }, null, 2));
  console.log(JSON.stringify({
    batchId,
    batchDir,
    smokeAcceptance: "PASS",
    ledger: ledger.snapshot(),
    outcomes: outcomes.map((o) => {
      const r = o as { label?: string; acceptance?: { pass: boolean }; submission?: { submissionId?: string; verdict?: string } };
      return {
        label: r.label,
        submissionId: r.submission?.submissionId,
        verdict: r.submission?.verdict,
        acceptance: r.acceptance?.pass,
      };
    }),
  }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});